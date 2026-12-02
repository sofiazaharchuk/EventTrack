import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { signOut } from "../actions";
import { NavLinks } from "@/components/NavLinks";
import { WorkspaceSwitch } from "@/components/WorkspaceSwitch";
import { Shortcuts } from "@/components/Shortcuts";
import { ThemeButton } from "@/components/ThemeSwitch";
import { CommandPalette, PaletteButton, PaletteIcon } from "@/components/CommandPalette";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, workspace, workspaces } = await getCtx();
  return (
    <div className="shell">
      <aside className="side">
        <div className="sidetop">
          <div className="logo"><img src="/icons/favicon-64.png" alt="" width={28} height={28} /><span>EventLog</span></div>
          <ThemeButton />
        </div>
        <nav className="navs" aria-label="Меню"><NavLinks /></nav>
        <PaletteIcon />
        <Link className="btn primary newbtn" href="/events/new"><span className="plus">+</span><span className="lbl"> Новий захід</span></Link>
        <div className="spacer" />
        {workspaces.length > 1 && <WorkspaceSwitch workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))} current={workspace.id} />}
        <div className="user"><div className="av">{(user.email ?? "?")[0].toUpperCase()}</div><div className="small muted" style={{ wordBreak: "break-all" }}>{user.email}</div></div>
        <form action={signOut} className="signout"><button className="btn sm" style={{ width: "100%" }}>Вийти</button></form>
      </aside>
      <main className="main"><PaletteButton />{children}</main>
      <CommandPalette />
      <Shortcuts />
    </div>
  );
}
