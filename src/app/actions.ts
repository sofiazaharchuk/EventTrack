"use server";

import { trashEvent, restoreEvent, purgeTrash } from "@/lib/trash";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdmin } from "@/lib/supabase/admin";
import { getCtx } from "@/lib/workspace";
import { scheduleReminders } from "@/lib/reminders";
import { zonedToIso, isoToLocalInput } from "@/lib/time";
import { parseMessage } from "@/lib/ai";
import { extractUrls, fetchPage } from "@/lib/web";
import { parseIcs } from "@/lib/ics-import";
import { safeUrl, FILE_KINDS } from "@/lib/types";
import { sendMessage } from "@/lib/telegram";
import { isAdminEmail } from "@/lib/errors";
import { emailAllowed } from "@/lib/allowed";

const s = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v || null;
};
const dt = (fd: FormData, k: string) => {
  const v = s(fd, k);
  return v ? zonedToIso(v) : null;
};

// ---------- Авторизація ----------
export async function signIn(fd: FormData) {
  // вхід за посиланням з пошти (magic link). Для надійної доставки налаштуй SMTP (наприклад Resend) у Supabase → Authentication → SMTP.
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) redirect("/login?mode=magic&error=email");
  if (!emailAllowed(email)) redirect(`/login?mode=magic&error=signup&msg=${encodeURIComponent("Цієї пошти нема в списку дозволених.")}`);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${await appOrigin()}/auth/callback` },
  });
  if (error) redirect(`/login?mode=magic&error=send&msg=${encodeURIComponent(error.message)}`);
  redirect("/login?mode=magic&info=sent");
}

// Тимчасова авторизація: пошта + пароль, без листів (лист-посилання залишено вище на потім).
export async function signInPassword(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) redirect("/login?error=creds");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=creds&msg=${encodeURIComponent(error.message)}`);
  redirect("/");
}

export async function signUpPassword(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!/^\S+@\S+\.\S+$/.test(email)) redirect("/login?mode=register&error=email");
  if (password.length < 8) redirect("/login?mode=register&error=short");

  if (!emailAllowed(email)) redirect(`/login?mode=register&error=signup&msg=${encodeURIComponent("Реєстрація закрита: цієї пошти нема в списку дозволених. Попроси власницю додати її.")}`);

  // створюємо вже підтвердженого користувача (email_confirm) — лист не потрібен
  const admin = createAdmin();
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    const exists = /already|registered|exists/i.test(error.message);
    redirect(`/login?mode=register&error=${exists ? "exists" : "signup"}&msg=${encodeURIComponent(error.message)}`);
  }

  const supabase = await createClient();
  const { error: e2 } = await supabase.auth.signInWithPassword({ email, password });
  if (e2) redirect(`/login?error=creds&msg=${encodeURIComponent(e2.message)}`);
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function switchWorkspace(fd: FormData) {
  const { supabase, user, workspaces } = await getCtx();
  const id = String(fd.get("ws"));
  if (!workspaces.some((w) => w.id === id)) redirect("/");
  (await cookies()).set("ws", id, { path: "/", maxAge: 31536000, sameSite: "lax" });
  // бот працює в тому ж просторі, що й сайт
  await supabase.from("profiles").update({ default_workspace_id: id }).eq("id", user.id);
  redirect("/");
}

// ---------- Заходи ----------
export async function saveEvent(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const id = s(fd, "id");
  const title = s(fd, "title");
  if (!title) throw new Error("Вкажи назву");

  const row = {
    title,
    description: s(fd, "description"),
    type: s(fd, "type") ?? "other",
    status: s(fd, "status") ?? "registered",
    my_role: s(fd, "my_role") ?? "participant",
    starts_at: dt(fd, "starts_at"),
    ends_at: dt(fd, "ends_at"),
    registration_deadline: dt(fd, "registration_deadline"),
    is_online: fd.get("is_online") === "on",
    location: s(fd, "location"),
    url: safeUrl(s(fd, "url")),
    registration_url: safeUrl(s(fd, "registration_url")),
    published_url: safeUrl(s(fd, "published_url")),
    drive_url: safeUrl(s(fd, "drive_url")),
    hours: s(fd, "hours") ? Number(s(fd, "hours")) : null,
    result: s(fd, "result"),
    notes: s(fd, "notes"),
  };

  let eventId = id;
  if (id) {
    const { error } = await supabase.from("events").update(row).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await supabase
      .from("events")
      .insert({ ...row, workspace_id: workspace.id, created_by: user.id, source: "web" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    eventId = data.id;
  }

  // теми: заміна набору
  const topicIds = fd.getAll("topics").map(String);
  await supabase.from("event_topics").delete().eq("event_id", eventId!);
  if (topicIds.length) {
    await supabase.from("event_topics").insert(topicIds.map((topic_id) => ({ event_id: eventId!, topic_id })));
  }

  await supabase.from("event_updates").insert({
    event_id: eventId!, user_id: user.id, source: "web", summary: id ? "Змінено на сайті" : "Створено на сайті",
  });
  await scheduleReminders(createAdmin(), { id: eventId!, ...row });

  revalidatePath("/", "layout");
  redirect(`/events/${eventId}`);
}

const SETTABLE = ["idea", "registered", "attended", "completed", "cancelled", "missed"];

/** Швидка зміна статусу: «Відвідано», «Завершено» тощо. */
export async function setEventStatus(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const id = String(fd.get("id"));
  const status = String(fd.get("status"));
  if (!SETTABLE.includes(status)) throw new Error("Невірний статус");
  const { data, error } = await supabase.from("events").update({ status }).eq("id", id).eq("workspace_id", workspace.id).select("id");
  if (error) throw new Error(error.message);
  if (data?.length) {
    await supabase.from("event_updates").insert({ event_id: id, user_id: user.id, source: "web", summary: `Статус: ${STATUS_LABEL[status] ?? status}` });
  }
  revalidatePath("/", "layout");
}

const STATUS_LABEL: Record<string, string> = {
  idea: "Цікаво", registered: "Зареєстровано", attended: "Відвідано", completed: "Завершено", cancelled: "Скасовано", missed: "Пропущено",
};

/** «Видалення» = у кошик на 30 днів (відновлення на сторінці «Кошик»). */
export async function deleteEvent(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  await trashEvent(supabase, workspace.id, String(fd.get("id")), user.id);
  revalidatePath("/", "layout");
  redirect("/events");
}

export async function restoreFromTrash(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const r = await restoreEvent(supabase, workspace.id, String(fd.get("id")), user.id, createAdmin());
  revalidatePath("/", "layout");
  redirect(`/events/${r.eventId}`);
}

export async function purgeFromTrash(fd: FormData) {
  const { supabase, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  await purgeTrash(supabase, workspace.id, String(fd.get("id")));
  revalidatePath("/trash");
}

export async function emptyTrash() {
  const { supabase, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const { data } = await supabase.from("event_trash").select("id").eq("workspace_id", workspace.id);
  for (const r of data ?? []) await purgeTrash(supabase, workspace.id, r.id);
  revalidatePath("/trash");
}

// ---------- Посилання ----------
export async function addLink(fd: FormData) {
  const { supabase, user, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const eventId = String(fd.get("event_id"));
  const url = safeUrl(s(fd, "url"));
  if (!url) throw new Error("Посилання має починатись з http:// або https://");
  await supabase.from("event_links").insert({
    event_id: eventId, url, kind: s(fd, "kind") ?? "other", title: s(fd, "title"), created_by: user.id,
  });
  revalidatePath(`/events/${eventId}`);
}

export async function deleteLink(fd: FormData) {
  const { supabase, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  await supabase.from("event_links").delete().eq("id", String(fd.get("id")));
  revalidatePath(`/events/${String(fd.get("event_id"))}`);
}

// ---------- Файли ----------
export async function uploadFile(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const eventId = String(fd.get("event_id"));
  const kind = s(fd, "kind") ?? "other";
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  for (const file of files) {
    if (file.size > 25 * 1024 * 1024) throw new Error(`«${file.name}» більше 25 МБ`);
    const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-120) || "file";
    const path = `${workspace.id}/${eventId}/${crypto.randomUUID()}-${safe}`;
    const { error } = await supabase.storage.from("event-files").upload(path, file, { contentType: file.type || undefined });
    if (error) throw new Error(error.message);
    await supabase.from("event_files").insert({
      event_id: eventId, kind, storage_path: path, file_name: file.name,
      mime: file.type || null, size: file.size, uploaded_by: user.id,
    });
  }
  revalidatePath(`/events/${eventId}`);
}

/** Крок 1 прямого завантаження: браузер вантажить файл у Storage сам (Vercel не пропускає тіло запиту > 4,5 МБ через server action). */
export async function prepareUpload(eventId: string, fileName: string, size: number) {
  const { supabase, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  if (size > 25 * 1024 * 1024) throw new Error(`«${fileName}» більше 25 МБ`);
  const { data: ev } = await supabase.from("events").select("id").eq("id", eventId).eq("workspace_id", workspace.id).maybeSingle();
  if (!ev) throw new Error("Захід не знайдено");
  const safe = fileName.replace(/[^\w.\-]+/g, "_").slice(-120) || "file";
  const path = `${workspace.id}/${eventId}/${crypto.randomUUID()}-${safe}`;
  const { data, error } = await supabase.storage.from("event-files").createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Не вдалося підготувати завантаження");
  return { path, token: data.token };
}

/** Крок 2: після завантаження записуємо файл у БД (перевіряємо, що він справді лежить у Storage). */
export async function registerUploadedFile(input: { eventId: string; kind: string; path: string; name: string; mime: string; size: number }) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  if (!input.path.startsWith(`${workspace.id}/${input.eventId}/`)) throw new Error("Некоректний шлях файлу");
  const { error: nf } = await supabase.storage.from("event-files").createSignedUrl(input.path, 10);
  if (nf) throw new Error("Файл не знайдено в сховищі");
  const kind = Object.keys(FILE_KINDS).includes(input.kind) ? input.kind : "other";
  const { error } = await supabase.from("event_files").insert({
    event_id: input.eventId, kind, storage_path: input.path, file_name: input.name.slice(0, 200),
    mime: input.mime || null, size: input.size, uploaded_by: user.id,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/events/${input.eventId}`);
}

export async function deleteFile(fd: FormData) {
  const { supabase, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const id = String(fd.get("id"));
  const { data } = await supabase.from("event_files").select("storage_path").eq("id", id).maybeSingle();
  if (data) await supabase.storage.from("event-files").remove([data.storage_path]);
  await supabase.from("event_files").delete().eq("id", id);
  revalidatePath(`/events/${String(fd.get("event_id"))}`);
}

// ---------- Теми ----------
export async function createTopic(fd: FormData) {
  const { supabase, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const name = s(fd, "name");
  if (!name) return;
  await supabase.from("topics").insert({ workspace_id: workspace.id, name: name.slice(0, 40), color: s(fd, "color") ?? "#6366f1" });
  revalidatePath("/", "layout");
}

export async function deleteTopic(fd: FormData) {
  const { supabase, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  await supabase.from("topics").delete().eq("id", String(fd.get("id")));
  revalidatePath("/", "layout");
}

// ---------- Команда ----------
export async function createWorkspace(fd: FormData) {
  const supabase = await createClient();
  const name = s(fd, "name");
  if (!name) return;
  const { data, error } = await supabase.rpc("create_workspace", { ws_name: name.slice(0, 60) });
  if (error) throw new Error(error.message);
  (await cookies()).set("ws", data as string, { path: "/", maxAge: 31536000, sameSite: "lax" });
  redirect("/settings");
}

export async function inviteMember(fd: FormData) {
  const { supabase, user, workspace, isOwner } = await getCtx();
  if (!isOwner) throw new Error("Запрошувати може лише власник");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const role = s(fd, "role") ?? "editor";
  if (!/^\S+@\S+\.\S+$/.test(email)) return;

  const admin = createAdmin();
  const { data: p } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (p) {
    // користувач уже зареєстрований — додаємо одразу
    await supabase.from("workspace_members").upsert({ workspace_id: workspace.id, user_id: p.id, role });
  } else {
    await supabase.from("workspace_invites").upsert(
      { workspace_id: workspace.id, email, role, invited_by: user.id, accepted_at: null },
      { onConflict: "workspace_id,email" },
    );
  }
  revalidatePath("/settings");
}

export async function removeMember(fd: FormData) {
  const { supabase, workspace, isOwner, user } = await getCtx();
  if (!isOwner) throw new Error("Лише власник");
  const uid = String(fd.get("user_id"));
  if (uid === user.id) throw new Error("Не можна видалити себе");
  await supabase.from("workspace_members").delete().eq("workspace_id", workspace.id).eq("user_id", uid);
  revalidatePath("/settings");
}

export async function cancelInvite(fd: FormData) {
  const { supabase, isOwner } = await getCtx();
  if (!isOwner) throw new Error("Лише власник");
  await supabase.from("workspace_invites").delete().eq("id", String(fd.get("id")));
  revalidatePath("/settings");
}

// ---------- Пароль і вхід через Google ----------
const appOrigin = async () => {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const host = (await headers()).get("host") ?? "localhost:3000";
  return `${/^(localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
};
const resetHits = new Map<string, number>(); // захист від спаму: 1 запит/хв на пошту

/** «Забув пароль»: посилання для скидання надсилається в Telegram, підключений до акаунта (листи не потрібні). */
export async function requestPasswordReset(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) redirect("/login?mode=reset&error=email");
  if (Date.now() - (resetHits.get(email) ?? 0) > 60_000) {
    resetHits.set(email, Date.now());
    try {
      const admin = createAdmin();
      const { data: prof } = await admin.from("profiles").select("telegram_chat_id").ilike("email", email.replace(/[%_\\]/g, "\\$&")).maybeSingle();
      if (prof?.telegram_chat_id) {
        const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
        const token = data?.properties?.hashed_token;
        if (!error && token) {
          const link = `${await appOrigin()}/auth/reset?token_hash=${encodeURIComponent(token)}`;
          await sendMessage(
            prof.telegram_chat_id,
            `🔐 <b>Скидання пароля EventLog</b>\nВідкрий це посилання в браузері (діє недовго, один раз):\n<code>${link}</code>\n\nЯкщо це не ти — просто ігноруй повідомлення.`,
          );
        }
      }
    } catch (e) {
      console.error("requestPasswordReset:", e);
    }
  }
  // відповідь однакова завжди — не розкриваємо, чи існує акаунт
  redirect("/login?info=reset");
}

export async function changePassword(fd: FormData) {
  const { supabase } = await getCtx();
  const pw = String(fd.get("password") ?? "");
  if (pw.length < 8) redirect("/settings?pw=short#password");
  if (pw !== String(fd.get("password2") ?? "")) redirect("/settings?pw=mismatch#password");
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) redirect(`/settings?pw=err&msg=${encodeURIComponent(error.message)}#password`);
  redirect("/settings?pw=ok#password");
}

export async function signInGoogle() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await appOrigin()}/auth/callback` },
  });
  if (error || !data?.url) redirect(`/login?error=google&msg=${encodeURIComponent(error?.message ?? "")}`);
  redirect(data.url);
}

// ---------- Telegram / Календар ----------
export async function genTelegramCode() {
  const { supabase, user } = await getCtx();
  const code = randomBytes(8).toString("hex");
  await supabase.from("profiles").update({
    telegram_link_code: code,
    telegram_link_expires: new Date(Date.now() + 60 * 60_000).toISOString(),
  }).eq("id", user.id);
  revalidatePath("/settings");
}

export async function unlinkTelegram() {
  const { supabase, user } = await getCtx();
  await supabase.from("profiles").update({ telegram_chat_id: null }).eq("id", user.id);
  revalidatePath("/settings");
}

export async function regenCalendarToken() {
  const { supabase, user } = await getCtx();
  await supabase.from("profiles").update({ calendar_token: randomBytes(24).toString("hex") }).eq("id", user.id);
  revalidatePath("/settings");
}

export async function enablePortfolio() {
  const { supabase, user } = await getCtx();
  await supabase.from("profiles").update({ portfolio_token: randomBytes(24).toString("hex") }).eq("id", user.id);
  revalidatePath("/settings");
}

export async function disablePortfolio() {
  const { supabase, user } = await getCtx();
  await supabase.from("profiles").update({ portfolio_token: null }).eq("id", user.id);
  revalidatePath("/settings");
}

export async function clearErrors() {
  const { user } = await getCtx();
  if (!isAdminEmail(user.email)) return;
  await createAdmin().from("app_errors").delete().not("id", "is", null);
  revalidatePath("/errors");
}

export async function saveGoals(fd: FormData) {
  const { supabase, user } = await getCtx();
  const raw = String(fd.get("goal_hours") ?? "").trim();
  const n = raw ? Math.round(Number(raw)) : null;
  const goal = n !== null && isFinite(n) && n > 0 && n <= 5000 ? n : null;
  const base = { goal_hours: goal, weekly_digest: fd.get("weekly_digest") === "on" };
  const { error } = await supabase.from("profiles").update({ ...base, email_reminders: fd.get("email_reminders") === "on" }).eq("id", user.id);
  if (error) await supabase.from("profiles").update(base).eq("id", user.id); // колонки ще нема (не виконано supabase/v9.sql)
  revalidatePath("/settings");
  revalidatePath("/");
}


// ---------- Обговорення та «хто йде» (спільні простори) ----------
export async function addComment(fd: FormData) {
  const { supabase, user, workspace } = await getCtx();
  const eventId = String(fd.get("event_id") ?? "");
  const body = String(fd.get("body") ?? "").trim().slice(0, 2000);
  if (!eventId || !body) return;
  const { data: ev } = await supabase.from("events").select("id").eq("id", eventId).eq("workspace_id", workspace.id).maybeSingle();
  if (!ev) throw new Error("Захід не знайдено");
  const { error } = await supabase.from("event_comments").insert({ event_id: eventId, user_id: user.id, body });
  if (error) throw new Error(error.message);
  revalidatePath(`/events/${eventId}`);
}

export async function deleteComment(fd: FormData) {
  const { supabase } = await getCtx();
  await supabase.from("event_comments").delete().eq("id", String(fd.get("id") ?? ""));
  revalidatePath(`/events/${String(fd.get("event_id") ?? "")}`);
}

export async function toggleGoing(fd: FormData) {
  const { supabase, user, workspace } = await getCtx();
  const eventId = String(fd.get("event_id") ?? "");
  const { data: ev } = await supabase.from("events").select("id").eq("id", eventId).eq("workspace_id", workspace.id).maybeSingle();
  if (!ev) throw new Error("Захід не знайдено");
  const { data: mine } = await supabase.from("event_going").select("event_id").eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
  if (mine) await supabase.from("event_going").delete().eq("event_id", eventId).eq("user_id", user.id);
  else await supabase.from("event_going").insert({ event_id: eventId, user_id: user.id });
  revalidatePath(`/events/${eventId}`);
}


// ---------- ШІ-заповнення форми нового заходу на сайті ----------
export type PrefillResult =
  | { ok: true; fields: Record<string, string | boolean>; topics: string[]; note?: string }
  | { ok: false; error: string };

const toLocalInput = (v: string): string | null => {
  if (!/^\d{4}-\d\d-\d\d/.test(v)) return null;
  if (/Z|[+-]\d\d:\d\d$/.test(v)) return isoToLocalInput(new Date(v).toISOString());
  return v.length <= 10 ? `${v}T00:00` : v.slice(0, 16);
};

/** Вставляєш текст афіші, повідомлення чи посилання — ШІ повертає поля для форми (нічого не зберігає). */
export async function prefillFromText(text: string): Promise<PrefillResult> {
  const { supabase, workspace, canEdit } = await getCtx();
  if (!canEdit) return { ok: false, error: "Немає прав додавати заходи." };
  const t = String(text ?? "").trim().slice(0, 6000);
  if (t.length < 3) return { ok: false, error: "Встав текст або посилання." };

  const urls = extractUrls(t).slice(0, 3);
  const pages = (await Promise.all(urls.map(fetchPage))).filter((p): p is NonNullable<typeof p> => !!p);
  const { data: topicRows } = await supabase.from("topics").select("name").eq("workspace_id", workspace.id);

  const out: Record<string, string | boolean> = {};
  const set = (k: string, v: unknown) => { if (v !== null && v !== undefined && v !== "") out[k] = typeof v === "boolean" ? v : String(v); };
  let topics: string[] = [];
  let note: string | undefined;

  try {
    const draft = await parseMessage({ text: t, pages, events: [], topics: (topicRows ?? []).map((x: any) => x.name) });
    if (draft.action === "ignore") return { ok: false, error: draft.summary || "Не знайшла в тексті заходу. Додай назву й дату." };
    const f = draft.fields;
    set("title", f.title); set("description", f.description?.slice(0, 1500)); set("type", f.type); set("status", f.status); set("my_role", f.my_role);
    for (const k of ["starts_at", "ends_at", "registration_deadline"] as const) { const v = f[k] ? toLocalInput(String(f[k])) : null; if (v) set(k, v); }
    set("is_online", f.is_online); set("location", f.location); set("url", f.url); set("registration_url", f.registration_url);
    set("drive_url", f.drive_url); set("published_url", f.published_url); set("hours", f.hours); set("result", f.result); set("notes", f.notes);
    for (const l of draft.links ?? []) {
      if (l.kind === "drive" && !out.drive_url) set("drive_url", l.url);
      if (l.kind === "published" && !out.published_url) set("published_url", l.url);
      if (l.kind === "registration" && !out.registration_url) set("registration_url", l.url);
    }
    topics = draft.topics ?? [];
  } catch (e: any) {
    // ШІ недоступний — хоча б назва зі сторінки й посилання
    const msg = String(e?.message ?? e).slice(0, 90);
    set("title", pages[0]?.title || t.split("\n")[0].slice(0, 120));
    set("url", urls[0]);
    note = `ШІ зараз недоступний (${msg}), тому заповнено лише назву й посилання.`;
  }
  if (!out.title) return { ok: false, error: "Не вдалося визначити назву заходу. Додай її вручну." };
  return { ok: true, fields: out, topics, note };
}

// ---------- Дублювання заходу (для регулярних подій) ----------
export async function duplicateEvent(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const id = String(fd.get("id") ?? "");
  const { data: src, error } = await supabase.from("events").select("*").eq("id", id).eq("workspace_id", workspace.id).single();
  if (error || !src) throw new Error("Захід не знайдено");
  const copy = {
    title: `${src.title} (копія)`, description: src.description, type: src.type, my_role: src.my_role,
    is_online: src.is_online, location: src.location, url: src.url, registration_url: src.registration_url, hours: src.hours,
    status: "idea", starts_at: null, ends_at: null, registration_deadline: null,
  };
  const { data: created, error: insErr } = await supabase.from("events").insert({ ...copy, workspace_id: workspace.id, created_by: user.id, source: "web" }).select("id").single();
  if (insErr || !created) throw new Error(insErr?.message ?? "Не вдалося створити копію");
  const { data: tps } = await supabase.from("event_topics").select("topic_id").eq("event_id", id);
  if (tps?.length) await supabase.from("event_topics").insert(tps.map((x: any) => ({ event_id: created.id, topic_id: x.topic_id })));
  await supabase.from("event_updates").insert({ event_id: created.id, user_id: user.id, source: "web", summary: "Створено як копію" });
  revalidatePath("/", "layout");
  redirect(`/events/${created.id}?tab=edit`);
}


// ---------- Масові дії над заходами ----------
export async function bulkEvents(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const ids = [...new Set(fd.getAll("ids").map(String))].slice(0, 300);
  const act = String(fd.get("act") ?? "");
  const back = String(fd.get("back") ?? "");
  const keep = /^[\w=&%.,:+\-]*$/.test(back) ? back : "";
  let n = 0;
  if (ids.length) {
    if (act === "trash") {
      for (const id of ids) { try { await trashEvent(supabase, workspace.id, id, user.id); n++; } catch { /* пропускаємо зайняті */ } }
    } else if (SETTABLE.includes(act)) {
      const { data, error } = await supabase.from("events").update({ status: act }).in("id", ids).eq("workspace_id", workspace.id).select("id");
      if (error) throw new Error(error.message);
      n = data?.length ?? 0;
      if (data?.length) await supabase.from("event_updates").insert(data.map((r: any) => ({ event_id: r.id, user_id: user.id, source: "web", summary: `Статус: ${STATUS_LABEL[act] ?? act} (масова дія)` })));
    }
  }
  revalidatePath("/", "layout");
  redirect(`/events?${keep ? keep + "&" : ""}bulk=${n}`);
}

// ---------- Імпорт заходів із .ics (Google Calendar, Apple, Outlook) ----------
export async function importIcs(fd: FormData) {
  const { supabase, user, workspace, canEdit } = await getCtx();
  if (!canEdit) throw new Error("Немає прав");
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return redirect("/settings?imp=empty#import");
  if (file.size > 2_000_000) return redirect("/settings?imp=big#import");
  const items = parseIcs(await file.text()).slice(0, 500);
  if (!items.length) return redirect("/settings?imp=none#import");

  const status = fd.get("status") === "idea" ? "idea" : "registered";
  const skipPast = fd.get("skip_past") === "on";
  const now = Date.now();

  const { data: existing } = await supabase.from("events").select("title,starts_at").eq("workspace_id", workspace.id).limit(5000);
  const key = (t: string, st: string | null) => `${t.trim().toLowerCase()}|${(st ?? "").slice(0, 16)}`;
  const seen = new Set((existing ?? []).map((e: any) => key(e.title, e.starts_at ? new Date(e.starts_at).toISOString() : null)));

  let dup = 0, past = 0;
  const rows: any[] = [];
  for (const it of items) {
    if (skipPast && it.starts_at && Date.parse(it.starts_at) < now) { past++; continue; }
    const k = key(it.title, it.starts_at);
    if (seen.has(k)) { dup++; continue; }
    seen.add(k);
    rows.push({
      title: it.title, description: it.description, type: "other", status, my_role: "participant",
      starts_at: it.starts_at, ends_at: it.ends_at, is_online: false, location: it.location, url: safeUrl(it.url),
      workspace_id: workspace.id, created_by: user.id, source: "web",
    });
  }

  let added = 0;
  const admin = createAdmin();
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { data, error } = await supabase.from("events").insert(chunk).select("id");
    if (error) throw new Error(error.message);
    added += data?.length ?? 0;
    // нагадування лише для майбутніх (щоб не робити сотні зайвих записів)
    for (let j = 0; j < (data?.length ?? 0); j++) {
      const r = chunk[j];
      if (r.starts_at && Date.parse(r.starts_at) > now) { try { await scheduleReminders(admin, { id: data![j].id, ...r }); } catch { /* не блокуємо імпорт */ } }
    }
  }
  revalidatePath("/", "layout");
  redirect(`/settings?imp=${added}:${dup}:${past}#import`);
}
