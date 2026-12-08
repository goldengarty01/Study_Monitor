/* Small building blocks used by every page. */
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";

export function Layout({ right, wide, children }) {
  return (
    <>
      <header className="topbar">
        <Link className="logo" to="/">FOCUS<span>.</span></Link>
        <nav className="nav">{right}</nav>
      </header>
      <main className={`page${wide ? " wide" : ""}`}>{children}</main>
    </>
  );
}

/** A message box: msg = { text, kind: "error" | "ok" | "info" | "warn" } or null. */
export function Msg({ msg }) {
  if (!msg || !msg.text) return null;
  return <p className={`msg ${msg.kind || "error"}`}>{msg.text}</p>;
}

export function NotConnected() {
  return (
    <div className="msg warn">
      This website isn't connected to Supabase yet. Fill in <code>app/.env.local</code> (see <code>supabase/SETUP.md</code>), then restart.
    </div>
  );
}

/** Runs an async action with a busy flag (for "Please wait…" buttons). */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async fn => {
    setBusy(true);
    try { return await fn(); } finally { setBusy(false); }
  }, []);
  return [run, busy];
}

export function Submit({ busy, disabled, children, className = "btn wide", ...rest }) {
  return <button {...rest} className={className} type="submit" disabled={busy || disabled}>{busy ? "Please wait…" : children}</button>;
}
