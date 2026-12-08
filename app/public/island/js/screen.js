/* Screen watching for the website version. The browser lets a page see your screen only after you
   choose to share it (each visit), and only as pictures: no window titles, and it can't close tabs.
   FOCUS requires the entire screen: sharing one tab or window is refused, so nothing can hide outside it. Every few seconds, while you're working outside the game page, a picture of the shared screen is
   judged by the image model in screen-worker.js. */
export function createScreenWatch(onChange) {
  let stream = null, video = null, worker = null, ready = false, busy = false, latest = null, error = null, loading = 0;

  function stop() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    video = null;
    latest = null;
    onChange();
  }

  /** Ask to share the entire screen. Returns "ok", "cancelled" or "not-entire-screen". */
  async function start() {
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "monitor", frameRate: 1 },   // suggest "Entire screen" first
        audio: false, monitorTypeSurfaces: "include", selfBrowserSurface: "exclude", surfaceSwitching: "exclude",
      });
    } catch (e) {
      stream = null;
      onChange();
      return "cancelled";
    }
    const track = stream.getVideoTracks()[0];
    const surface = track.getSettings().displaySurface;
    if (surface && surface !== "monitor") {   // a tab or a window: not enough
      stream.getTracks().forEach(t => t.stop());
      stream = null;
      onChange();
      return "not-entire-screen";
    }
    track.addEventListener("ended", stop);   // "Stop sharing" in the browser
    video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await video.play().catch(() => {});
    if (!worker) {
      worker = new Worker(new URL("./screen-worker.js", import.meta.url), { type: "module" });
      worker.onerror = e => { error = e.message || "the screen check couldn't start"; onChange(); };
      worker.onmessage = ({ data }) => {
        if (data.type === "ready") ready = true;
        if (data.type === "progress") loading = data.pct;
        if (data.type === "error") error = data.message;
        if (data.type === "score") { latest = { score: data.score, top: data.top, at: performance.now() / 1000 }; busy = false; }
        onChange();
      };
    }
    onChange();
    return "ok";
  }

  /** The current picture of the shared screen. Taken straight from the screen share (ImageCapture): a
      hidden video element can stop updating while the game tab is in the background. */
  async function grab() {
    const track = stream.getVideoTracks()[0];
    if ("ImageCapture" in window) {
      try { return await new ImageCapture(track).grabFrame(); } catch (e) { /* fall back to the video element */ }
    }
    if (!video || video.readyState < 2) return null;
    return createImageBitmap(video);
  }

  async function check() {
    if (!stream || !ready || busy) return;
    busy = true;
    try {
      const frame = await grab();
      if (!frame) { busy = false; return; }
      const w = frame.width, h = frame.height, scale = Math.min(1, 448 / w);
      // The whole screen, and its centre (where a video usually plays)
      const whole = await createImageBitmap(frame, { resizeWidth: Math.round(w * scale), resizeHeight: Math.round(h * scale) });
      const centre = await createImageBitmap(frame, Math.round(w * 0.15), Math.round(h * 0.12), Math.round(w * 0.6), Math.round(h * 0.7),
        { resizeWidth: 336, resizeHeight: Math.round(336 * (h * 0.7) / (w * 0.6)) });
      frame.close && frame.close();
      worker.postMessage({ type: "judge", bitmaps: [whole, centre] }, [whole, centre]);
    } catch (e) {
      busy = false;
    }
  }

  return {
    start, stop, check,
    get on() { return !!stream; },
    get ready() { return ready; },
    get error() { return error; },
    get latest() { return latest; },
    get loading() { return loading; },
  };
}
