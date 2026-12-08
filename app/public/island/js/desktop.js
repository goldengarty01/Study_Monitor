/* Talks to FOCUS Desktop, the small tray app that is the website's eyes on the whole computer
   (desktop/focus_desktop.py). It answers on this computer only, at http://127.0.0.1:47823:
   which app or browser tab is in front (verdict: focus / distraction / study / neutral / unknown), and it closes
   a distracting window or tab when asked. A web page can't see or do either of those by itself. */
const URL_BASE = "http://127.0.0.1:47823";

export function createDesktop(onChange = () => {}) {
  let present = false, latest = null, version = null;

  async function call(path, body) {
    const res = await fetch(URL_BASE + path, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    return res.json();
  }

  async function poll() {
    try {
      const d = await call("/status");
      if (d.app !== "focus-desktop") throw new Error("not FOCUS Desktop");
      latest = { ...d.front, at: performance.now() / 1000 };
      version = d.version;
      if (!present) { present = true; onChange(); }
    } catch (e) {
      latest = null;
      if (present) { present = false; onChange(); }
    }
  }
  poll();
  setInterval(poll, 1000);

  return {
    get present() { return present; },
    get version() { return version; },
    /** { hwnd, exe, title, verdict, reason, at } for whatever is in front, or null */
    get latest() { return latest; },
    session: studying => call("/session", { studying }).catch(() => null),
    /** Close exactly that window/tab if it's still in front: { closed, action, why } */
    close: (hwnd, title) => call("/close", { hwnd, title }).catch(() => null),
  };
}
