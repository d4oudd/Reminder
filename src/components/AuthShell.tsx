import "@fontsource-variable/figtree";
import "./auth.css";
import { basePath } from "@/lib/site";

/* eslint-disable @next/next/no-img-element */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const logo = <div className="brand"><img src={`${basePath}/icon.svg`} alt="" width="44" height="44" />Reminder</div>;
  return (
    <div className="auth">
      <aside>
        {logo}
        <div>
          <h2>Every dose on time. Family close by.</h2>
          <p>Reminder keeps your medicines, stock and history in one calm place.</p>
        </div>
        <div className="spacer" aria-hidden="true" />
      </aside>
      <section><div className="panel">{logo}{children}</div></section>
    </div>
  );
}
