/* Sound, synthesised in the browser: waves on the beach, gulls, and little cues for the game.
   Browsers only allow sound after the first click, so nothing plays until then. */
(function () {
  let ctx = null, master = null, waves = null, muted = false, nextGull = 0;
  try { muted = localStorage.getItem("castaway-muted") === "1"; } catch (e) { /* ignore */ }

  function noise(seconds = 2) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function start() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(ctx.destination);
    const src = ctx.createBufferSource();
    src.buffer = noise();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    waves = ctx.createGain();
    waves.gain.value = 0;
    src.connect(filter).connect(waves).connect(master);
    src.start();
    setInterval(ambience, 100);
  }

  // Waves wash in and out every few seconds; gulls call now and then
  function ambience() {
    if (ctx.state !== "running") return;
    const t = ctx.currentTime;
    const wash = Math.max(0, Math.sin(t * 0.9)) ** 3;
    waves.gain.setTargetAtTime(0.05 + wash * 0.22, t, 0.3);
    if (t > nextGull) {
      gull();
      nextGull = t + 6 + Math.random() * 12;
    }
  }

  const tone = (type, freq, at, dur, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + dur + 0.05);
    return o;
  };

  function gull() {
    const t = ctx.currentTime;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
      const s = t + i * 0.3, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(1500, s);
      o.frequency.linearRampToValueAtTime(2300, s + 0.06);
      o.frequency.exponentialRampToValueAtTime(1100, s + 0.22);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.03, s + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.25);
      o.connect(g).connect(master);
      o.start(s);
      o.stop(s + 0.3);
    }
  }

  const SOUNDS = {
    start: () => { const t = ctx.currentTime; tone("sine", 660, t, 0.25, 0.1); tone("sine", 880, t + 0.12, 0.35, 0.1); },
    stop: () => { const t = ctx.currentTime; tone("sine", 880, t, 0.25, 0.08); tone("sine", 660, t + 0.12, 0.35, 0.08); },
    collect: () => { const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone("triangle", f, t + i * 0.08, 0.5, 0.1)); },
    penalty: () => {
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(220, t);
      o.frequency.exponentialRampToValueAtTime(110, t + 0.35);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.45);
    },
    fanfare: () => { const t = ctx.currentTime; [392, 523, 659, 784, 659, 1047].forEach((f, i) => tone("triangle", f, t + i * 0.15, 0.55, 0.1)); },
    whistle: () => { const t = ctx.currentTime; tone("sine", 1200, t, 0.5, 0.06); tone("sine", 1500, t + 0.3, 0.7, 0.06); },
  };

  CW.audio = {
    play(name) { if (ctx && !muted && ctx.state === "running" && SOUNDS[name]) SOUNDS[name](); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem("castaway-muted", muted ? "1" : "0"); } catch (e) { /* ignore */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.1);
      return muted;
    },
  };

  const unlock = () => { start(); if (ctx && ctx.state === "suspended") ctx.resume(); };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);

  CW.on("session_start", () => CW.audio.play("start"));
  CW.on("session_end", () => CW.audio.play("stop"));
  CW.on("collect", () => CW.audio.play("collect"));
  CW.on("penalty", () => CW.audio.play("penalty"));
  CW.on("mission_done", () => setTimeout(() => CW.audio.play("fanfare"), 600));
  CW.on("advance", () => CW.audio.play("whistle"));
})();
