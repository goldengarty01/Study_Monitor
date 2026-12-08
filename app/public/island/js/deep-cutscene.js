/* THE DEEP's story (premium), played before The Deep starts the first time, in the game's own low-poly 3D.
   While fixing the broken boat, Gazam searches the island and finds a stone marked with a cross. He breaks it and
   finds a chest with a letter (and a little ink map): beneath the sea lies a kingdom of mermaids and unknown creatures,
   and a castle that sank a thousand years ago with its treasure; the way down begins beneath this island. Gazam dives
   in himself: through a coral reef, past a mermaid, until he sees the castle glowing far below, much too deep to swim.
   On a rocky ledge he finds an old, broken submarine. If he could fix it, he could reach the castle.
   Shares its sound engine, narrator and models with the island's story (js/cutscene.js). */
import * as THREE from "three";
import { mat, mesh, jitter, campfire, shelter, bananaPlant, roundTree, glowTexture } from "./models.js";
import { makeAudio, makeNarrator, pirate, island } from "./cutscene.js";
import { buildSub, makeCreature, coralPiece, kelpStrand, rock } from "./deep-models.js";

const CW = window.CW;
const lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, c, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), typeof c === "number" ? mat(c) : c, x, y, z);
const glowMat = (color, i = 2) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, flatShading: true });
const END = 78;

const CAPTIONS = [
  [0.8, 7.6, "One day, while fixing the broken boat, Gazam searched the island for anything useful."],
  [8.3, 14.4, "Then, out of nowhere, he found a stone marked with a cross."],
  [15.0, 21.6, "He broke the stone open… and underneath was an old chest."],
  [22.3, 26.6, "Inside, wrapped in old cloth, was a letter."],
  [48.4, 51.0, "Gazam couldn't wait. He took a deep breath… and dived in."],
  [52.0, 57.4, "Beneath the waves lay a world of colour he had never seen."],
  [58.0, 62.6, "Far below, something glowed. The castle! But it was much too deep to swim."],
  [63.4, 69.4, "Then, on a rocky ledge, he found something unexpected… an old, broken submarine."],
  [70.2, 73.6, "If he could fix it, he could reach the castle."],
];
const LETTER = [
  [27.4, "To whoever finds this,"],
  [29.4, "beneath the sea around this island lies a hidden kingdom of mermaids, and creatures no one has ever seen."],
  [37.0, "A thousand years ago, a great castle sank into the deep. Its treasure is still waiting there."],
  [43.6, "The way down begins beneath this very island. Be brave, and go deeper."],
];
const SIGNED = "A friend from long ago";
// a little ink map on the letter: the island with its cross, a dotted path down to the castle, a mermaid
const MAP = `<svg class="map" viewBox="0 0 220 150" aria-hidden="true">
  <path d="M10 46 Q60 38 110 46 T210 46" class="ink thin"/>
  <path d="M60 46 Q80 22 100 24 Q122 22 140 46" class="ink"/><path d="M96 30 l8 8 M104 30 l-8 8" class="ink red"/>
  <path d="M100 48 C 96 70 120 82 112 100 C 106 112 128 118 140 122" class="ink dash"/>
  <path d="M128 136 v-16 h6 v-6 h6 v6 h8 v-10 h6 v10 h8 v-6 h6 v6 h6 v16 Z" class="ink"/>
  <path d="M40 108 q8 -10 16 -4 q6 6 16 0 q-6 10 -18 12 q-8 2 -14 -8 Z M42 104 q-4 -10 4 -12" class="ink thin"/>
</svg>`;

// ---- the score
function deepScore({ voice, chord, drum, hz, m }, st, s, when) {
  const i8 = s % 8, i16 = s % 16;
  const ISLE = "D5 A4 F#5 A4 E5 A4 D5 B4 C#5 A4 E5 A4 F#5 E5 D5 -".split(" ");
  if (st < 8) {   // a light island tune (marimba-like)
    const n = ISLE[i16];
    if (n !== "-") voice(hz(m(n)), when, 0.12, { type: "sine", vol: 0.07 });
    if (i8 === 0) voice(hz(m(i16 < 8 ? "D3" : "A2")), when, 0.6, { type: "triangle", vol: 0.1 });
  } else if (st < 15) {   // something mysterious
    if (s % 16 === 0) chord(["D3", "G3", "A3", "E4"], when, 3, 0.02);
    if (s % 4 === 2) voice(hz(m(["E6", "A5", "D6", "G5"][(s / 4 | 0) % 4])), when, 0.5, { type: "sine", vol: 0.025 });
  } else if (st < 22) {   // tension while he strikes the stone
    if (s % 10 === 0) chord(["D3", "F3", "A3"], when, 2, 0.022);
    if (s % 5 === 0) drum(when, 100, 60, 0.18 + (st - 15) / 7 * 0.2, 0.4);
  } else if (st < 27) {   // the chest opens: a rising, glittering arpeggio
    voice(hz(m(["D5", "F#5", "A5", "D6", "F#6", "A6"][s % 6])), when, 0.3, { type: "sine", vol: 0.04 });
    if (s % 12 === 0) chord(["D3", "F#3", "A3", "E4"], when, 2.4, 0.022);
  } else if (st < 48) {   // the letter: a soft, mysterious pad (quiet under the voice)
    if (s % 20 === 0) chord([["D3", "A3", "E4"], ["Bb2", "F3", "D4"], ["G2", "D3", "Bb3"], ["A2", "E3", "C#4"]][(s / 20 | 0) % 4], when, 3.8, 0.016);
    if (s % 6 === 3) voice(hz(m(["A5", "F5", "D6", "E5"][(s / 6 | 0) % 4])), when, 0.6, { type: "sine", vol: 0.018 });
  } else if (st < 51.2) {   // he runs and jumps: a rising drum roll
    if (s % 2 === 0) drum(when, 90 + (st - 48) * 30, 60, 0.12 + (st - 48) * 0.08, 0.25);
    if (s % 8 === 0) chord(["D3", "A3", "D4"], when, 1.4, 0.02);
  } else if (st < 58) {   // the reef: bright, wondering arpeggios
    voice(hz(m(["D5", "A5", "E6", "F#6", "A5", "E6"][s % 6])), when, 0.5, { type: "sine", vol: 0.035 });
    if (s % 16 === 0) chord([["D3", "A3", "F#4"], ["G2", "D3", "B3"]][(s / 16 | 0) % 2], when, 3.2, 0.018);
  } else if (st < 63) {   // the mermaid and the far glow: mystery
    if (s % 12 === 0) chord(["C3", "G3", "D4", "E4"], when, 2.4, 0.02);
    if (s % 3 === 0) voice(hz(m(["E6", "B5", "G5", "D6"][(s / 3 | 0) % 4])), when, 0.7, { type: "sine", vol: 0.028 });
  } else if (st < 70) {   // the submarine: low suspense, then warmth
    if (s % 10 === 0) chord(st < 66 ? ["D2", "A2", "F3"] : ["D3", "F#3", "A3", "E4"], when, 2, 0.022);
    if (s % 5 === 0 && st < 66) drum(when, 70, 45, 0.18, 0.5);
    if (st > 66.4 && s % 2 === 0) voice(hz(m(["A4", "D5", "F#5", "A5"][(s / 2 | 0) % 4])), when, 0.4, { type: "triangle", vol: 0.035 });
  } else if (st < 74) {   // resolve
    if (s % 10 === 0) chord(["D3", "F#3", "A3", "D4"], when, 2, 0.022);
  } else if (s % 20 === 0) chord(["D3", "A3", "D4", "F#4"], when, 3.6, 0.025);
}

// ================================================================ models for this story
function xStone() {
  const g = new THREE.Group();
  const rk = mesh(jitter(new THREE.DodecahedronGeometry(1.15, 1), 0.18), mat(0x8a8f98));
  rk.scale.set(1.2, 0.85, 1);
  rk.position.y = 0.7;
  g.add(rk);
  const markMat = glowMat(0xffd23f, 0.9);
  for (const r of [0.75, -0.75]) { const b = box(0.2, 1.35, 0.1, markMat, 0, 0.8, 1.14); b.rotation.z = r; g.add(b); }
  const cracks = [];
  for (let i = 0; i < 6; i++) {
    const c = box(0.05, 0.5 + (i % 3) * 0.2, 0.05, 0x1d2128, Math.cos(i) * 0.6, 0.7 + Math.sin(i * 2) * 0.3, 1.1);
    c.rotation.z = i * 0.9;
    c.visible = false;
    cracks.push(c);
    g.add(c);
  }
  return { group: g, markMat, cracks };
}

function chest() {
  const g = new THREE.Group();
  g.add(box(1.3, 0.7, 0.85, 0x6b4a2b, 0, 0.35, 0));
  for (const x of [-0.5, 0.5]) g.add(box(0.1, 0.72, 0.88, 0xc9a227, x, 0.35, 0));
  g.add(box(0.2, 0.25, 0.05, 0xc9a227, 0, 0.55, 0.45));
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.7, -0.42);
  const lid = new THREE.Group();
  lid.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.3, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), mat(0x7a5232), 0, 0, 0.42));
  for (const x of [-0.5, 0.5]) lid.add(mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), mat(0xc9a227), x, 0, 0.42));
  hinge.add(lid);
  g.add(hinge);
  const glow = mesh(new THREE.BoxGeometry(1.1, 0.05, 0.7), glowMat(0xffd76a, 2.5), 0, 0.66, 0);
  glow.visible = false;
  g.add(glow);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 5, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 3.1;
  g.add(beam);
  const scroll = new THREE.Group();
  scroll.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.75, 10).rotateZ(Math.PI / 2), mat(0xf2e6c8)));
  scroll.add(mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.08, 10).rotateZ(Math.PI / 2), mat(0xc0392b)));
  scroll.position.set(0, 0.6, 0);
  g.add(scroll);
  return { group: g, hinge, glow, beam, scroll };
}

function mermaid(tail, hair, skin = 0xe0a878) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.6, 8), mat(skin), 0, 0.3, 0));
  g.add(mesh(new THREE.SphereGeometry(0.2, 10, 8), mat(skin), 0, 0.78, 0));
  const hairG = new THREE.Group();
  hairG.add(mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(hair), 0, 0.83, -0.04));
  for (let i = 0; i < 3; i++) hairG.add(box(0.28, 0.12, 0.6, hair, 0, 0.75 - i * 0.12, -0.32 - i * 0.12));
  g.add(hairG);
  g.add(box(0.36, 0.1, 0.18, 0xffd23f, 0, 0.42, 0.06));
  const arms = [];
  for (const sd of [-1, 1]) { const a = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), mat(skin), sd * 0.27, 0.35, 0); a.rotation.z = sd * 0.5; arms.push(a); g.add(a); }
  const segs = [];
  let parent = g;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.add(mesh(new THREE.CylinderGeometry(0.22 - i * 0.04, 0.18 - i * 0.04, 0.42, 8), glowMat(tail, 0.2), 0, -0.21, 0));
    seg.position.y = i === 0 ? 0 : -0.42;
    parent.add(seg);
    segs.push(seg);
    parent = seg;
  }
  const fin = new THREE.Group();
  for (const sd of [-1, 1]) { const f = mesh(new THREE.ConeGeometry(0.22, 0.6, 3).scale(1, 1, 0.25), glowMat(tail, 0.35), sd * 0.18, -0.6, 0); f.rotation.z = sd * 0.6; fin.add(f); }
  fin.position.y = -0.4;
  parent.add(fin);
  // swims head first along its local +z (so lookAt() points it where it's going)
  const body = new THREE.Group();
  g.rotation.x = Math.PI / 2;
  body.add(g);
  return {
    group: body,
    animate(t) { segs.forEach((sg, i) => { sg.rotation.x = Math.sin(t * 3.2 - i * 0.7) * 0.3; }); arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 2 + i) * 0.4; }); hairG.rotation.x = Math.sin(t * 2.4) * 0.15; },
  };
}

function castle() {
  const g = new THREE.Group();
  const stone = mat(0x4f6f7a), dark = mat(0x35505a), roof = mat(0x2f5e6e);
  g.add(box(22, 1.5, 16, dark, 0, 0.75, 0));
  g.add(box(18, 6, 0.8, stone, 0, 4.5, 6), box(18, 6, 0.8, stone, 0, 4.5, -6), box(0.8, 6, 12, stone, -9, 4.5, 0), box(0.8, 6, 12, stone, 9, 4.5, 0));
  for (const [x, z] of [[-9, 6], [9, 6], [-9, -6], [9, -6]]) {
    g.add(mesh(new THREE.CylinderGeometry(1.4, 1.6, 10, 10), stone, x, 5, z));
    g.add(mesh(new THREE.ConeGeometry(1.8, 3, 10), roof, x, 11.5, z));
  }
  g.add(mesh(new THREE.CylinderGeometry(2.4, 2.8, 15, 10), stone, 0, 7.5, -1));
  g.add(mesh(new THREE.ConeGeometry(3.1, 4.5, 10), roof, 0, 17.2, -1));
  g.add(mesh(new THREE.PlaneGeometry(3, 4), glowMat(0xffd23f, 2.2), 0, 3.5, 6.45));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.6, 40, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.set(0, 21, 8);
  g.add(beam);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffd76a, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(26);
  halo.position.set(0, 5, 8);
  g.add(halo);
  const light = new THREE.PointLight(0xffc46b, 8, 30, 1.6);
  light.position.set(0, 4, 9);
  g.add(light);
  return { group: g, light, beam };
}

/** The old submarine on the ledge: rusty, barnacled, a cracked window, a bent propeller, seaweed. */
function brokenSub() {
  const sub = buildSub(1);
  const g = sub.group;
  const rng = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 16; i++) g.add(mesh(new THREE.SphereGeometry(rng(0.06, 0.12), 5, 4), mat(0xe8e2d0), rng(-1.6, 1.4), rng(-0.6, 0.7), (Math.random() < 0.5 ? 1 : -1) * rng(0.55, 0.85)));
  for (let i = 0; i < 3; i++) { const c = box(0.03, 0.5, 0.03, 0x1d2128, 1.75, 0.15 + (i - 1) * 0.08, 0.02); c.rotation.x = (i - 1) * 0.6; g.add(c); }   // cracks on the window
  const weeds = [];
  for (let i = 0; i < 5; i++) { const k = kelpStrand(1.2 + Math.random() * 1.4, Math.random); k.position.set(rng(-1.5, 1), 0.75, rng(-0.4, 0.4)); k.scale.setScalar(0.5); weeds.push(k); g.add(k); }
  sub.props.forEach(p => { if (p.children[0]) p.children[0].rotation.z = 0.7; });   // a bent blade
  return { ...sub, weeds };
}

function gull() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CapsuleGeometry(0.12, 0.45, 3, 6).rotateZ(Math.PI / 2), mat(0xf2f4f6)));
  const wings = [];
  for (const sd of [-1, 1]) {
    const w = new THREE.Group();
    w.add(box(0.28, 0.03, 0.85, 0xf2f4f6, 0, 0, sd * 0.42));
    w.add(box(0.2, 0.031, 0.25, 0x3d4f63, 0, 0, sd * 0.78));
    wings.push(w);
    g.add(w);
  }
  g.add(mesh(new THREE.ConeGeometry(0.05, 0.18, 4).rotateZ(-Math.PI / 2), mat(0xffb347), 0.36, 0, 0));
  return { group: g, flap: t => wings.forEach((w, i) => { w.rotation.x = (i ? -1 : 1) * Math.sin(t * 8) * 0.5; }) };
}

// ================================================================ the cutscene
function play({ startAt = 0, autostart = false, firstTime = false } = {}, done = () => {}) {
  const root = document.createElement("div");
  root.className = "cut deep-cut";
  root.innerHTML = `
    <div class="cut-bar top"></div><div class="cut-bar bottom"></div>
    <p class="cut-caption"></p>
    <div class="cut-flash"></div>
    <div class="cut-letter"><div class="paper"><div class="lines">${LETTER.map(([, l]) => `<p>${l}</p>`).join("")}</div>${MAP}<p class="sign">${SIGNED}</p></div></div>
    <div class="cut-title"><h1>FOCUS: The Deep</h1><p>Gazam's dive begins</p></div>
    <button class="cut-sound" title="Sound on/off"></button>
    ${firstTime ? "" : `<button class="cut-skip">Skip ›</button>`}
    <div class="cut-start">
      <p class="cut-kicker">${firstTime ? "Welcome to The Deep" : "The story so far"}</p>
      <h1>The letter in the chest</h1>
      <p class="cut-hint">🔊 Turn your sound on</p>
      <button class="big" id="cut-go">▶ ${firstTime ? "Begin the story" : "Watch the story"}</button>
      ${firstTime ? "" : `<button class="chip cancel" id="cut-skip-start">Skip the story</button>`}
    </div>`;
  document.body.append(root);
  CW.cutscene = true;
  const letterEl = root.querySelector(".cut-letter"), letterLines = [...root.querySelectorAll(".cut-letter .lines p")];
  const mapEl = root.querySelector(".cut-letter .map"), signEl = root.querySelector(".cut-letter .sign");

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  root.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcdeefb, 60, 300);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1200);
  const skyU = { top: { value: new THREE.Color(0x46b3ee) }, bottom: { value: new THREE.Color(0xd2f1fb) } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.5, h)), 1.0); }",
  }));
  scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(18, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1b8, fog: false }));
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  sunGlow.scale.setScalar(200);
  scene.add(sunDisc, sunGlow);
  const hemi = new THREE.HemisphereLight(0xbfe9ff, 0xf2d29b, 0.95);
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 140 });
  const amb = new THREE.AmbientLight(0xffffff, 0.2);
  scene.add(hemi, sun, sun.target, amb);

  // ---- the sea, seen from above and below
  const seaGeo = new THREE.PlaneGeometry(500, 500, 100, 100).rotateX(-Math.PI / 2);
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x2a9fd0, flatShading: true, roughness: 0.3, metalness: 0.1, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  scene.add(new THREE.Mesh(seaGeo, seaMat));
  const waveY = (x, z, t) => 0.25 * (Math.sin(x * 0.08 + t * 1.1) * 0.6 + Math.sin(z * 0.11 + t * 0.8) * 0.5);
  const foam = new THREE.Mesh(new THREE.TorusGeometry(15.4, 0.35, 6, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  foam.position.y = 0.15;
  scene.add(foam);

  // ---- the island, with Gazam's camp next to the broken boat
  const isle = island();
  isle.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(isle);
  const fire = campfire();
  fire.group.position.set(-5.5, 0.3, 9.6);
  fire.group.scale.setScalar(0.8);
  const hut = shelter();
  hut.position.set(-2.8, 0.3, 10.8);
  hut.rotation.y = 0.4;
  scene.add(fire.group, hut);
  [[-7, 2, 1.3], [4, 6, 1.1], [6.5, 1.5, 1.4], [-3, -6, 1.2]].forEach(([x, z, sc], i) => { const p = i % 2 ? bananaPlant() : roundTree(2.4); p.position.set(x, 0.3, z); p.scale.setScalar(sc); scene.add(p); });
  const crabs = [V(4, 0.35, 11.5), V(-11.5, 0.35, -3)].map(home => { const c = makeCreature("crab", "red crab"); c.group.scale.setScalar(0.35); c.group.position.copy(home); c.home = home.clone(); scene.add(c.group); return c; });
  const gulls = [0, 1, 2].map(() => { const b = gull(); scene.add(b.group); return b; });

  // ---- Gazam, the stone, the chest
  const gazam = pirate({ shirt: 0x2bb673, bandana: 0xffd23f });
  gazam.group.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(gazam.group);
  const rockArm = mesh(new THREE.DodecahedronGeometry(0.16, 0), mat(0x6b6f75), 0, -0.55, 0.1);
  gazam.armR.add(rockArm);
  rockArm.visible = false;
  const STONE_AT = V(9.6, 0.25, -6.2);
  const FACE = V(Math.sin(-0.9), 0, Math.cos(-0.9)), SIDE = V(Math.cos(-0.9), 0, -Math.sin(-0.9));
  const near = (f, sd, y = 0) => STONE_AT.clone().addScaledVector(FACE, f).addScaledVector(SIDE, sd).add(V(0, y, 0));
  const stone = xStone();
  stone.group.position.copy(STONE_AT);
  stone.group.rotation.y = -0.9;
  stone.group.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(stone.group);
  const box_ = chest();
  box_.group.position.copy(STONE_AT).add(V(0, -0.55, 0));
  box_.group.rotation.y = -0.9;
  scene.add(box_.group);
  const chestLight = new THREE.PointLight(0xffd76a, 0, 10, 1.5);
  chestLight.position.copy(STONE_AT).add(V(0, 1.5, 0));
  scene.add(chestLight);
  // the jetty Gazam dives from
  for (let i = 0; i < 6; i++) scene.add(mesh(new THREE.CylinderGeometry(0.25, 0.3, 14, 6), mat(0x6b4a2b), -13 - (i % 2) * 2.2, -4, 11.5 + Math.floor(i / 2) * 3));
  const deck = box(3.4, 0.3, 8.4, 0x8a5f2a, -14.1, 2.8, 14.6);
  deck.castShadow = deck.receiveShadow = true;
  scene.add(deck);

  // ---- under the sea: a slope of sand and rock down from the island, a reef, a ledge, and the castle far below
  const DIR = V(Math.cos(2.19), 0, Math.sin(2.19));            // from the island out towards the castle
  const OUT = V(Math.cos(2.12), 0, Math.sin(2.12));
  const LEDGE = OUT.clone().multiplyScalar(47.5).setY(-20);     // a shelf on the cliff, just over the edge
  const floorAt = (x, z) => {
    const r = Math.hypot(x, z);
    let y;
    if (r < 15) y = -2.2;
    else if (r < 43) y = -2.2 - (r - 15) * 0.36;                 // the reef slope
    else if (r < 51) y = lerp(-12.3, -48, smooth(r, 43, 51));    // the cliff
    else y = -48 - (r - 51) * 0.15;                              // the deep
    y += (Math.sin(x * 0.21) * 0.6 + Math.cos(z * 0.17) * 0.6) * (r < 43 ? 1 : 2);
    const dl = Math.hypot(x - LEDGE.x, z - LEDGE.z);
    if (dl < 6) y = lerp(LEDGE.y, y, smooth(dl, 3.5, 6));
    return y;
  };
  const bedGeo = new THREE.PlaneGeometry(320, 320, 140, 140).rotateX(-Math.PI / 2);
  const bp = bedGeo.attributes.position, bedCol = [], cc = new THREE.Color(), rockCol = new THREE.Color(0x4a5560);
  for (let i = 0; i < bp.count; i++) {
    const y = floorAt(bp.getX(i), bp.getZ(i));
    bp.setY(i, y);
    cc.setHex(0xe2cc94).lerp(rockCol, smooth(-y, 6, 40)).multiplyScalar(0.88 + Math.random() * 0.2);
    bedCol.push(cc.r, cc.g, cc.b);
  }
  bedGeo.setAttribute("color", new THREE.Float32BufferAttribute(bedCol, 3));
  bedGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(bedGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })));
  const on = (obj, x, z, lift = 0) => { obj.position.set(x, floorAt(x, z) + lift, z); scene.add(obj); return obj; };
  // the reef along Gazam's way down
  const cols = [0xff5d73, 0xffb347, 0x9b5de5, 0x4cc0e6, 0xffd23f, 0x2bb673, 0xff8fab];
  for (let i = 0; i < 70; i++) {
    const a = 1.95 + (Math.random() - 0.5) * 1.1, r = 16 + Math.random() * 20;
    const c = coralPiece(cols[i % cols.length], Math.random);
    c.scale.setScalar(1 + Math.random() * 1.6);
    on(c, Math.cos(a) * r, Math.sin(a) * r, -0.1);
  }
  for (let i = 0; i < 26; i++) { const a = 1.95 + (Math.random() - 0.5) * 1.4, r = 18 + Math.random() * 30; on(rock(0.8 + Math.random() * 2, 0x7a7466, Math.random), Math.cos(a) * r, Math.sin(a) * r, -0.3); }
  const kelps = [];
  for (let i = 0; i < 15; i++) {   // kelp on the shelf and along the cliff top
    const k = kelpStrand(5 + Math.random() * 7, Math.random);
    kelps.push(k);
    const a = 1.9 + Math.random() * 0.6, r = i < 3 ? 0 : 40 + Math.random() * 3;
    if (i < 3) on(k, LEDGE.x - OUT.x * 2 + (Math.random() - 0.5) * 3, LEDGE.z - OUT.z * 2 + (Math.random() - 0.5) * 3);   // behind the sub, against the cliff
    else on(k, Math.cos(a) * r, Math.sin(a) * r);
  }
  // life: fish schools, a turtle, a ray, jellies
  const life = [["school", "reef fish", -19, -5, 27], ["school", "anthias", -22, -7, 32], ["turtle", "green sea turtle", -15, -5, 29], ["ray", "eagle ray", -30, -16, 44],
    ["fish", "parrotfish", -20, -6, 30], ["fish", "clownfish", -17, -4, 25], ["jelly", "moon jelly", -33, -24, 52], ["jelly", "comb jelly", -36, -30, 58]].map(([k, n, x, y, z], i) => {
    const c = makeCreature(k, n);
    c.home = V(x, y, z);
    c.group.position.copy(c.home);
    scene.add(c.group);
    c.i = i;
    return c;
  });
  const sub = brokenSub();
  sub.group.position.copy(LEDGE).add(V(0, 0.9, 0));
  sub.group.rotation.set(0.12, 2.2, 0.22);
  scene.add(sub.group);
  const subLamp = new THREE.PointLight(0xfff3c4, 0, 14, 1.4);
  scene.add(subLamp);
  const kingdom = castle();
  const CASTLE_AT = DIR.clone().multiplyScalar(82);
  kingdom.group.position.set(CASTLE_AT.x, floorAt(CASTLE_AT.x, CASTLE_AT.z) + 0.5, CASTLE_AT.z);
  kingdom.group.rotation.y = 0.6;
  scene.add(kingdom.group);
  const mermaids = [[0x2bb5a5, 0xc0392b], [0x9b5de5, 0xffd23f], [0x1b86d6, 0x2b1d14]].map(([tail, hair], i) => {
    const mm = mermaid(tail, hair, [0xe0a878, 0xc68642, 0xf2c6a0][i]);
    mm.group.scale.setScalar(1.7);
    scene.add(mm.group);
    return mm;
  });
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 3, 34, 8, 1, true), rayMat); r.position.set(-14 - i * 2.6, -15, 22 + (i % 4) * 5); r.rotation.z = 0.22; r.rotation.x = -0.15; scene.add(r); }

  // ---- particles
  const parts = [];
  function puff(pos, { color = 0xd9cdb0, size = 0.3, life: lf = 1.2, vel = V(0, 1, 0), grow = 1, glow = false, opacity = 0.7, gravity = 0, floor = null, bubble = false } = {}) {
    const m = new THREE.Mesh(glow ? new THREE.TetrahedronGeometry(size) : new THREE.DodecahedronGeometry(size, 0),
      glow ? new THREE.MeshBasicMaterial({ color, transparent: true }) : new THREE.MeshStandardMaterial({ color, transparent: true, opacity, flatShading: true, depthWrite: false }));
    m.position.copy(pos);
    scene.add(m);
    parts.push({ m, v: vel.clone(), life: lf, max: lf, grow, opacity, glow, gravity, floor, bubble });
  }
  const sparkle = (pos, n = 14, color = 0xffd76a) => { for (let i = 0; i < n; i++) puff(pos, { color, size: 0.08, life: 1.6, glow: true, vel: V((Math.random() - 0.5) * 1.6, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 1.6), grow: 0 }); };
  const bubbles = (pos, n, spread = 0.4) => { for (let i = 0; i < n; i++) puff(pos.clone().add(V((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread)), { color: 0xe6f7ff, size: 0.05 + Math.random() * 0.08, life: 2.6, vel: V((Math.random() - 0.5) * 0.4, 1.4 + Math.random(), (Math.random() - 0.5) * 0.4), grow: 0, opacity: 0.75, bubble: true }); };

  // ---- sound
  let audio = null, muted = !!(CW.audio && CW.audio.muted);
  const P = () => audio && audio.prims;
  const thud = () => { if (!P()) return; P().tone("sine", 120, 50, 0.6, 0.25); P().burst("bandpass", 900, 0.45, 0.2); };
  const crack = () => { if (!P()) return; P().burst("highpass", 2200, 0.5, 0.3); P().tone("square", 900, 200, 0.06, 0.15); };
  const crumble = () => { if (!P()) return; P().burst("lowpass", 500, 1.0, 1.2); P().burst("bandpass", 1800, 0.6, 0.6, 0.05); P().tone("sine", 80, 30, 0.6, 0.8); };
  const creak = () => { if (P()) P().tone("sawtooth", 180, 120, 0.05, 0.9); };
  const shimmer = () => { if (P()) [1318.5, 1568, 1975.5, 2637].forEach((f, i) => P().tone("sine", f, f, 0.07, 1.4, i * 0.09)); };
  const step = (vol = 0.12) => { if (P()) P().burst("lowpass", 700, vol, 0.09); };
  const splashIn = () => { if (!P()) return; P().burst("bandpass", 1200, 0.9, 0.8); P().burst("lowpass", 300, 0.7, 1.4, 0.1); };
  const gasp = () => { if (P()) P().burst("bandpass", 1600, 0.12, 0.5); };
  const hum = () => { if (!P()) return; P().tone("sawtooth", 60, 120, 0.05, 1.2); P().tone("sine", 440, 880, 0.05, 0.4, 0.3); };
  const caw = () => { if (P()) P().tone("square", 1100, 700, 0.03, 0.18); };

  // ---- timed events
  const events = [];
  const at = (t, fn, replay = true) => events.push({ t, fn, replay, done: false });
  [15.8, 16.8, 17.8].forEach((t, i) => at(t, () => {
    thud(); crack(); shake = 0.35;
    stone.cracks.slice(0, (i + 1) * 2).forEach(c => { c.visible = true; });
    for (let k = 0; k < 6; k++) puff(near(1.1, 0, 1), { size: 0.12, life: 0.8, vel: FACE.clone().multiplyScalar(1.5).add(V((Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 2)), grow: 0, gravity: 9, floor: 0.3, opacity: 1, color: 0x8a8f98 });
  }, false));
  at(18.7, () => {
    crumble(); shake = 0.8;
    for (let k = 0; k < 16; k++) puff(STONE_AT.clone().add(V(0, 0.8, 0)), { size: 0.18 + Math.random() * 0.22, life: 1.6, vel: V((Math.random() - 0.5) * 7, 3 + Math.random() * 4, (Math.random() - 0.5) * 7), grow: 0, gravity: 9, floor: 0.3, opacity: 1, color: 0x8a8f98 });
    for (let k = 0; k < 10; k++) puff(STONE_AT.clone().add(V(0, 0.5, 0)), { size: 0.6, life: 2, vel: V((Math.random() - 0.5) * 2, 0.8, (Math.random() - 0.5) * 2), grow: 1.4, opacity: 0.45 });
  }, false);
  at(18.7, () => { stone.group.visible = false; });
  at(22.4, () => { creak(); }, false);
  at(23.6, () => { shimmer(); }, false);
  at(23.6, () => { box_.glow.visible = true; });
  at(27, () => { letterEl.classList.add("on"); });
  LETTER.forEach(([t, line], i) => at(t, () => { letterLines[i].classList.add("on"); narrate(line, true); }, false));
  LETTER.forEach(([t], i) => at(t, () => { letterLines[i].classList.add("on"); }));
  at(33, () => { mapEl.classList.add("on"); });
  at(46.4, () => { signEl.classList.add("on"); });
  at(48, () => { letterEl.classList.remove("on"); });
  at(50.0, () => gasp(), false);
  at(51.2, () => {
    splashIn();
    for (let k = 0; k < 26; k++) puff(V(-15.2, 0.2, 21.5), { color: 0xeaf6ff, size: 0.3, life: 1.2, vel: V((Math.random() - 0.5) * 3, 4 + Math.random() * 4, (Math.random() - 0.5) * 3), grow: -0.2, gravity: 9, opacity: 0.9 });
    bubbles(V(-15.2, -1.2, 21.5), 30, 1.5);
  }, false);
  at(66.6, () => hum(), false);
  at(74, () => { root.querySelector(".cut-title").classList.add("on"); if (audio) audio.sting(); narrate("FOCUS, The Deep."); }, false);

  // ---- clock, controls, narration
  let frames = 0, T = startAt, running = false, ended = false, shake = 0, nextStep = 0, nextBubble = 0, nextCaw = 3, wavesT = 0, last = performance.now();
  const caption = root.querySelector(".cut-caption");
  let shownCaption = "";
  function resize() { renderer.setSize(root.clientWidth, root.clientHeight); camera.aspect = root.clientWidth / root.clientHeight; camera.updateProjectionMatrix(); }
  window.addEventListener("resize", resize);
  resize();
  const narrator = makeNarrator();
  function narrate(text, queue = false) {
    if (!narrator || muted || !running) return;
    narrator.say(text, { queue, onstart: () => audio && audio.duck(true), onend: () => audio && audio.duck(false) });
  }
  function finish() {
    if (ended) return;
    ended = true; running = false;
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
      done();
    }, 700);
  }
  const onKey = e => { if (e.key === "Escape" && !firstTime) finish(); };
  window.addEventListener("keydown", onKey);
  if (!firstTime) {
    root.querySelector(".cut-skip").addEventListener("click", finish);
    root.querySelector("#cut-skip-start").addEventListener("click", finish);
  }
  const soundBtn = root.querySelector(".cut-sound");
  const showSound = () => { soundBtn.textContent = muted ? "🔇" : "🔊"; };
  showSound();
  soundBtn.addEventListener("click", () => { muted = !muted; showSound(); if (audio) audio.mute(muted); if (muted && narrator) narrator.stop(); });
  const begin = () => {
    root.querySelector(".cut-start").remove();
    audio = makeAudio(muted, deepScore);
    if (audio) audio.resume();
    running = true;
    last = performance.now();
  };
  root.querySelector("#cut-go").addEventListener("click", begin);
  if (autostart) begin();
  events.sort((a, b) => a.t - b.t).forEach(e => { if (e.t < startAt) { e.done = true; if (e.replay) e.fn(); } });

  // ---- paths
  const walkAt = k => { const a = lerp(2.0, -0.6, k); return V(Math.cos(a) * 10.6, 0.3, Math.sin(a) * 10.6); };
  // the swim: from the splash down through the reef, a pause, then to the submarine on the ledge
  const along = (r, above) => { const q = DIR.clone().multiplyScalar(r); q.y = floorAt(q.x, q.z) + above; return q; };
  const SWIM = [V(-15.2, -1.2, 21.5), along(30, 3), along(35, 3), along(39, 3.2), along(42.5, 3.4)];
  const swimCurve = new THREE.CatmullRomCurve3(SWIM);
  const besideSub = sub.group.position.clone().addScaledVector(OUT, 1.7).add(V(0, 0.3, 0));
  const toSub = new THREE.CatmullRomCurve3([SWIM[4], SWIM[4].clone().addScaledVector(OUT, 3).add(V(0, -5, 0)), besideSub]);
  const PERP = V(-DIR.z, 0, DIR.x);
  const water = new THREE.Color(), deepWater = new THREE.Color(0x05223d), shallowWater = new THREE.Color(0x1f9fc8);
  const look = new THREE.Vector3(), tmp = new THREE.Vector3();
  const prevG = V(0, 0, 0);

  function frame(now) {
    if (ended) return;
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));   // never backwards, never a big jump
    last = now;
    if (running) T += dt;
    wavesT += dt;
    if (T >= END && running) finish();

    const sp = seaGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) sp.setY(i, waveY(sp.getX(i), sp.getZ(i), wavesT));
    sp.needsUpdate = true;
    seaGeo.computeVertexNormals();
    foam.scale.setScalar(1 + Math.sin(wavesT * 1.3) * 0.015);
    foam.material.opacity = 0.55 + Math.sin(wavesT * 1.3) * 0.15;

    // ---- island life: the fire, gulls circling, crabs scuttling
    fire.flame.scale.set(1 + Math.sin(wavesT * 11) * 0.1, 1 + Math.sin(wavesT * 9) * 0.18, 1);
    fire.light.intensity = 1.2 + Math.sin(wavesT * 13) * 0.3;
    gulls.forEach((b, i) => {
      const a = wavesT * (0.35 + i * 0.08) + i * 2.1;
      b.group.position.set(Math.cos(a) * (14 + i * 4), 11 + i * 2 + Math.sin(wavesT + i) * 0.8, Math.sin(a) * (14 + i * 4));
      b.group.rotation.set(0, -a, 0.25);
      b.flap(wavesT + i);
    });
    if (running && T < 48 && T > nextCaw) { nextCaw = T + 3 + Math.random() * 4; caw(); }
    crabs.forEach((c, i) => { c.animate(wavesT); c.group.position.set(c.home.x + Math.sin(wavesT * 0.6 + i) * 1.2, c.home.y, c.home.z + Math.cos(wavesT * 0.4 + i) * 0.4); });

    // ---- Gazam
    const g = gazam.group;
    let swimming = false;
    if (T < 8.6) {
      const k = smooth(T, 0.3, 8.4);
      g.position.copy(walkAt(k));
      const ahead = walkAt(Math.min(1, k + 0.02));
      g.rotation.set(0, Math.atan2(ahead.x - g.position.x, ahead.z - g.position.z), 0);
      g.position.y += Math.abs(Math.sin(T * 7)) * 0.08;
      gazam.armL.rotation.x = Math.sin(T * 7) * 0.5; gazam.armR.rotation.x = -Math.sin(T * 7) * 0.5;
      if (running && T > nextStep && T < 8.4) { nextStep = T + 0.36; step(); }
    } else if (T < 15) {
      const stand = near(1.6, 1.9, 0.05);
      g.position.copy(stand);
      g.rotation.set(0, Math.atan2(STONE_AT.x - stand.x, STONE_AT.z - stand.z), 0);
      gazam.armR.rotation.x = T > 11 ? -0.6 : 0;
      gazam.armL.rotation.x = 0;
      rockArm.visible = T > 13.5;
    } else if (T < 19) {
      const stand = near(1.3, 1.35, 0.05);
      g.position.copy(stand);
      g.rotation.set(0, Math.atan2(STONE_AT.x - stand.x, STONE_AT.z - stand.z), 0);
      rockArm.visible = true;
      const swing = (T - 15.2) % 1.0;
      gazam.armR.rotation.x = T < 18.9 ? -2.8 + smooth(swing, 0.45, 0.6) * 2.4 : 0;
    } else if (T < 48) {
      const stand = near(1.1, 1.45, 0.05);
      g.position.copy(stand);
      g.rotation.set(0, Math.atan2(STONE_AT.x - stand.x, STONE_AT.z - stand.z), 0);
      rockArm.visible = false;
      const kneel = smooth(T, 20, 21) * (1 - smooth(T, 26.6, 27.4));
      g.position.y -= kneel * 0.35;
      g.rotation.x = kneel * 0.25;
      gazam.armR.rotation.x = gazam.armL.rotation.x = T > 27.2 ? -1.1 : -1.2 * smooth(T, 22, 22.6);   // holding the letter up to read
    } else if (T < 50.2) {   // the run down the jetty
      const k = smooth(T, 48.4, 50.2);
      g.position.set(-14.1, 2.95 + Math.abs(Math.sin(T * 11)) * 0.12 * (k < 1 ? 1 : 0), lerp(11.2, 18.4, k));
      g.rotation.set(0, 0, 0);
      gazam.armL.rotation.x = Math.sin(T * 11) * 0.9; gazam.armR.rotation.x = -Math.sin(T * 11) * 0.9;
      if (running && T > nextStep && k < 0.98) { nextStep = T + 0.2; step(0.2); }
    } else if (T < 51.2) {   // the jump: up, over, head first into the water
      const k = (T - 50.2) / 1.0;
      g.position.set(lerp(-14.1, -15.2, k), 2.95 + Math.sin(k * Math.PI) * 1.8 - k * 3.2, lerp(18.4, 21.5, k));
      g.rotation.set(lerp(0, 2.1, smooth(k, 0.1, 0.9)), 0, 0);
      gazam.armL.rotation.x = gazam.armR.rotation.x = -3;   // arms forward, a diver's dive
    } else {
      swimming = true;
      let target;
      if (T < 58) target = swimCurve.getPoint(smooth(T, 51.2, 58));
      else if (T < 63) target = SWIM[4].clone().add(V(0, Math.sin(T * 1.6) * 0.15, 0));
      else target = toSub.getPoint(smooth(T, 63, 66.2));
      g.position.copy(target);
      // face where he's going; at the pause, turn to look at the far glow (and the mermaid)
      const vel = tmp.subVectors(g.position, prevG);
      if (T > 66.2) { g.lookAt(sub.group.position); g.rotateX(Math.PI / 2 - 0.9); }
      else if (T > 58 && T < 63) { g.lookAt(kingdom.group.position); g.rotateX(Math.PI / 2 - 0.5); }
      else if (vel.lengthSq() > 1e-6) { g.lookAt(g.position.clone().add(vel)); g.rotateX(Math.PI / 2); }
      const stroke = T * 3.2;
      gazam.armL.rotation.x = -3 + Math.sin(stroke) * 1.3; gazam.armR.rotation.x = -3 + Math.sin(stroke + Math.PI) * 1.3;
      if (T > 66.2) { gazam.armR.rotation.x = -2.2; gazam.armL.rotation.x = -0.4; }   // a hand on the hull
    }
    prevG.copy(g.position);
    if (swimming && running && T > nextBubble) { nextBubble = T + 1.2 + Math.random(); bubbles(g.localToWorld(V(0, 1.55, 0.2)), 4, 0.1); }
    stone.markMat.emissiveIntensity = 0.5 + Math.max(0, Math.sin(wavesT * 2.5)) * (T > 8 ? 1.4 : 0.3);

    // ---- the chest
    box_.group.position.y = STONE_AT.y - 0.55 + smooth(T, 18.8, 20.5) * 0.45;
    box_.hinge.rotation.x = -1.9 * smooth(T, 22.4, 23.8);
    const glowK = smooth(T, 23.4, 24.2) * (1 - smooth(T, 47, 48));
    chestLight.intensity = glowK * (3 + Math.sin(wavesT * 6) * 0.4);
    box_.beam.material.opacity = glowK * (0.18 + Math.sin(wavesT * 3) * 0.04);
    if (T > 23.6 && T < 27 && Math.random() < dt * 14) sparkle(STONE_AT.clone().add(V(0, 0.6, 0)), 2);
    const lift = smooth(T, 24.6, 26.8);
    box_.scroll.position.set(0, 0.6 + lift * 1.4, lift * 0.3);
    box_.scroll.rotation.y = lift * 2.5;
    box_.scroll.visible = T < 27.2;

    // ---- the sea's life
    life.forEach(c => {
      c.animate(wavesT + c.i, dt);
      if (c.still) return;
      const a = wavesT * 0.25 + c.i;
      c.group.position.set(c.home.x + Math.cos(a) * 3, c.home.y + Math.sin(wavesT * 0.6 + c.i) * 0.6, c.home.z + Math.sin(a) * 3);
      c.group.rotation.y = -a - Math.PI / 2;
    });
    kelps.forEach((k, i) => k.traverse(o => { if (o.isGroup && o !== k) o.rotation.z = Math.sin(wavesT * 0.8 + i) * 0.05; }));
    sub.weeds.forEach((k, i) => k.traverse(o => { if (o.isGroup && o !== k) o.rotation.z = Math.sin(wavesT * 1.1 + i) * 0.08; }));
    // a mermaid darts past Gazam at the pause; two more circle the castle far below
    const m0 = mermaids[0], dart = smooth(T, 58.4, 61.2);
    m0.group.position.copy(SWIM[4]).add(V(lerp(10, -12, dart), lerp(-2, 1.5, dart), lerp(-6, 7, dart)));
    m0.group.lookAt(SWIM[4].clone().add(V(-14, 2, 9)));
    m0.group.visible = T > 58.3 && T < 61.6;
    mermaids.slice(1).forEach((mm, i) => {
      const a = wavesT * 0.3 + i * 3;
      mm.group.position.copy(kingdom.group.position).add(V(Math.cos(a) * 16, 16 + i * 4, Math.sin(a) * 16));
      mm.group.lookAt(kingdom.group.position.clone().add(V(Math.cos(a + 0.3) * 16, 16 + i * 4, Math.sin(a + 0.3) * 16)));
    });
    mermaids.forEach((mm, i) => mm.animate(wavesT + i));
    kingdom.light.intensity = 7 + Math.sin(wavesT * 2) * 1.5;
    kingdom.beam.material.opacity = 0.24 + Math.sin(wavesT * 1.5) * 0.05;
    // the old sub's lamp sputters to life when Gazam touches it
    const lampK = T > 66.6 ? (T < 68 ? (Math.sin(T * 40) > 0.2 ? 1 : 0.15) : 1) : 0;
    sub.lamps.forEach(l => { if (l.material.emissive) l.material.emissiveIntensity = 0.1 + lampK * 2.4; });
    subLamp.position.copy(sub.group.localToWorld(V(2.2, -0.2, 0)));
    subLamp.intensity = lampK * 5;

    // ---- the camera, shot by shot
    let pos, tgt;
    const gp = g.position;
    if (T < 3.4) { const k = smooth(T, 0, 3.4); const a = lerp(0.4, 1.2, k); pos = V(Math.cos(a) * 32, lerp(16, 9, k), Math.sin(a) * 32); tgt = V(0, 1, 2); }
    else if (T < 8.6) { pos = gp.clone().add(V(Math.cos(T * 0.15 + 0.6) * 7.5, 3.2, 7.5)); tgt = gp.clone().add(V(0, 1, 0)); }
    else if (T < 15) { const k = smooth(T, 8.6, 14); pos = near(lerp(7, 4.2, k), lerp(-2.5, -1.2, k), lerp(3.2, 1.9, k)); tgt = STONE_AT.clone().add(V(0, 0.8, 0)); }
    else if (T < 22) { pos = near(4.6, -1.8, 2.3); tgt = near(0.4, 0.5, 0.8); }
    else if (T < 27.5) { const k = smooth(T, 22, 27); pos = near(lerp(3, 2.2, k), -0.5, lerp(2.6, 2.3, k)); tgt = STONE_AT.clone().add(V(0, lerp(0.5, 1.9, smooth(T, 24.6, 26.8)), 0)); }
    else if (T < 48) { const a = (T - 27.5) * 0.04; pos = STONE_AT.clone().add(V(Math.cos(a + 2.4) * 5, 3, Math.sin(a + 2.4) * 5)); tgt = STONE_AT.clone().add(V(0, 0.6, 0)); }
    else if (T < 51.2) { pos = V(-9.5, 4.6, lerp(13, 19, smooth(T, 48, 51))); tgt = gp.clone().add(V(0, 0.8, 0)); }
    else if (T < 58) { pos = gp.clone().addScaledVector(PERP, 4.2).addScaledVector(DIR, -2.5).add(V(0, 2.2, 0)); tgt = gp.clone().addScaledVector(DIR, 3).add(V(0, -1, 0)); }
    else if (T < 63) {   // over Gazam's shoulder, down the cliff to the glowing castle
      const toC = tmp.subVectors(kingdom.group.position, gp).normalize();
      pos = gp.clone().addScaledVector(toC, -4.5).addScaledVector(PERP, 1.4).add(V(0, 2.2, 0));
      tgt = gp.clone().lerp(kingdom.group.position, lerp(0.15, 0.4, smooth(T, 58, 61)));
    }
    else if (T < 70) { const k = smooth(T, 63, 69); pos = sub.group.position.clone().addScaledVector(OUT, lerp(10, 7.5, k)).addScaledVector(PERP, lerp(-5, -3, k)).add(V(0, lerp(5, 3.4, k), 0)); tgt = sub.group.position.clone().add(V(0, 0.4, 0)); }
    else { const k = smooth(T, 70, 77); pos = sub.group.position.clone().addScaledVector(OUT, lerp(7.5, 6, k)).addScaledVector(PERP, lerp(-3, -6, k)).add(V(0, lerp(3.4, 7, k), 0)); tgt = sub.group.position.clone().lerp(kingdom.group.position, lerp(0.05, 0.8, k)); }
    if (T > 51.2 && T < 74) pos.y = Math.max(pos.y, floorAt(pos.x, pos.z) + 1.6);   // never inside the sea floor
    if (shake > 0) { shake = Math.max(0, shake - dt * 1.6); pos.add(V((Math.random() - 0.5) * shake * 0.4, (Math.random() - 0.5) * shake * 0.4, 0)); }
    const snapCam = frames++ < 2 || Math.abs(T - 48) < 0.04 || Math.abs(T - 51.25) < 0.05;   // hard cuts
    camera.position.lerp(pos, snapCam ? 1 : Math.min(1, dt * 3.5));
    look.lerp(tgt, snapCam ? 1 : Math.min(1, dt * 3.5));
    camera.lookAt(look);

    // ---- above or below the water
    const under = camera.position.y < waveY(camera.position.x, camera.position.z, wavesT) - 0.1;
    if (under) {
      const depth = Math.min(1, -camera.position.y / 50);
      water.copy(shallowWater).lerp(deepWater, depth);
      skyU.top.value.copy(water); skyU.bottom.value.copy(water);
      scene.fog.color.copy(water);
      scene.fog.near = 2; scene.fog.far = lerp(60, 85, depth);
      sun.intensity = 1.1 * (1 - depth) + 0.15;
      hemi.intensity = 0.75 - depth * 0.3;
      amb.intensity = 0.35 + depth * 0.25;
      rayMat.opacity = 0.07 * (1 - depth * 0.8);
      sunDisc.visible = sunGlow.visible = false;
    } else {
      skyU.top.value.setHex(0x46b3ee); skyU.bottom.value.setHex(0xd2f1fb);
      scene.fog.color.setHex(0xcdeefb); scene.fog.near = 60; scene.fog.far = 300;
      sun.intensity = 1.8; hemi.intensity = 0.95; amb.intensity = 0.2; rayMat.opacity = 0;
      sunDisc.visible = sunGlow.visible = true;
    }
    if (audio) { audio.muffle(under); audio.levels(0, under ? 0.15 : 0.35, 0); }
    sky.position.copy(camera.position);
    sunDisc.position.copy(camera.position).add(V(220, 260, -300));
    sunGlow.position.copy(sunDisc.position);
    sun.position.copy(look).add(V(30, 60, 20));
    sun.target.position.copy(look);

    // ---- particles
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      p.v.y -= p.gravity * dt;
      p.m.position.addScaledVector(p.v, dt);
      if (p.grow) p.m.scale.multiplyScalar(1 + dt * p.grow * 0.5);
      if (p.floor !== null && p.m.position.y < p.floor) { p.m.position.y = p.floor; p.v.set(0, 0, 0); }
      if (p.bubble && p.m.position.y > waveY(p.m.position.x, p.m.position.z, wavesT)) p.life = Math.min(p.life, 0.05);   // bubbles pop at the surface
      p.m.material.opacity = (p.glow ? 1 : p.opacity) * Math.max(0, p.life / p.max);
      if (p.life <= 0) { p.m.removeFromParent(); parts.splice(i, 1); }
    }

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

if (CW.DEEP) {
  CW.playIntro = (done, opts) => play(opts || {}, done);
  // For testing: ?introtest=SECONDS starts the story straight away at that moment
  const test = new URLSearchParams(location.search).get("introtest");
  if (test !== null) CW.playIntro(() => {}, { startAt: Number(test) || 0, autostart: true });
}
