import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createAdmin } from "@/lib/supabase/admin";
import { PortfolioView } from "@/components/PortfolioView";
import { PrintButton } from "@/components/PrintButton";
import type { EventRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Портфоліо", robots: { index: false, follow: false } };

/** Публічне портфоліо за секретним посиланням: лише завершені/відвідані заходи, без файлів, нотаток і приватних посилань. */
export default async function PublicPortfolio({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32,64}$/.test(token)) notFound();
  const admin = createAdmin();
  const { data: p } = await admin.from("profiles").select("display_name, default_workspace_id").eq("portfolio_token", token).maybeSingle();
  if (!p?.default_workspace_id) notFound();
  const { data } = await admin
    .from("events")
    .select("id,title,type,my_role,status,starts_at,ends_at,created_at,hours,result,published_url,event_topics(topics(id,name,color)),event_files(id,kind)")
    .eq("workspace_id", p.default_workspace_id)
    .in("status", ["attended", "completed"])
    .order("starts_at", { ascending: false, nullsFirst: false })
    .limit(500);
  const events = (data ?? []) as unknown as EventRow[];
  return (
    <main className="pf-public">
      <div className="noprint" style={{ textAlign: "right", marginBottom: 12 }}><PrintButton /></div>
      <div className="card pf-card"><PortfolioView events={events} title={`Портфоліо участі${p.display_name ? ` — ${p.display_name}` : ""}`} /></div>
      <p className="small muted noprint" style={{ textAlign: "center", marginTop: 18 }}>Хочеш таке саме? <a href="/welcome">Створи портфоліо в EventLog — безкоштовно</a></p>
    </main>
  );
}
