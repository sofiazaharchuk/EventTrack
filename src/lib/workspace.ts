import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { createAdmin } from "./supabase/admin";
import type { Role } from "./types";

export type WorkspaceLite = { id: string; name: string; role: Role };

/** Страховка: якщо тригер у БД не спрацював, створюємо профіль і особистий простір самі. */
async function bootstrap(userId: string, email: string) {
  const admin = createAdmin();

  const { data: prof } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!prof) {
    const { error } = await admin
      .from("profiles")
      .insert({ id: userId, email: email.toLowerCase(), display_name: email.split("@")[0] });
    if (error) throw new Error(`Не вдалося створити профіль: ${error.message}`);
  }

  const { data: ws, error: e1 } = await admin
    .from("workspaces")
    .insert({ name: "Мій простір", created_by: userId })
    .select("id")
    .single();
  if (e1 || !ws) throw new Error(`Не вдалося створити простір: ${e1?.message}`);

  const { error: e2 } = await admin.from("workspace_members").insert({ workspace_id: ws.id, user_id: userId, role: "owner" });
  if (e2) throw new Error(`Не вдалося додати до простору: ${e2.message}`);

  await admin.from("profiles").update({ default_workspace_id: ws.id }).eq("id", userId);
  await admin.from("topics").insert(
    [
      ["Кібербезпека", "#ef4444"], ["Python", "#3b82f6"], ["AI / ML", "#8b5cf6"],
      ["Web", "#10b981"], ["Data", "#f59e0b"], ["Soft skills", "#ec4899"],
    ].map(([name, color]) => ({ workspace_id: ws.id, name, color })),
  );

  // запрошення, що чекали на цю пошту
  const { data: invites } = await admin.from("workspace_invites").select("*").eq("email", email.toLowerCase()).is("accepted_at", null);
  for (const inv of invites ?? []) {
    await admin.from("workspace_members").upsert({ workspace_id: inv.workspace_id, user_id: userId, role: inv.role });
    await admin.from("workspace_invites").update({ accepted_at: new Date().toISOString() }).eq("id", inv.id);
  }
}

async function loadWorkspaces(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data, error } = await supabase.from("workspace_members").select("role, workspaces(id, name)").eq("user_id", userId);
  if (error) {
    throw new Error(`База даних: ${error.message}. Перевір, що весь файл supabase/schema.sql виконано в Supabase (SQL Editor).`);
  }
  return (data ?? [])
    .filter((m: any) => m.workspaces)
    .map((m: any) => ({ id: m.workspaces.id, name: m.workspaces.name, role: m.role as Role })) as WorkspaceLite[];
}

/** Поточний користувач + активний простір (cookie `ws`, інакше перший). Кешується на один запит. */
export const getCtx = cache(async () => {
  const supabase = await createClient();
  // getClaims — локальна перевірка JWT (швидко); getUser — запасний варіант
  let found: { id: string; email?: string } | null = null;
  const auth: any = supabase.auth;
  if (typeof auth.getClaims === "function") {
    const { data } = await auth.getClaims();
    if (data?.claims?.sub) found = { id: data.claims.sub, email: data.claims.email };
  } else {
    const { data } = await supabase.auth.getUser();
    if (data.user) found = { id: data.user.id, email: data.user.email ?? undefined };
  }
  if (!found) return redirect("/login");
  const user = found;

  let workspaces = await loadWorkspaces(supabase, user.id);
  if (!workspaces.length) {
    await bootstrap(user.id, user.email ?? `${user.id}@unknown`);
    workspaces = await loadWorkspaces(supabase, user.id);
  }

  const wanted = (await cookies()).get("ws")?.value;
  const workspace = workspaces.find((w) => w.id === wanted) ?? workspaces[0];
  if (!workspace) throw new Error("Не вдалося створити робочий простір для цього акаунта.");

  return {
    supabase,
    user,
    workspace,
    workspaces,
    canEdit: workspace.role !== "viewer",
    isOwner: workspace.role === "owner",
  };
});
