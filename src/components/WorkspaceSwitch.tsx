"use client";
import { switchWorkspace } from "@/app/actions";

/** Перемикач простору: перемикає одразу після вибору (раніше на телефоні кнопка «Перемкнути» була прихована, і вибір не спрацьовував).
 *  На телефоні й у вузькій панелі показується як іконка, а вибір відкривається рідним списком. */
export function WorkspaceSwitch({ workspaces, current }: { workspaces: { id: string; name: string }[]; current: string }) {
  const name = workspaces.find((w) => w.id === current)?.name ?? "Простір";
  return (
    <form action={switchWorkspace} className="wsw" title={`Простір: ${name}`}>
      <select name="ws" defaultValue={current} aria-label="Простір" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
      </select>
      <span className="wsw-ic" aria-hidden="true">🗂</span>
    </form>
  );
}
