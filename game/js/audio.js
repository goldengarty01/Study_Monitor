/* Sound, synthesised in the browser (no audio files): ocean, wind, rain, gulls, the ship's horn,
   the telegraph bell, thunder, impacts, chimes and coins.

   Browsers only allow sound after the first click, so nothing plays until then.
   The 3D scene reports the surroundings each frame with TG.audio.setEnv(). */
(function () {
  let ctx = null, master = null, layers = null, muted = false;
  let env = { sailing: false, storm: 0, rain: 0, nearLand: false, night: false };
  let nextGull = 0;
  try { muted = localStorage.getItem("titanic-muted") === "1"; } catch (e) { /* ignore */ }

  function noiseBuffer(seconds = 2) {
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function loop(filterType, freq, q = 0.7) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(master);
    src.start();
    return { gain, filter };
  }

  function start() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(ctx.destination);
    layers = { sea: loop("lowpass", 420), surf: loop("bandpass", 900, 0.5), wind: loop("bandpass", 600, 3), rain: loop("highpass", 3500) };
    setInterval(updateAmbience, 100);
  }

  // Waves swell and fall; wind and rain follow the weather
  function updateAmbience() {
    if (!ctx || ctx.state !== "running") return;
    const t = ctx.currentTime;
    const swell = 0.5 + 0.5 * Math.sin(t * 0.35) * Math.sin(t * 0.13 + 1);
    const set = (layer, value) => layer.gain.gain.setTargetAtTime(value, t, 0.4);
    set(layers.sea, 0.18 + 0.12 * swell + env.storm * 0.25);
    set(layers.surf, (env.sailing ? 0.05 : 0.015) + 0.03 * swell + env.storm * 0.08);
    set(layers.wind, 0.01 + env.storm * 0.12 + (env.night ? 0.01 : 0));
    layers.wind.filter.frequency.setTargetAtTime(500 + 400 * Math.sin(t * 0.7), t, 0.5);
    set(layers.rain, env.rain * 0.09);
    if (env.nearLand && !env.storm && t > nextGull) {
      gull();
      nextGull = t + 3 + Math.random() * 7;
    }
  }

  const tone = (type, freq, start, dur, vol, dest = master) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(dest);
    o.start(start);
    o.stop(start + dur + 0.05);
    return o;
  };

  function gull() {
    const t = ctx.currentTime;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      const s = t + i * 0.28, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(1500, s);
      o.frequency.linearRampToValueAtTime(2300, s + 0.06);
      o.frequency.exponentialRampToValueAtTime(1100, s + 0.22);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.035, s + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.25);
      o.connect(g).connect(master);
      o.start(s);
      o.stop(s + 0.3);
    }
  }

  function horn(duration = 2.2, pitch = 1) {
    // A deep steam whistle: a low chord through a muffling filter
    const t = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.25);
    g.gain.setValueAtTime(0.32, t + duration);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration + 0.9);
    filter.connect(g).connect(master);
    for (const f of [98, 123, 147]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f * pitch;
      o.detune.value = (Math.random() - 0.5) * 8;
      o.connect(filter);
      o.start(t);
      o.stop(t + duration + 1);
    }
  }

  function burst(dur, freq, vol, delay = 0) {
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur + 0.2);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }

  const SOUNDS = {
    horn: () => { horn(2.2); setTimeout(() => ctx && horn(1.2), 3200); },
    bell: () => {
      const t = ctx.currentTime;
      for (const at of [0, 0.35]) for (const [f, v] of [[1180, 0.12], [2360, 0.05], [3540, 0.02]]) tone("sine", f, t + at, 1.1, v);
    },
    crash: () => {
      burst(1.8, 260, 0.9);
      tone("sine", 48, ctx.currentTime, 1.4, 0.6);
      burst(1.2, 1800, 0.25, 0.25);   // ice scraping along the hull
    },
    thunder: () => { burst(3.5, 160, 0.7, 0.8 + Math.random()); burst(2.5, 90, 0.5, 1.2 + Math.random()); },
    chime: () => { const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => tone("sine", f, t + i * 0.11, 0.9, 0.1)); },
    fanfare: () => { const t = ctx.currentTime; [392, 523, 659, 784, 659, 1047].forEach((f, i) => tone("triangle", f, t + i * 0.16, 0.5, 0.09)); },
    coins: () => { const t = ctx.currentTime; for (let i = 0; i < 6; i++) tone("square", 1800 + Math.random() * 900, t + i * 0.07, 0.12, 0.025); },
    pop: () => { burst(0.25, 2500, 0.35); burst(1.4, 600, 0.15, 0.1); },
    morse: () => {
      // "CQD", the 1912 distress and attention call, as wireless dits and dahs
      let at = ctx.currentTime;
      for (const sym of "-.-. --.- -..") {
        if (sym === " ") { at += 0.21; continue; }
        const len = sym === "-" ? 0.21 : 0.07;
        tone("sine", 760, at, len, 0.08);
        at += len + 0.07;
      }
    },
    sad: () => horn(3.5, 0.75),
  };

  TG.audio = {
    play(name) {
      if (!ctx || muted || ctx.state !== "running" || !SOUNDS[name]) return;
      SOUNDS[name]();
    },
    setEnv(next) { Object.assign(env, next); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem("titanic-muted", muted ? "1" : "0"); } catch (e) { /* ignore */ }
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.1);
      return muted;
    },
  };

  // Browsers allow sound only after the first click or key press
  const unlock = () => { start(); if (ctx && ctx.state === "suspended") ctx.resume(); };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);

  TG.on("session_start", () => TG.audio.play("bell"));
  TG.on("depart", () => TG.audio.play("horn"));
  TG.on("arrive", e => { TG.audio.play("horn"); if (e.final) setTimeout(() => TG.audio.play("fanfare"), 2500); });
  TG.on("iceberg", e => TG.audio.play(e.hit ? "crash" : "bell"));
  TG.on("mission", () => TG.audio.play("chime"));
  TG.on("achievement", () => setTimeout(() => TG.audio.play("fanfare"), 400));
  TG.on("session_end", () => TG.audio.play("coins"));
  TG.on("purchase", () => TG.audio.play("coins"));
  TG.on("sink", () => TG.audio.play("sad"));
  TG.on("warning", () => TG.audio.play("morse"));
  TG.on("chapter", () => TG.audio.play("bell"));
  TG.on("fate", e => TG.audio.play(e.outcome === "avoided" ? "bell" : "crash"));
  TG.on("night", () => setTimeout(() => TG.audio.play("morse"), 2500));
})();
