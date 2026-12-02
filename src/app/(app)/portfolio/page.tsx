import { getCtx } from "@/lib/workspace";
import { queryEvents } from "@/lib/queries";
import { PortfolioView } from "@/components/PortfolioView";
import { PrintButton } from "@/components/PrintButton";
import Link from "next/link";
import { Icon } from "@/components/Icon";

export default async function Portfolio({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, workspace, user } = await getCtx();
  const [all, { data: topics }, { data: profile }] = await Promise.all([
    queryEvents(supabase, workspace.id, { from: sp.from || undefined, to: sp.to || undefined, topic: sp.topic || undefined }, { asc: false }),
    supabase.from("topics").select("id,name").eq("workspace_id", workspace.id).order("name"),
    supabase.from("profiles").select("display_name,email,portfolio_token").eq("id", user.id).maybeSingle(),
  ]);
  const events = all.filter((e) => e.status === "attended" || e.status === "completed");
  const name = profile?.display_name || profile?.email || "";
  const period = sp.from || sp.to ? `${sp.from ?? "…"} — ${sp.to ?? "…"}` : "за весь час";

  return (
    <>
      <div className="row between noprint">
        <h1 style={{ margin: 0 }}>Портфоліо</h1>
        <div className="row">
          <PrintButton />
          <Link className="btn" href="/settings#portfolio"><Icon n="link" s={16} /> Публічне посилання</Link>
        </div>
      </div>
      <form className="card grid g3 noprint" method="get">
        <div><label>Від</label><input type="date" name="from" defaultValue={sp.from ?? ""} /></div>
        <div><label>До</label><input type="date" name="to" defaultValue={sp.to ?? ""} /></div>
        <div>
          <label>Тема</label>
          <select name="topic" defaultValue={sp.topic ?? ""}>
            <option value="">Усі</option>
            {topics?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div style={{ alignSelf: "end" }}><button className="btn primary">Показати</button></div>
      </form>
      <div className="card pf-card">
        <PortfolioView events={events} title={`Портфоліо участі${name ? ` — ${name}` : ""}`} subtitle={`Період: ${period}`} linkBase footerUrl={profile?.portfolio_token && process.env.NEXT_PUBLIC_APP_URL ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/p/${profile.portfolio_token}` : undefined} />
      </div>
      <p className="small muted noprint">У портфоліо потрапляють заходи зі статусом «Завершено» або «Відвідано». Для PDF натисни «Зберегти як PDF» і в вікні друку обери «Зберегти як PDF» (вимкни «Колонтитули»).</p>
    </>
  );
}
