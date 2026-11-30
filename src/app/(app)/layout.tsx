import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { signOut, switchWorkspace } from "../actions";
import { NavLinks } from "@/components/NavLinks";
import { CommandPalette, PaletteButton, PaletteIcon } from "@/components/CommandPalette";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, workspace, workspaces } = await getCtx();
  return (
    <div className="shell">
      <aside className="side">
        <div className="logo"><img src="/icons/favicon-64.png" alt="" width={26} height={26} /><span>EventLog</span></div>
        <nav className="navs" aria-label="Меню"><NavLinks /></nav>
        <PaletteIcon />
        <Link className="btn primary newbtn" href="/events/new"><span className="plus">+</span><span className="lbl"> Новий захід</span></Link>
        <div className="spacer" />
        {workspaces.length > 1 && (
          <form action={switchWorkspace}>
            <select name="ws" defaultValue={workspace.id} aria-label="Простір">
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
            <button className="btn sm" style={{ marginTop: 4, width: "100%" }}>Перемкнути</button>
          </form>
        )}
        <div className="user"><div className="av">{(user.email ?? "?")[0].toUpperCase()}</div><div className="small muted" style={{ wordBreak: "break-all" }}>{user.email}</div></div>
        <form action={signOut}><button className="btn sm" style={{ width: "100%" }}>Вийти</button></form>
      </aside>
      <main className="main"><PaletteButton />{children}</main>
      <CommandPalette />
    </div>
  );
}
