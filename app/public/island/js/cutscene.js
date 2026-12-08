/* The story so far: a cutscene in the game's own low-poly 3D, played before a new island game starts.
   Gazam sails with six shipmates and their captain. One stormy evening another pirate ship attacks: cannons, then
   swords. They lose, but the captain tells Gazam to hide, so Gazam climbs into a barrel. The ship burns and sinks,
   and the barrel drifts all night to an island that isn't on any map.
   CW.playIntro(done) shows it (with a Skip button) and calls done() at the end. Sounds are made in code. */
import * as THREE from "three";
import { mat, mesh, person, palm, jitter } from "./models.js";

const CW = window.CW;
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, c, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), typeof c === "number" ? mat(c) : c, x, y, z);
const glowMat = (color, i = 2) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, flatShading: true });
const END = 67;

const CAPTIONS = [
  [0.8, 6.6, "Gazam sailed the seas with six shipmates and their brave captain."],
  [7.6, 13.6, "One stormy evening, another pirate ship came out of the rain."],
  [14.6, 22.6, "Cannons roared across the waves."],
  [23.6, 30.6, "The enemy pirates swung aboard. Swords clashed on the deck."],
  [31.0, 34.9, "“Gazam, hide!” the captain shouted. “One of us must sail again!”"],
  [35.2, 38.0, "So Gazam hid inside an old barrel."],
  [38.6, 45.6, "Their ship caught fire, and sank beneath the stormy sea."],
  [46.6, 52.6, "All night long, the little barrel drifted on the waves."],
  [53.6, 61.4, "At sunrise, it washed up on an island that wasn't on any map."],
];

// The weather and light through the story: [time, look]
const ENV = [
  [0, { top: 0x3b3f8f, bottom: 0xff9a6a, fog: 0xd99a86, sun: 1.1, sunColor: 0xffb27a, wave: 0.45, rain: 0, sea: 0x2a6f9e, near: 60, far: 320 }],
  [7, { top: 0x3b3f8f, bottom: 0xff9a6a, fog: 0xd99a86, sun: 1.1, sunColor: 0xffb27a, wave: 0.45, rain: 0, sea: 0x2a6f9e, near: 60, far: 320 }],
  [11, { top: 0x1a1f33, bottom: 0x3a3f55, fog: 0x2e3448, sun: 0.35, sunColor: 0x9aa8c8, wave: 1.3, rain: 1, sea: 0x1d3448, near: 25, far: 150 }],
  [44, { top: 0x1a1f33, bottom: 0x3a3f55, fog: 0x2e3448, sun: 0.35, sunColor: 0x9aa8c8, wave: 1.3, rain: 1, sea: 0x1d3448, near: 25, far: 150 }],
  [48, { top: 0x0a1430, bottom: 0x1d2d55, fog: 0x1d2d55, sun: 0.45, sunColor: 0x9fb4ff, wave: 0.45, rain: 0, sea: 0x16304f, near: 15, far: 90 }],
  [52, { top: 0x0a1430, bottom: 0x1d2d55, fog: 0x1d2d55, sun: 0.45, sunColor: 0x9fb4ff, wave: 0.4, rain: 0, sea: 0x16304f, near: 15, far: 90 }],
  [56, { top: 0x5aa0e0, bottom: 0xffc89b, fog: 0xf2d2b0, sun: 1.4, sunColor: 0xffe0b0, wave: 0.22, rain: 0, sea: 0x2a8fbf, near: 60, far: 300 }],
  [END, { top: 0x5aa0e0, bottom: 0xffc89b, fog: 0xf2d2b0, sun: 1.4, sunColor: 0xffe0b0, wave: 0.22, rain: 0, sea: 0x2a8fbf, near: 60, far: 300 }],
];
function envAt(T) {
  let i = 1;
  while (i < ENV.length - 1 && T > ENV[i][0]) i++;
  const [t0, a] = ENV[i - 1], [t1, b] = ENV[i];
  const k = smooth(T, t0, t1);
  const c = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), k);
  return { top: c(a.top, b.top), bottom: c(a.bottom, b.bottom), fog: c(a.fog, b.fog), sunColor: c(a.sunColor, b.sunColor), sea: c(a.sea, b.sea),
    sun: lerp(a.sun, b.sun, k), wave: lerp(a.wave, b.wave, k), rain: lerp(a.rain, b.rain, k), near: lerp(a.near, b.near, k), far: lerp(a.far, b.far, k) };
}

// ================================================================ models
function flagTexture(bg, bone) {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 80;
  const g = c.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, 128, 80);
  g.fillStyle = bone; g.strokeStyle = bone; g.lineWidth = 7; g.lineCap = "round";
  g.beginPath(); g.moveTo(42, 58); g.lineTo(86, 74); g.moveTo(86, 58); g.lineTo(42, 74); g.stroke();   // crossbones
  g.beginPath(); g.arc(64, 34, 18, 0, Math.PI * 2); g.fill(); g.fillRect(55, 44, 18, 12);   // skull
  g.fillStyle = bg; g.beginPath(); g.arc(57, 33, 5, 0, Math.PI * 2); g.arc(71, 33, 5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function pirateShip({ hull, trim, sail, flagBg, bone }) {
  const g = new THREE.Group(), sails = [];
  const shape = new THREE.Shape([[-8.5, 0], [6, 0], [9.8, 2.2], [10.2, 3.4], [-8.8, 3.8], [-9, 1.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  g.add(mesh(new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false }).translate(0, -1.6, -2.5), mat(hull)));
  g.add(box(16.8, 0.32, 5.06, trim, 0.4, 0.9, 0));
  g.add(box(17.4, 0.15, 4.7, 0x8a5f2a, 0.4, 2.05, 0));   // deck
  g.add(box(4, 1.5, 4.9, hull, -6.6, 2.85, 0));   // stern castle
  g.add(box(4.1, 0.12, 5, 0x8a5f2a, -6.6, 3.65, 0));
  for (const z of [2.42, -2.42]) g.add(box(13, 0.5, 0.12, trim, 0.9, 2.4, z));   // rails
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6), glowMat(0xffc46b, 1.4), -8.7, 2.6 + i * 0.4, -1 + i));   // stern lanterns
  const bow = mesh(new THREE.CylinderGeometry(0.1, 0.16, 5, 6), mat(0x6b4a2b), 11.4, 4.4, 0);
  bow.rotation.z = -1.2;
  g.add(bow);
  let flag = null;
  for (const [x, h] of [[-2.5, 12], [3.5, 10]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, h, 8), mat(0x6b4a2b), x, 2 + h / 2, 0));
    for (const [f, w] of [[0.88, 5.2], [0.55, 6.2]]) {
      g.add(box(0.12, 0.12, w + 0.4, 0x5a3d22, x, 2 + h * f, 0));
      const hs = h * 0.3;
      const geo = new THREE.PlaneGeometry(w, hs, 6, 4);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / (w / 2), v = p.getY(i) / (hs / 2);
        p.setZ(i, 0.7 * (1 - u * u) * (1 - v * v * 0.6));   // billow in the wind
      }
      geo.computeVertexNormals();
      geo.rotateY(Math.PI / 2);
      const s = mesh(geo, new THREE.MeshStandardMaterial({ color: sail, side: THREE.DoubleSide, flatShading: true, roughness: 0.9 }), x + 0.15, 2 + h * f - hs / 2 - 0.1, 0);
      sails.push(s);
      g.add(s);
    }
    if (!flag) {
      flag = mesh(new THREE.PlaneGeometry(1.8, 1.1), new THREE.MeshBasicMaterial({ map: flagTexture(flagBg, bone), side: THREE.DoubleSide }), x - 0.95, 2 + h + 0.6, 0);
      g.add(flag);
    }
  }
  const cannons = [];
  for (const side of [1, -1]) for (const x of [-3.2, 0.4, 4]) {
    const c = mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.3, 8).rotateX(Math.PI / 2), mat(0x2b2f36), x, 1.55, side * 2.75);
    g.add(c);
    cannons.push({ x, side });
  }
  return { group: g, sails, flag, cannons, deck: 2.13 };
}

export function pirate({ shirt, bandana, skin = 0xe0a878, captain = false, sword = false, beard = false }) {
  const p = person({ shirt, shorts: 0x3d3328, skin, hat: false });
  if (captain) {
    p.group.add(mesh(new THREE.CylinderGeometry(0.27, 0.36, 0.9, 8), mat(0x8e1f2c), 0, 0.9, 0));   // long coat
    const hat = new THREE.Group();
    hat.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 3), mat(0x1d1d1d)));
    hat.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.24, 8), mat(0x1d1d1d), 0, 0.14, 0));
    hat.add(mesh(new THREE.TorusGeometry(0.33, 0.025, 4, 3), mat(0xffd23f), 0, 0.04, 0));
    hat.position.y = 1.62;
    hat.children[2].rotation.x = Math.PI / 2;
    p.group.add(hat);
  } else {
    p.group.add(mesh(new THREE.SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(bandana), 0, 1.48, 0));
    p.group.add(box(0.12, 0.1, 0.16, bandana, 0, 1.5, -0.22));
  }
  if (beard) p.group.add(box(0.26, 0.16, 0.08, 0x3a2a1c, 0, 1.33, 0.16));
  if (sword) {
    p.armR.add(box(0.05, 0.85, 0.07, mat(0xd9e2ea, { metalness: 0.6, roughness: 0.3 }), 0, -0.85, 0.12));
    p.armR.add(box(0.22, 0.05, 0.08, 0xffd23f, 0, -0.45, 0.12));
  }
  return p;
}

export function barrel() {
  const g = new THREE.Group();
  const pts = [[0.42, 0], [0.5, 0.25], [0.54, 0.65], [0.5, 1.05], [0.42, 1.3]].map(([r, y]) => new THREE.Vector2(r, y));
  g.add(mesh(new THREE.LatheGeometry(pts, 12), mat(0x9c6b43, { side: THREE.DoubleSide })));
  for (const y of [0.2, 1.1]) g.add(mesh(new THREE.TorusGeometry(0.5, 0.035, 4, 14).rotateX(Math.PI / 2), mat(0x3d3328), 0, y, 0));
  g.add(mesh(new THREE.CircleGeometry(0.42, 12).rotateX(-Math.PI / 2), mat(0x6b4a2b), 0, 0.02, 0));
  const lid = mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.06, 12), mat(0x7a5232), 0, 1.31, 0);
  g.add(lid);
  return { group: g, lid };
}

export function island() {
  const g = new THREE.Group();
  const sand = mesh(jitter(new THREE.CylinderGeometry(13, 16, 2.4, 16, 1), 0.6), mat(0xf2d9a2), 0, -0.9, 0);
  const grass = mesh(jitter(new THREE.IcosahedronGeometry(8, 1), 0.5), mat(0x5aa843), 1, 0.2, 0);
  grass.scale.y = 0.22;
  g.add(sand, grass);
  [[2, -2, 6.5, 0.4], [-1, 3, 7.5, 0.6], [4, 3, 6, 0.3], [-3, -3, 5.5, 0.5]].forEach(([x, z, h, lean], i) => {
    const p = palm(h, lean, i * 1.7).group;
    p.position.set(x, 0.6, z);
    g.add(p);
  });
  for (let i = 0; i < 6; i++) { const r = mesh(jitter(new THREE.DodecahedronGeometry(0.6 + (i % 3) * 0.3, 0), 0.15), mat(0x8a8070)); r.position.set(Math.cos(i * 1.1) * 11, -0.2, Math.sin(i * 1.1) * 11); g.add(r); }
  // the old wreck on the beach (Level 1 repairs it)
  const wreck = new THREE.Group();
  wreck.add(box(3.2, 0.7, 1.3, 0x8a5f2a, 0, 0.3, 0), box(0.8, 0.5, 1.1, 0x6b4a2b, 1.8, 0.4, 0));
  const mast = box(0.12, 2.2, 0.12, 0x6b4a2b, -0.4, 1.0, 0);
  mast.rotation.z = 0.7;
  wreck.add(mast);
  wreck.position.set(-9, 0.2, 7);
  wreck.rotation.set(0.15, 0.6, 0.2);
  g.add(wreck);
  return g;
}


// ---- the pirate story's score, on an eighth-note grid (0.2 s); "-" is a rest
const SHANTY = "D4 F4 A4 A4 G4 F4 E4 G4 A4 A4 G4 E4 D4 F4 A4 D5 C5 A4 G4 E4 C4 D4 - -".split(" ");
const DAWN = "D5 - F#5 A5 - F#5 G5 F#5 E5 D5 - - A4 - D5 F#5 - E5 D5 - - - - -".split(" ");
const BOX = "D6 A5 F5 A5 D6 E6 F6 E6 D6 A5 C6 A5".split(" ");
const BATTLE_BASS = "D2 D2 F2 D2 G2 A2".split(" ");
function pirateScore({ voice, chord, drum, snare, hz, m }, st, s, when) {
  const i6 = s % 6, i24 = s % 24;
    if (st < 7) {   // a calm sea shanty
      const n = SHANTY[i24];
      if (n !== "-") voice(hz(m(n)), when, 0.18, { type: "sawtooth", vol: 0.05, cutoff: 1600, vib: 3 });
      if (i6 === 0) voice(hz(m(i24 < 12 ? "D2" : "A1")), when, 0.5, { type: "triangle", vol: 0.12 });
      if (i6 === 3) voice(hz(m("A2")), when, 0.3, { type: "triangle", vol: 0.07 });
    } else if (st < 14) {   // the storm gathers: a low drone and toms getting louder
      if (s % 20 === 0) chord(["D3", "A3", "F3"], when, 3.6, 0.022);
      if (i6 === 0) drum(when, 110, 55, 0.15 + (st - 7) / 7 * 0.35, 0.5);
      if (i6 === 4 && st > 10) drum(when, 140, 70, 0.2, 0.3);
    } else if (st < 31) {   // battle: drums, a driving bass, brass-like chords
      if (i6 === 0 || i6 === 4) drum(when, 120, 45, 0.5, 0.35);
      if (i6 === 3) snare(when, 0.22);
      if (i6 === 5) snare(when, 0.08);
      voice(hz(m(BATTLE_BASS[i6])), when, 0.16, { type: "sawtooth", vol: 0.07, cutoff: 700 });
      if (i24 === 0) chord(["D4", "F4", "A4"], when, 1.2, 0.03);
      if (i24 === 12) chord(["Bb3", "D4", "F4"], when, 1.2, 0.03);
    } else if (st < 38) {   // "Gazam, hide!": big, dramatic chords and a timpani roll
      const k = Math.floor((st - 31) / 1.6);
      if ((s - 155) % 8 === 0) chord([["D3", "F3", "A3", "D4"], ["Bb2", "D3", "F3", "Bb3"], ["G2", "Bb2", "D3", "G3"], ["A2", "C#3", "E3", "A3"], ["D3", "F3", "A3", "D4"]][k % 5], when, 1.7, 0.03);
      if (st > 33.6 && st < 35) drum(when, 90, 70, 0.25, 0.25);
    } else if (st < 46) {   // the ship sinks: slow, sad chords and a lonely melody
      if ((s - 190) % 10 === 0) chord([["D3", "F3", "A3"], ["Bb2", "D3", "F3"], ["F3", "A3", "C4"], ["A2", "C#3", "E3"]][Math.floor((st - 38) / 2) % 4], when, 2.2, 0.026);
      const lonely = { 192: "A4", 197: "G4", 202: "F4", 207: "E4", 212: "D4", 217: "F4", 222: "E4" }[s];
      if (lonely) voice(hz(m(lonely)), when, 0.9, { type: "triangle", vol: 0.06, attack: 0.05, vib: 2 });
    } else if (st < 53) {   // night: a soft music box
      if (s % 2 === 0) voice(hz(m(BOX[(s / 2) % BOX.length])), when, 0.6, { type: "sine", vol: 0.035 });
      if (s % 20 === 0) chord(["D3", "A3", "F4"], when, 3.6, 0.012);
    } else if (st < 62) {   // sunrise: hopeful, in a major key
      const n = DAWN[i24];
      if (n !== "-") voice(hz(m(n)), when, 0.35, { type: "triangle", vol: 0.065, vib: 2 });
      if (i24 === 0) chord(["D3", "F#3", "A3"], when, 2.3, 0.02);
      if (i24 === 12) chord(["G2", "B2", "D3"], when, 1.1, 0.02);
      if (i24 === 18) chord(["A2", "C#3", "E3"], when, 1.1, 0.02);
    } else if (st < 66 && s % 20 === 10) chord(["D3", "F#3", "A3", "D4"], when, 3.5, 0.025);
}

// ================================================================ sound (made in code, no files)
export function makeAudio(muted, score = pirateScore) {
  let ctx;
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
  const master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  const muffler = ctx.createBiquadFilter();
  muffler.type = "lowpass";
  muffler.frequency.value = 18000;
  master.connect(muffler).connect(ctx.destination);
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (type, freq, q = 0.7) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const gn = ctx.createGain(); gn.gain.value = 0;
    s.connect(f).connect(gn).connect(master); s.start();
    return gn;
  };
  const rain = loop("highpass", 1400), sea = loop("lowpass", 380), fire = loop("bandpass", 900, 0.4);
  const burst = (type, freq, vol, decay, when = 0) => {
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const gn = ctx.createGain(); gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + decay);
    s.connect(f).connect(gn).connect(master); s.start(t); s.stop(t + decay + 0.1);
  };
  const tone = (type, f0, f1, vol, decay, when = 0) => {
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + decay);
    const gn = ctx.createGain(); gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + decay);
    o.connect(gn).connect(master); o.start(t); o.stop(t + decay + 0.1);
  };
  // ---- the score: a sea shanty, storm drums, battle, a sad turn, a music-box night and a hopeful sunrise
  const musicBus = ctx.createGain();
  musicBus.gain.value = 0.5;
  const echo = ctx.createDelay(); echo.delayTime.value = 0.3;
  const echoFb = ctx.createGain(); echoFb.gain.value = 0.25;
  const echoOut = ctx.createGain(); echoOut.gain.value = 0.3;
  musicBus.connect(master); musicBus.connect(echo); echo.connect(echoFb).connect(echo); echo.connect(echoOut).connect(master);
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);   // MIDI note -> Hz
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const m = s => { const k = /^([A-G])(#|b)?(\d)$/.exec(s); return 12 * (Number(k[3]) + 1) + NOTE[k[1]] + (k[2] === "#" ? 1 : k[2] === "b" ? -1 : 0); };
  function voice(freq, when, dur, { type = "triangle", vol = 0.08, attack = 0.01, cutoff = 2400, vib = 0 } = {}) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = vib; l.connect(lg).connect(o.frequency); l.start(when); l.stop(when + dur + 0.3); }
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = cutoff;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(vol, when + attack); g.gain.setTargetAtTime(0.0001, when + dur, dur * 0.3 + 0.05);
    o.connect(f).connect(g).connect(musicBus); o.start(when); o.stop(when + dur * 2 + 0.5);
  }
  const chord = (notes, when, dur, vol = 0.03) => notes.forEach(n => { voice(hz(m(n)), when, dur, { type: "sawtooth", vol, attack: dur * 0.3, cutoff: 900 }); voice(hz(m(n)) * 1.004, when, dur, { type: "sawtooth", vol: vol * 0.7, attack: dur * 0.3, cutoff: 900 }); });
  const drum = (when, f0, f1, vol, decay) => {
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + decay);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.001, when + decay);
    o.connect(g).connect(musicBus); o.start(when); o.stop(when + decay + 0.05);
  };
  const snare = (when, vol = 0.25) => {
    const s = ctx.createBufferSource(); s.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.16);
    s.connect(f).connect(g).connect(musicBus); s.start(when, Math.random()); s.stop(when + 0.2);
  };
  let lastStep = -1;
  const api = { voice, chord, drum, snare, hz, m };
  function music(T) {
    const step = Math.floor(T / 0.2);
    for (let s = Math.max(lastStep + 1, step); s <= step + 1; s++) {
      const when = ctx.currentTime + Math.max(0, s * 0.2 - T);
      score(api, s * 0.2, s, when);
    }
    lastStep = Math.max(lastStep, step + 1);
  }

  return {
    music,
    prims: { burst, tone, voice, chord, drum, snare, hz, m },
    muffle(on) { muffler.frequency.setTargetAtTime(on ? 650 : 18000, ctx.currentTime, 0.15); },
    duck(on) { musicBus.gain.setTargetAtTime(on ? 0.22 : 0.5, ctx.currentTime, 0.25); },
    mute(on) { master.gain.setTargetAtTime(on ? 0 : 0.9, ctx.currentTime, 0.05); },
    resume() { if (ctx.state === "suspended") ctx.resume(); },
    levels(r, s, f) { const t = ctx.currentTime; rain.gain.setTargetAtTime(r * 0.18, t, 0.3); sea.gain.setTargetAtTime(s * 0.5, t, 0.3); fire.gain.setTargetAtTime(f * 0.12, t, 0.3); },
    thunder(delay = 0.5) { burst("lowpass", 260, 1.4, 3.2, delay); burst("lowpass", 90, 1.0, 4, delay + 0.15); },
    cannon() { tone("sine", 110, 32, 1.1, 0.7); burst("lowpass", 900, 0.9, 0.5); },
    hit() { burst("bandpass", 600, 0.8, 0.35); tone("square", 180, 60, 0.15, 0.2); },
    splash() { burst("bandpass", 1300, 0.6, 0.6); },
    clang() { tone("triangle", 1500 + Math.random() * 300, 1400, 0.25, 0.25); tone("triangle", 2400 + Math.random() * 300, 2300, 0.18, 0.2); },
    pop() { tone("sine", 300, 600, 0.3, 0.12); },
    sting() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone("triangle", f, f, 0.12, 2.2, i * 0.12)); },
    close() { try { ctx.close(); } catch (e) { /* already closed */ } },
  };
}

// ================================================================ the narrator (the browser's built-in voices)
export function makeNarrator() {
  const synth = window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") return null;
  let voice = null;
  const pick = () => {
    const en = synth.getVoices().filter(v => /^en/i.test(v.lang));
    voice = en.find(v => /natural/i.test(v.name) && /(guy|christopher|eric|andrew|brian|davis|ryan|thomas|william)/i.test(v.name))
      || en.find(v => /natural/i.test(v.name)) || en.find(v => /en-(GB|IN)/i.test(v.lang)) || en[0] || null;
  };
  pick();
  synth.addEventListener && synth.addEventListener("voiceschanged", pick);
  return {
    say(text, { onstart, onend, queue = false } = {}) {
      if (!queue) synth.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/[“”]/g, ""));
      if (voice) u.voice = voice;
      u.rate = 0.95;
      u.pitch = /hide!/i.test(text) ? 0.85 : 1;
      u.onstart = onstart; u.onend = onend; u.onerror = onend;
      synth.speak(u);
    },
    stop() { synth.cancel(); },
  };
}

// ================================================================ the cutscene
function play({ startAt = 0, autostart = false, firstTime = false } = {}, done = () => {}) {
  const root = document.createElement("div");
  root.className = "cut";
  root.innerHTML = `
    <div class="cut-bar top"></div><div class="cut-bar bottom"></div>
    <p class="cut-caption"></p>
    <div class="cut-flash"></div>
    <div class="cut-title"><h1>FOCUS: Castaway</h1><p>Gazam's adventure begins</p></div>
    <button class="cut-sound" title="Sound on/off"></button>
    ${firstTime ? "" : `<button class="cut-skip">Skip ›</button>`}
    <div class="cut-start">
      <p class="cut-kicker">${firstTime ? "Your adventure starts here" : "The story so far"}</p>
      <h1>How Gazam reached the island</h1>
      <p class="cut-hint">🔊 Turn your sound on</p>
      <button class="big" id="cut-go">▶ ${firstTime ? "Begin your adventure" : "Watch the story"}</button>
      ${firstTime ? "" : `<button class="chip cancel" id="cut-skip-start">Skip the story</button>`}
    </div>`;
  document.body.append(root);
  CW.cutscene = true;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  root.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x2e3448, 30, 200);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1200);

  // sky
  const skyU = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.5, h)), 1.0); }",
  }));
  scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
  scene.add(sunDisc);

  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x3a2a22, 0.8);
  const sun = new THREE.DirectionalLight(0xffb27a, 1.1);
  const amb = new THREE.AmbientLight(0xffffff, 0.25);
  scene.add(hemi, sun, sun.target, amb);
  const fireLight = new THREE.PointLight(0xff7b29, 0, 40, 1.5);
  scene.add(fireLight);

  // sea
  const seaGeo = new THREE.PlaneGeometry(600, 600, 110, 110).rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x2a6f9e, flatShading: true, roughness: 0.35, metalness: 0.1 });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  scene.add(sea);
  let amp = 0.45;
  const waveY = (x, z, t) => amp * (Math.sin(x * 0.08 + t * 1.1) * 0.6 + Math.sin(z * 0.11 + t * 0.8) * 0.5 + Math.sin((x + z) * 0.05 + t * 1.6) * 0.3);

  // rain
  const RAIN = 1800, rainPos = new Float32Array(RAIN * 6);
  for (let i = 0; i < RAIN; i++) { const x = (Math.random() - 0.5) * 120, y = Math.random() * 60, z = (Math.random() - 0.5) * 120; rainPos.set([x, y, z, x - 0.25, y - 1.6, z], i * 6); }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xbfd0e6, transparent: true, opacity: 0 }));
  scene.add(rain);

  // ships, crews, barrel, island
  const ours = pirateShip({ hull: 0x6b4226, trim: 0x2a4d7a, sail: 0xf2e6c8, flagBg: "#173b63", bone: "#ffd23f" });
  const enemy = pirateShip({ hull: 0x2b2420, trim: 0x8e1f2c, sail: 0x2b2b30, flagBg: "#111111", bone: "#f2f2f2" });
  scene.add(ours.group, enemy.group);
  const D = ours.deck;
  const captain = pirate({ shirt: 0xf2f2f2, captain: true, beard: true, sword: true });
  const gazam = pirate({ shirt: 0x2bb673, bandana: 0xffd23f });
  const crewSpots = [[5, -1], [3, -1.6], [0, -0.8], [-1.5, 1.6], [3.5, 1.4], [6.8, 0.6]];
  const crew = crewSpots.map(([x, z], i) => {
    const p = pirate({ shirt: [0x3a86ff, 0xf2f2f2, 0xd1495b, 0x8ecae6, 0xf4a261, 0x6b705c][i], bandana: [0xd1495b, 0x3a86ff, 0xf2f2f2, 0xffd23f, 0x2bb673, 0x9b5de5][i], beard: i % 2 === 0, sword: true });
    p.group.position.set(x, D, z);
    p.home = V(x, D, z);
    p.group.rotation.y = Math.PI / 2;
    ours.group.add(p.group);
    return p;
  });
  captain.group.position.set(-4.6, D, 0.5);
  captain.group.rotation.y = Math.PI / 2;
  gazam.group.position.set(1.2, D, 1.3);
  gazam.group.rotation.y = Math.PI / 2;
  ours.group.add(captain.group, gazam.group);
  const brl = barrel();
  brl.group.position.set(-1, D, -1.7);
  ours.group.add(brl.group);
  const foes = Array.from({ length: 6 }, (_, i) => {
    const p = pirate({ shirt: [0x22252b, 0x3d2b4f, 0x22252b, 0x4a1f24, 0x22252b, 0x3d2b4f][i], bandana: 0xc0392b, beard: i % 2 === 1, sword: true });
    p.group.position.set(-4 + i * 2, D, 1.4 - (i % 2) * 2.4);
    p.group.rotation.y = 0;
    enemy.group.add(p.group);
    return p;
  });
  const isle = island();
  isle.position.set(52, 0, -6);
  isle.visible = false;
  scene.add(isle);

  // particles: smoke, sparks, splashes
  const parts = [];
  function puff(pos, { color = 0x555a62, size = 0.6, life = 2, vel = V(0, 1.5, 0), grow = 1.5, glow = false, opacity = 0.6 } = {}) {
    const m = new THREE.Mesh(glow ? new THREE.TetrahedronGeometry(size) : new THREE.SphereGeometry(size, 6, 4),
      glow ? new THREE.MeshBasicMaterial({ color, transparent: true }) : new THREE.MeshStandardMaterial({ color, transparent: true, opacity, depthWrite: false, flatShading: true }));
    m.position.copy(pos);
    scene.add(m);
    parts.push({ m, v: vel.clone(), life, max: life, grow, opacity, glow });
  }
  const sparks = (pos, n = 18, color = 0xffc46b) => { for (let i = 0; i < n; i++) puff(pos, { color, size: 0.12, life: 0.7, glow: true, vel: V((Math.random() - 0.5) * 8, Math.random() * 6, (Math.random() - 0.5) * 8), grow: 0 }); };
  const splash = pos => { for (let i = 0; i < 16; i++) puff(V(pos.x, 0.2, pos.z), { color: 0xeaf6ff, size: 0.35, life: 1.1, vel: V((Math.random() - 0.5) * 3, 5 + Math.random() * 4, (Math.random() - 0.5) * 3), grow: -0.2, opacity: 0.85 }); };

  // fires on our ship (local positions), switched on as the battle goes on
  const FIRE_SPOTS = [[-6, 3.8, 1.2], [2.5, 2.2, -1.6], [5, 2.2, 1.2], [-2.4, 7, 0], [0, 2.2, 0.8], [3.6, 6, 0], [-5.5, 2.2, -1.4], [7, 2.2, -0.6]];
  const fires = FIRE_SPOTS.map(([x, y, z]) => {
    const f = new THREE.Group();
    f.add(mesh(new THREE.ConeGeometry(0.55, 1.6, 6), glowMat(0xff7b29, 2.2), 0, 0.8, 0), mesh(new THREE.ConeGeometry(0.32, 1.1, 6), glowMat(0xffd23f, 2.5), 0, 0.6, 0));
    f.position.set(x, y, z);
    f.visible = false;
    ours.group.add(f);
    return f;
  });
  const fireOn = n => fires.slice(0, n).forEach(f => { f.visible = true; });

  // cannonballs
  const balls = [];
  function shoot(from, fromSide, to, hits) {
    const ship = from === "ours" ? ours : enemy;
    const c = ship.cannons.filter(k => k.side === fromSide)[Math.floor(Math.random() * 3)];
    const start = ship.group.localToWorld(V(c.x, 1.55, fromSide * 3.4));
    for (let i = 0; i < 5; i++) puff(start, { color: 0xb8b8b8, size: 0.6, life: 1.6, vel: V((Math.random() - 0.5), 0.8, fromSide * (1 + Math.random())), grow: 2 });
    puff(start, { color: 0xffd27a, size: 0.5, life: 0.25, glow: true, vel: V(0, 0, 0), grow: 0 });
    const m = mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(0x1d1d1d));
    m.position.copy(start);
    scene.add(m);
    balls.push({ m, start, to, t: 0, dur: 0.9, hits });
    if (audio) audio.cannon();
  }

  // ---- timed events
  let audio = null;
  const lightning = [8.6, 12.2, 17.2, 24.4, 29.5, 33.5, 40.2, 43.8];
  const events = [];
  const at = (t, fn, replay = true) => events.push({ t, fn, replay, done: false });
  lightning.forEach(t => at(t, () => { flash = 1; if (audio) audio.thunder(0.35 + Math.random() * 0.4); }, false));
  const hitOurs = () => ours.group.localToWorld(V(-4 + Math.random() * 9, 1.2 + Math.random(), -2.6));
  const hitTheirs = () => enemy.group.localToWorld(V(-4 + Math.random() * 9, 1.2 + Math.random(), 2.6));
  let fireCount = 0;
  [[15.0, "ours", false], [15.8, "enemy", false], [16.6, "enemy", true], [17.4, "ours", true], [18.3, "enemy", true], [19.1, "ours", false],
    [20.0, "enemy", true], [20.7, "ours", true], [21.5, "enemy", true], [22.3, "ours", false]].forEach(([t, who, hit]) => at(t, () => {
    if (who === "ours") shoot("ours", -1, hit ? hitTheirs() : enemy.group.localToWorld(V(-2 + Math.random() * 6, 0, 7)), hit ? "theirs" : null);
    else shoot("enemy", 1, hit ? hitOurs() : ours.group.localToWorld(V(-2 + Math.random() * 6, 0, -7)), hit ? "ours" : null);
  }, false));
  at(31, () => { fireCount = Math.max(fireCount, 4); fireOn(fireCount); });
  at(36, () => { fireCount = 6; fireOn(6); });
  at(39, () => { fireCount = 8; fireOn(8); });
  // enemy pirates leap aboard
  at(23.4, () => foes.forEach((f, i) => {
    scene.attach(f.group);
    f.jump = { from: f.group.position.clone(), t: -i * 0.12 };
  }));
  at(38.3, () => { foes.forEach(f => { f.group.visible = false; }); crew.forEach(c => { c.group.visible = false; }); captain.group.visible = false; });
  at(41, () => { scene.attach(brl.group); brl.fall = { from: brl.group.position.clone(), t: 0 }; });
  at(46.5, () => { ours.group.visible = false; enemy.group.visible = false; fires.forEach(f => { f.visible = false; }); });
  at(51.5, () => { isle.visible = true; });
  at(58.6, () => { brl.popT = 0; if (audio) audio.pop(); });
  at(62, () => { root.querySelector(".cut-title").classList.add("on"); if (audio) audio.sting(); narrate("FOCUS Castaway. Gazam's adventure begins."); }, false);
  at(16.6, () => { fireCount = Math.max(fireCount, 3); fireOn(fireCount); });   // the hits so far, when starting part-way

  // ---- one clock for everything
  let frames = 0, T = startAt, flash = 0, running = false, ended = false, shake = 0, clangNext = 0;
  const caption = root.querySelector(".cut-caption");
  const flashEl = root.querySelector(".cut-flash");
  let shownCaption = "";

  function resize() {
    const w = root.clientWidth, h = root.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  function finish() {
    if (ended) return;
    ended = true;
    running = false;
    root.classList.add("out");
    if (audio) audio.levels(0, 0, 0);
    setTimeout(() => {
      if (audio) audio.close();
      if (narrator) narrator.stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKey);
      renderer.dispose();
      root.remove();
      CW.cutscene = false;
      try { localStorage.setItem("castaway-intro-seen", "1"); } catch (e) { /* private mode */ }
      done();
    }, 700);
  }
  const onKey = e => { if (e.key === "Escape" && !firstTime) finish(); };   // the first time, the story can't be skipped
  window.addEventListener("keydown", onKey);
  if (!firstTime) {
    root.querySelector(".cut-skip").addEventListener("click", finish);
    root.querySelector("#cut-skip-start").addEventListener("click", finish);
  }
  // sound on/off (starts as the game's own setting)
  let muted = !!(CW.audio && CW.audio.muted);
  const soundBtn = root.querySelector(".cut-sound");
  const showSound = () => { soundBtn.textContent = muted ? "🔇" : "🔊"; };
  showSound();
  soundBtn.addEventListener("click", () => {
    muted = !muted;
    showSound();
    if (audio) audio.mute(muted);
    if (muted && narrator) narrator.stop();
  });
  const narrator = makeNarrator();
  const narrate = text => {
    if (!narrator || muted || !running) return;
    narrator.say(text, { onstart: () => audio && audio.duck(true), onend: () => audio && audio.duck(false) });
  };
  let last = performance.now(), wavesT = 0;
  const begin = () => {
    root.querySelector(".cut-start").remove();
    audio = makeAudio(muted);
    if (audio) audio.resume();
    running = true;
    last = performance.now();
  };
  root.querySelector("#cut-go").addEventListener("click", begin);
  if (autostart) begin();
  // Starting part-way (tests): replay what changed the scene, finish the moves that were under way
  events.sort((a, b) => a.t - b.t).forEach(e => { if (e.t < startAt) { e.done = true; if (e.replay) e.fn(); } });
  foes.forEach(f => { if (f.jump && startAt > 25.5) f.jump.t = 1; });
  if (brl.fall && startAt > 42.5) { brl.fall.t = 1; brl.splashed = true; }
  if (brl.popT !== undefined && startAt > 59.5) brl.popT = 1;
  if (startAt < 16.6) events.find(e => e.t === 16.6 && e.replay).done = true;   // a normal start: fires come from the real hits

  const tmp = new THREE.Vector3(), look = new THREE.Vector3();
  function frame(now) {
    if (ended) return;
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));   // never backwards, never a big jump
    last = now;
    if (running) T += dt;
    wavesT += dt;
    if (T >= END && running) finish();

    // weather and light
    const e = envAt(T);
    amp = e.wave;
    skyU.top.value.copy(e.top);
    skyU.bottom.value.copy(e.bottom);
    scene.fog.color.copy(e.fog);
    scene.fog.near = e.near;
    scene.fog.far = e.far;
    seaMat.color.copy(e.sea);
    sun.color.copy(e.sunColor);
    sun.intensity = e.sun;
    hemi.intensity = 0.35 + e.sun * 0.4;
    amb.intensity = 0.25 + flash * 1.1;
    flash = Math.max(0, flash - dt * 2.2);
    flashEl.style.opacity = String(Math.min(0.5, flash * 0.5));
    const dawn = smooth(T, 52, 58), dusk = 1 - smooth(T, 6, 11);
    sunDisc.visible = dawn > 0.05 || dusk > 0.05;
    sunDisc.position.set(camera.position.x - 380, dawn > 0.05 ? lerp(-30, 60, dawn) : 30, camera.position.z - 200 + (dawn > 0.05 ? 400 : 0));
    sunDisc.material.color.setHex(dawn > 0.05 ? 0xffe6b0 : 0xffb27a);
    sky.position.copy(camera.position);
    rain.material.opacity = e.rain * 0.5;
    rain.visible = e.rain > 0.02;
    if (audio) audio.levels(e.rain, 0.4 + e.wave * 0.4, fireCount ? Math.min(1, fireCount / 4) * (T < 46 ? 1 : 0) : 0);

    // the sea moves
    const sp = seaGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) sp.setY(i, waveY(sp.getX(i), sp.getZ(i), wavesT));
    sp.needsUpdate = true;
    seaGeo.computeVertexNormals();
    if (rain.visible) {
      const rp = rainGeo.attributes.position;
      for (let i = 0; i < RAIN; i++) {
        let y = rp.getY(i * 2) - dt * 38;
        if (y < 0) y += 60;
        rp.setY(i * 2, y); rp.setY(i * 2 + 1, y - 1.6);
      }
      rp.needsUpdate = true;
      rain.position.set(camera.position.x, 0, camera.position.z);
    }

    // ships ride the waves; the enemy closes in, then sails away
    const ride = (ship, x, z, extraRoll = 0, sink = 0) => {
      ship.group.position.set(x, waveY(x, z, wavesT) * 0.6 - sink, z);
      ship.group.rotation.set((waveY(x, z + 2, wavesT) - waveY(x, z - 2, wavesT)) * 0.12 + extraRoll, 0, (waveY(x + 4, z, wavesT) - waveY(x - 4, z, wavesT)) * 0.05 + sink * 0.03);
    };
    const sinkK = smooth(T, 41, 46.5), tilt = smooth(T, 38.5, 42) * -0.32;
    ride(ours, 0, 0, tilt, sinkK * 9);
    const approach = smooth(T, 7, 14), board = smooth(T, 21, 24), leave = smooth(T, 38.5, 46);
    const ex = lerp(lerp(-36, -2, approach), 1, board) + leave * 50, ez = lerp(lerp(-75, -24, approach), -9.6, board) - leave * 40;
    ride(enemy, ex, ez);
    enemy.group.visible = T < 46.5;
    for (const s of [...ours.sails, ...enemy.sails]) s.rotation.x = Math.sin(wavesT * 2 + s.position.x) * 0.03;
    ours.flag.rotation.y = Math.sin(wavesT * 5) * 0.3;
    enemy.flag.rotation.y = Math.sin(wavesT * 5 + 1) * 0.3;
    const burnt = smooth(T, 31, 44);
    ours.sails.forEach(s => s.material.color.setHex(0xf2e6c8).lerp(new THREE.Color(0x3a2a22), burnt));

    // fires flicker, smoke rises, the fire lights the scene
    let fireAt = null;
    fires.forEach((f, i) => {
      if (!f.visible) return;
      f.scale.set(1 + Math.sin(wavesT * 13 + i) * 0.12, 1 + Math.sin(wavesT * 9 + i * 2) * 0.25, 1 + Math.cos(wavesT * 11 + i) * 0.12);
      if (Math.random() < dt * 5) puff(f.getWorldPosition(tmp).clone().add(V(0, 1.5, 0)), { color: 0x2b2b2b, size: 0.7, life: 2.6, vel: V(1.2, 2.4, 0.4), grow: 2.2, opacity: 0.55 });
      fireAt = fireAt || f.getWorldPosition(new THREE.Vector3());
    });
    fireLight.intensity = fireAt && T < 46.5 ? (2.5 + Math.sin(wavesT * 17) * 0.6) * Math.min(1, fireCount / 3) : 0;
    if (fireAt) fireLight.position.copy(fireAt).add(V(0, 3, 0));

    // cannonballs fly in an arc
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.t += dt / b.dur;
      const k = Math.min(1, b.t);
      b.m.position.lerpVectors(b.start, b.to, k);
      b.m.position.y += Math.sin(k * Math.PI) * 4;
      if (k >= 1) {
        b.m.removeFromParent();
        balls.splice(i, 1);
        if (b.hits) {
          sparks(b.to, 22);
          for (let j = 0; j < 4; j++) puff(b.to, { color: 0x6b4a2b, size: 0.18, life: 1, vel: V((Math.random() - 0.5) * 6, 4 + Math.random() * 3, (Math.random() - 0.5) * 6), grow: 0, opacity: 1 });
          if (b.hits === "ours") { shake = 0.6; fireCount = Math.min(fireCount + 1, 3); fireOn(fireCount); }
          if (audio) audio.hit();
        } else { splash(b.to); if (audio) audio.splash(); }
      }
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      if (p.glow) p.v.y -= dt * 9;
      p.m.position.addScaledVector(p.v, dt);
      if (!p.glow && p.grow > 0) p.v.multiplyScalar(1 - dt * 0.6);
      if (p.grow) p.m.scale.multiplyScalar(1 + dt * p.grow * 0.5);
      if (!p.glow) p.v.y -= p.grow < 0 ? dt * 9 : 0;
      p.m.material.opacity = (p.glow ? 1 : p.opacity) * Math.max(0, p.life / p.max);
      if (p.life <= 0) { p.m.removeFromParent(); parts.splice(i, 1); }
    }

    // people: idle, leaping aboard, sword fights, the captain's order, Gazam into the barrel
    const fighting = T > 25.5 && T < 31;
    crew.forEach((c, i) => {
      const g = c.group;
      if (T < 23) { g.rotation.y = Math.PI / 2 + Math.sin(wavesT * 0.7 + i) * 0.4; c.armR.rotation.x = Math.sin(wavesT * 1.5 + i) * 0.2; }
      else if (T < 31) { g.rotation.y = Math.PI; c.armR.rotation.x = fighting ? -1.4 + Math.sin(wavesT * 8 + i * 1.3) * 1.1 : -0.6; }
      else { g.position.y = D - 0.35 * smooth(T, 31, 32); g.rotation.x = -0.35 * smooth(T, 31, 32); c.armR.rotation.x = 0.3; }   // they've lost
    });
    foes.forEach((f, i) => {
      if (f.jump) {
        f.jump.t += dt / 1.3;
        const k = clamp(f.jump.t, 0, 1);
        const target = ours.group.localToWorld(V(crewSpots[i][0], D, crewSpots[i][1] - 1.15));
        f.group.position.lerpVectors(f.jump.from, target, k);
        f.group.position.y += Math.sin(k * Math.PI) * 4;
        if (k >= 1) { ours.group.attach(f.group); f.jump = null; f.group.position.set(crewSpots[i][0], D, crewSpots[i][1] - 1.15); }
      } else if (f.group.parent === ours.group) {
        f.group.rotation.y = 0;
        f.armR.rotation.x = T < 31 ? -1.4 + Math.sin(wavesT * 8 + i * 1.3 + 2) * 1.1 : -2.6;   // swords up: they've won
      } else { f.group.rotation.y = 0; f.armR.rotation.x = -0.5 + Math.sin(wavesT * 3 + i) * 0.3; }
    });
    if (fighting && wavesT > clangNext) {
      clangNext = wavesT + 0.35 + Math.random() * 0.3;
      const i = Math.floor(Math.random() * 6);
      sparks(ours.group.localToWorld(V(crewSpots[i][0], D + 1.5, crewSpots[i][1] - 0.6)), 8, 0xfff3c4);
      if (audio) audio.clang();
    }
    // the captain fights, then turns to Gazam and points at the barrel
    if (T < 31) { captain.group.rotation.y = T > 23 ? Math.PI : Math.PI / 2; captain.armR.rotation.x = T > 25.5 ? -1.4 + Math.sin(wavesT * 7) * 1.1 : 0; }
    else { captain.group.rotation.y = 0.25; captain.armL.rotation.x = -1.4 * smooth(T, 31.2, 31.8); captain.armL.rotation.z = -0.5; captain.armR.rotation.x = -0.4; }
    // Gazam: helps, runs to the captain, then to the barrel and climbs in
    const g = gazam.group;
    if (T < 29.5) { g.rotation.y = Math.PI / 2 + Math.sin(wavesT * 0.9) * 0.3; gazam.armR.rotation.x = Math.sin(wavesT * 1.3) * 0.3; }
    else if (T < 35) { g.position.lerpVectors(V(1.2, D, 1.3), V(-3.3, D, 1.0), smooth(T, 29.5, 30.8)); g.rotation.y = T < 30.8 ? -Math.PI / 2 : Math.PI + 0.3; }
    else if (g.parent !== brl.group && T < 59.2) {   // once inside the barrel, Gazam rides in it until the beach
      const k = smooth(T, 35, 36.4);
      g.position.lerpVectors(V(-3.3, D, 1.0), V(-1, D, -1.7), k);
      g.rotation.y = -0.8;
      const climb = smooth(T, 36.4, 37.0), down = smooth(T, 37.0, 37.6);
      g.position.y = D + climb * 1.0 - down * 2.2;
      if (T > 37.6 && g.parent !== brl.group) { brl.group.add(g); g.position.set(0, 0.05, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(0.72); }
    }
    // the lid closes over Gazam, and pops open on the beach
    if (T > 36.2 && T < 37.7) { brl.lid.position.set(0.7 * (1 - smooth(T, 37.2, 37.7)), 1.31, 0); }
    if (brl.popT !== undefined) {
      brl.popT += dt;
      const k = Math.min(1, brl.popT / 0.9);
      brl.lid.position.set(k * 1.6, 1.31 + Math.sin(k * Math.PI) * 1.6 - k * 1.2, 0);
      brl.lid.rotation.z = k * 2.2;
    }
    // the barrel: on deck, tumbling overboard, drifting all night, washing ashore
    if (brl.fall) {
      brl.fall.t += dt / 1.4;
      const k = Math.min(1, brl.fall.t);
      const to = V(-1, 0, -8);
      brl.group.position.lerpVectors(brl.fall.from, to, k);
      brl.group.position.y += Math.sin(k * Math.PI) * 2;
      brl.group.rotation.x = k * 3;
      if (k >= 1 && !brl.splashed) { brl.splashed = true; splash(to); if (audio) audio.splash(); }
      if (k >= 1) {
        const drift = smooth(T, 46, 58);
        const x = lerp(-1, 38, drift), z = lerp(-8, -5, drift);
        const ashore = smooth(T, 57, 58.4);
        brl.group.position.set(x, lerp(waveY(x, z, wavesT) * 0.8 + 0.1, 0.35, ashore), z);
        brl.group.rotation.set(lerp(Math.PI / 2 + Math.sin(wavesT * 1.3) * 0.25, 0, smooth(T, 58, 58.5)), wavesT * 0.1 * (1 - ashore), lerp(Math.sin(wavesT) * 0.2, 0, ashore));
      }
    }
    // Gazam climbs out on the beach and looks around
    if (T > 59.2 && g.parent !== scene) { scene.attach(g); }
    if (T > 59.2) {
      const base = brl.group.position;
      const up = smooth(T, 59.2, 59.9), hop = smooth(T, 59.9, 60.5);
      g.scale.setScalar(lerp(0.72, 1, up));
      const inBarrel = base.y + 0.05 + up * 1.15;
      g.position.set(base.x + hop * 1.3, lerp(inBarrel, 0.3, hop) + Math.sin(hop * Math.PI) * 0.5, base.z + hop * 0.8);
      g.rotation.set(0, -Math.PI / 2 + Math.sin((T - 60.5) * 1.6) * 0.8 * smooth(T, 60.5, 61), 0);
      gazam.armR.rotation.x = T > 61.2 ? -2.6 + Math.sin(wavesT * 6) * 0.3 : 0;
    }

    // ---- the camera, shot by shot
    const shipAt = (x, y, z) => ours.group.localToWorld(V(x, y, z));
    let pos, tgt;
    if (T < 7) { const a = lerp(-1.0, 0.25, T / 7); pos = V(Math.cos(a) * 28, lerp(10, 7, T / 7), Math.sin(a) * 28 + 4); tgt = V(0, 4.5, 0); }
    else if (T < 14) { const k = (T - 7) / 7; pos = V(lerp(-12, -10, k), 6.5, lerp(8, 6, k)); tgt = V(lerp(0, ex, 0.6), 4, lerp(-20, ez, 0.7)); }
    else if (T < 23) { const k = (T - 14) / 9; pos = V(lerp(26, 16, k), 3.2, -11); tgt = V(-2, 4, -11); }
    else if (T < 31) { const k = (T - 23) / 8; pos = shipAt(lerp(9, -2, k), 5.4, 7.2); tgt = shipAt(lerp(5, -3, k), 3, -0.8); }
    else if (T < 35) { pos = shipAt(-3.0, 4.4, 4.6); tgt = shipAt(-3.9, 3.7, 0.7); }
    else if (T < 38.2) { pos = shipAt(-0.6, 5.2, 4.8); tgt = shipAt(-1.2, 3.0, -1.4); }
    else if (T < 46.5) { const k = (T - 38.2) / 8.3; pos = V(lerp(26, 22, k), lerp(10, 7, k), lerp(22, 16, k)); tgt = V(0, lerp(3, 0, k), -3); }
    else if (T < 53) { const b = brl.group.position, a = (T - 46.5) * 0.35; pos = V(b.x + Math.cos(a) * 7, 2.6, b.z + Math.sin(a) * 7); tgt = b.clone(); }
    else if (T < 58.5) { const b = brl.group.position; pos = V(b.x + 11, 3.4, b.z + 9); tgt = V(b.x + 4, 1, b.z); }
    else if (T < 62) { const b = brl.group.position; pos = V(b.x - 3.5, 2.4, b.z + 5.5); tgt = V(b.x + 4, 1.6, b.z); }
    else { const k = smooth(T, 62, 66.5); pos = V(lerp(34, 20, k), lerp(4, 30, k), lerp(4, 30, k)); tgt = V(48, 2, -6); }
    if (shake > 0) { shake = Math.max(0, shake - dt * 1.5); pos.add(V((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0)); }
    if (pos.y < waveY(pos.x, pos.z, wavesT) + 1.2) pos.y = waveY(pos.x, pos.z, wavesT) + 1.2;
    const snapCam = frames++ < 2;   // first frames: put the camera straight in place
    camera.position.lerp(pos, snapCam ? 1 : Math.min(1, dt * 4));
    look.lerp(tgt, snapCam ? 1 : Math.min(1, dt * 4));
    camera.lookAt(look);
    sun.position.copy(camera.position).add(V(-60, 50, -40));
    sun.target.position.copy(look);

    // ---- captions
    const cap = CAPTIONS.find(([a, b]) => T >= a && T <= b);
    const text = cap ? cap[2] : "";
    if (text !== shownCaption) {
      shownCaption = text;
      caption.classList.remove("on");
      if (text) { caption.textContent = text; void caption.offsetWidth; caption.classList.add("on"); narrate(text); }
    }
    if (audio && running) audio.music(T);

    for (const ev of events) if (!ev.done && T >= ev.t) { ev.done = true; ev.fn(); }
    root.dataset.t = T.toFixed(2);   // for tests
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
}

if (!CW.DEEP) {
  /** Plays the story, then calls done(). */
  CW.playIntro = (done, opts) => play(opts || {}, done);
  // For testing: ?introtest=SECONDS starts the story straight away at that moment (no start card)
  const test = new URLSearchParams(location.search).get("introtest");
  if (test !== null) CW.playIntro(() => {}, { startAt: Number(test) || 0, autostart: true });
}
