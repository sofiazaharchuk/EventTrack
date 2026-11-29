import { redirect } from "next/navigation";
import { getCtx } from "@/lib/workspace";
import { EventForm } from "@/components/EventForm";

export default async function NewEvent() {
  const { supabase, workspace, canEdit } = await getCtx();
  if (!canEdit) redirect("/events");
  const { data: topics } = await supabase.from("topics").select("id,name,color").eq("workspace_id", workspace.id).order("name");
  return (
    <>
      <h1>Новий захід</h1>
      <p className="muted small">Порада: простіше переслати інформацію Telegram-боту — він заповнить усе сам.</p>
      <EventForm topics={topics ?? []} selected={[]} />
    </>
  );
}
