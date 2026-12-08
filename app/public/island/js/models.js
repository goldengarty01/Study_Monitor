/* Everything you can see, modelled in code as low-poly meshes: plants, people, buildings, things that
   float, sea animals, and the twelve boats of the ladder. No textures or model files. */
import * as THREE from "three";

// ---------------------------------------------------------------- helpers
const mats = {};
/** Materials that are shared between objects, so a world rebuild must not dispose them. */
export const SHARED = new Set();
export const mat = (color, extra = {}) => {
  const key = color + JSON.stringify(extra);
  if (!mats[key]) { mats[key] = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...extra }); SHARED.add(mats[key]); }
  return mats[key];
};
/** Windows and lamps: dark glass by day, warm light at night (the scene sets emissiveIntensity). */
export const winMat = new THREE.MeshStandardMaterial({ color: 0x35587a, emissive: 0xffd27a, emissiveIntensity: 0, roughness: 0.3, flatShading: true });
export const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe08a, emissiveIntensity: 0.3, flatShading: true });
SHARED.add(winMat).add(lampMat);

/** A small seeded random, so every place looks the same each time you visit. */
export function srand(seed) {
  let x = (seed % 2147483646) + 1;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}
export function hash(str) {
  let h = 2166136261;
  for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Nudge every vertex a little (same position, same nudge, so faces stay joined): the low-poly look. */
export function jitter(geo, amount) {
  const p = geo.attributes.position, v = new THREE.Vector3();
  const rand = (x, k) => { const h = Math.sin(x * k) * 43758.5453; return h - Math.floor(h) - 0.5; };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const seed = v.x * 12.9898 + v.y * 78.233 + v.z * 37.719;
    p.setXYZ(i, v.x + rand(seed, 1) * amount, v.y + rand(seed, 2.3) * amount * 0.5, v.z + rand(seed, 3.7) * amount);
  }
  geo.computeVertexNormals();
  return geo;
}

export function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const box = (w, h, d, color, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), typeof color === "number" ? mat(color) : color, x, y, z);

/** A tapered stick from a to b. */
export function stick(a, b, r1, r2, material, seg = 6) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const m = mesh(new THREE.CylinderGeometry(r2, r1, len, seg), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** A drooping leaf with a centre fold. */
export function leafGeometry(length, width, droop) {
  const pos = [], idx = [], N = 6;
  for (let k = 0; k <= N; k++) {
    const t = k / N, x = t * length, y = -droop * t * t * length;
    const w = width * Math.sin(Math.PI * Math.min(t, 0.96)) * (1 - t * 0.3) + 0.02;
    pos.push(x, y, -w, x, y + 0.06, 0, x, y, w);
  }
  for (let k = 0; k < N; k++) {
    const a = k * 3, b = (k + 1) * 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function textSprite(text, color = "#1b4332", bg = "rgba(255,255,255,0.92)") {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  g.font = "bold 44px Fredoka, sans-serif";
  const w = Math.ceil(g.measureText(text).width) + 48;
  c.width = w;
  c.height = 72;
  g.font = "bold 44px Fredoka, sans-serif";
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(2, 2, w - 4, 68, 34);
  g.fill();
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, w / 2, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(w / 72 * 1.1, 1.1, 1);
  s.renderOrder = 10;
  return s;
}

export function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,248,220,1)");
  grad.addColorStop(0.25, "rgba(255,236,170,0.55)");
  grad.addColorStop(1, "rgba(255,220,150,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------- plants
export function palm(height, lean, rot, leaves = [0x2d9d5c, 0x3fb96b]) {
  const g = new THREE.Group();
  const trunkA = mat(0x9c6b43), trunkB = mat(0x86593a);
  let prev = new THREE.Vector3();
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    const p = V(Math.sin(t * 1.3) * lean * height * 0.45, t * height, 0);
    g.add(stick(prev, p, 0.32 - 0.13 * (t - 1 / 7), 0.32 - 0.13 * t, i % 2 ? trunkA : trunkB));
    prev = p;
  }
  const crown = new THREE.Group();
  crown.position.copy(prev);
  const leafMat = leaves.map(c => mat(c, { side: THREE.DoubleSide }));
  for (let i = 0; i < 9; i++) {
    const leaf = mesh(leafGeometry(3.3 + (i % 3) * 0.45, 0.55, 0.35), leafMat[i % 2]);
    leaf.rotation.set(0, (i / 9) * Math.PI * 2, 0.3 + (i % 2) * 0.25);
    crown.add(leaf);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    crown.add(mesh(new THREE.IcosahedronGeometry(0.22, 0), mat(0x6b4226), Math.cos(a) * 0.3, -0.3, Math.sin(a) * 0.3));
  }
  g.add(crown);
  g.rotation.y = rot;
  return { group: g, crown };
}

export function bananaPlant() {
  const g = new THREE.Group();
  g.add(stick(V(0, 0, 0), V(0, 1.6, 0), 0.18, 0.12, mat(0x7aa95c)));
  for (let i = 0; i < 5; i++) {
    const leaf = mesh(leafGeometry(2.4, 0.7, 0.25), mat(0x6cc551, { side: THREE.DoubleSide }));
    leaf.position.y = 1.5;
    leaf.rotation.set(0, (i / 5) * Math.PI * 2, 0.6);
    g.add(leaf);
  }
  return g;
}

export function bambooGrove() {
  const g = new THREE.Group();
  const stem = mat(0x9ccc65), joint = mat(0x6f9a3c);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.3 + (i % 3) * 0.35, h = 3.6 + (i % 4) * 0.9;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.add(mesh(new THREE.CylinderGeometry(0.11, 0.13, h, 6), stem, x, h / 2, z));
    for (let y = 0.8; y < h; y += 0.9) g.add(mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 6), joint, x, y, z));
    const leaf = mesh(leafGeometry(1.1, 0.18, 0.2), mat(0x7cb342, { side: THREE.DoubleSide }), x, h, z);
    leaf.rotation.y = a;
    g.add(leaf);
  }
  return g;
}

/** A tall, narrow Mediterranean cypress. */
export function cypress(h) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.8, 5), mat(0x6d4c35), 0, 0.4, 0));
  g.add(mesh(jitter(new THREE.ConeGeometry(0.75, h, 7, 2), 0.08), mat(0x2f5d3a), 0, 0.6 + h / 2, 0));
  return g;
}

/** A round shade tree, for parks and squares. */
export function roundTree(h, color = 0x5aa843) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, h * 0.5, 6), mat(0x7a5232), 0, h * 0.25, 0));
  g.add(mesh(jitter(new THREE.IcosahedronGeometry(h * 0.38, 0), 0.12), mat(color), 0, h * 0.62, 0));
  return g;
}

// ---------------------------------------------------------------- camp and village
export function flameGroup(scale = 1) {
  const flame = new THREE.Group();
  flame.add(mesh(new THREE.ConeGeometry(0.42 * scale, 1.1 * scale, 6), mat(0xff7b29, { emissive: 0xff5a00, emissiveIntensity: 0.9 }), 0, 0.65 * scale, 0));
  flame.add(mesh(new THREE.ConeGeometry(0.24 * scale, 0.75 * scale, 6), mat(0xffd23f, { emissive: 0xffc300, emissiveIntensity: 1 }), 0, 0.5 * scale, 0));
  flame.children.forEach(m => { m.castShadow = false; });
  return flame;
}

export function campfire() {
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.add(mesh(jitter(new THREE.DodecahedronGeometry(0.22, 0), 0.05), mat(0x8d8f96), Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75));
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    g.add(stick(V(Math.cos(a) * 0.6, 0.08, Math.sin(a) * 0.6), V(-Math.cos(a) * 0.6, 0.25, -Math.sin(a) * 0.6), 0.09, 0.09, mat(0x6d4c35)));
  }
  const flame = flameGroup();
  g.add(flame);
  const light = new THREE.PointLight(0xff8a3d, 0, 18, 1.6);
  light.position.y = 1.2;
  g.add(light);
  for (const [x, z, r] of [[1.7, -0.6, 0.4], [-1.5, 1.0, -0.6]]) {   // log seats
    const log = mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.3, 7), mat(0x7a5232), x, 0.2, z);
    log.rotation.set(Math.PI / 2, 0, r);
    g.add(log);
  }
  return { group: g, flame, light };
}

export function shelter() {
  const g = new THREE.Group();
  const pole = mat(0x9ccc65);
  g.add(stick(V(-1.2, 0, 0), V(-1.2, 2.1, 0), 0.08, 0.08, pole));
  g.add(stick(V(1.2, 0, 0), V(1.2, 2.1, 0), 0.08, 0.08, pole));
  g.add(stick(V(-1.4, 2.1, 0), V(1.4, 2.1, 0), 0.07, 0.07, pole));
  for (let i = 0; i < 5; i++) {   // a thatched roof of overlapping leaves
    const strip = box(3.1, 0.07, 0.6, i % 2 ? 0x5fae4e : 0x6cc551, 0, 2.0 - i * 0.42, -0.25 - i * 0.38);
    strip.rotation.x = -0.82;
    g.add(strip);
  }
  g.add(box(1.6, 0.12, 1, 0xd8b98a, 0, 0.08, -0.9));   // a sleeping mat
  return g;
}

export function stiltHut(wall, roof) {
  const g = new THREE.Group();
  for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.4, 6), mat(0x7a5232), x, 0.7, z));
  g.add(box(2.8, 0.15, 2.8, 0xa77a4f, 0, 1.45, 0));
  g.add(box(2.2, 1.4, 2.2, wall, 0, 2.2, 0));
  g.add(box(0.6, 0.9, 0.05, 0x5a3d26, 0, 1.98, 1.11));   // door
  g.add(box(0.4, 0.35, 0.05, winMat, 0.75, 2.35, 1.11));
  const r = mesh(new THREE.ConeGeometry(2.3, 1.6, 4), mat(roof), 0, 3.7, 0);
  r.rotation.y = Math.PI / 4;
  g.add(r);
  for (let i = 0; i < 4; i++) g.add(box(0.5, 0.12, 0.25, 0x7a5232, 0, 0.3 + i * 0.3, 1.5 + i * 0.12));   // ladder rungs
  return g;
}

export function person({ shirt = 0xff8c42, shorts = 0x3a86ff, skin = 0xe0a878, hat = true, hammer = false }) {
  const g = new THREE.Group();
  const skinM = mat(skin);
  g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.55, 6), skinM, -0.12, 0.28, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.55, 6), skinM, 0.12, 0.28, 0));
  g.add(box(0.42, 0.25, 0.26, shorts, 0, 0.62, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.55, 7), mat(shirt), 0, 1.0, 0));
  g.add(mesh(new THREE.IcosahedronGeometry(0.2, 1), skinM, 0, 1.45, 0));
  for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.03, 6, 5), mat(0x1d1d1d), s * 0.07, 1.48, 0.18));   // eyes
  g.add(box(0.1, 0.02, 0.02, 0x9b4a3a, 0, 1.38, 0.19));   // a smile
  if (hat) {
    const h = new THREE.Group();
    h.add(mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.03, 10), mat(0xf2cc60), 0, 0, 0));
    h.add(mesh(new THREE.ConeGeometry(0.2, 0.22, 10), mat(0xe9b949), 0, 0.12, 0));
    h.add(mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.05, 10), mat(0xd1495b), 0, 0.04, 0));
    h.position.y = 1.58;
    g.add(h);
  } else {
    g.add(mesh(new THREE.IcosahedronGeometry(0.21, 0), mat(0x2b1d14), 0, 1.55, -0.03));   // hair
  }
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), skinM, 0, -0.25, 0));
  armR.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), skinM, 0, -0.25, 0));
  if (hammer) armR.add(box(0.08, 0.32, 0.08, 0x6d4c35, 0, -0.55, 0.05));
  armL.position.set(-0.27, 1.2, 0);
  armR.position.set(0.27, 1.2, 0);
  g.add(armL, armR);
  return { group: g, armR, armL };
}

/** A wooden jetty from a (on the beach) to b (in the water). */
export function dock(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a).setY(0), len = dir.length();
  const g = new THREE.Group();
  for (let k = 0; k < len / 0.5; k++) g.add(box(0.42, 0.1, 2.2, k % 2 ? 0xa77a4f : 0x9b6f45, k * 0.5, 0.55, 0));
  for (let k = 0; k < len; k += 2.5) for (const z of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.6, 6), mat(0x6d4c35), k, -0.6, z));
  g.position.set(a.x, 0, a.z);
  g.rotation.y = Math.atan2(-dir.z, dir.x);
  return g;
}

export function canoe() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CapsuleGeometry(0.28, 2.6, 4, 8).rotateZ(Math.PI / 2).scale(1, 0.55, 0.7), mat(0xc0582f)));
  g.add(mesh(new THREE.CapsuleGeometry(0.1, 1.6, 3, 6).rotateZ(Math.PI / 2), mat(0x8d6346), 0, 0, 1.2));   // outrigger
  for (const x of [-0.5, 0.5]) g.add(stick(V(x, 0.15, 0), V(x, 0.05, 1.2), 0.04, 0.04, mat(0x8d6346)));
  return g;
}

// ---------------------------------------------------------------- town buildings
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];

/** A building of the given kind; `rad` is roughly how much ground it covers. */
export function building(kind, r) {
  const g = new THREE.Group();
  let rad = 2;
  const windows = (w, d, h, y0, rows = 1) => {
    for (let row = 0; row < rows; row++) {
      for (const sx of [-0.28, 0.28]) g.add(box(w * 0.18, h * 0.2, 0.05, winMat, sx * w, y0 + row * h * 0.42, d / 2 + 0.01));
    }
  };
  if (kind === "hut") {
    g.add(stiltHut(pick(r, [0xe9d8b4, 0xf2c6a0, 0xdcc49a]), pick(r, [0x6cc551, 0x5fae4e, 0x7cb342])));
    rad = 2.2;
  } else if (kind === "house" || kind === "pastel" || kind === "med") {
    const w = 2.2 + r() * 1.2, d = 2 + r() * 1, h = 1.8 + r() * 1.3;
    const wall = kind === "pastel" ? pick(r, [0xffafcc, 0xffe66d, 0x9be7c4, 0xcdb4db, 0x8ecae6, 0xffc8a2])
      : kind === "med" ? pick(r, [0xffffff, 0xf7f1e3, 0xf3e5c7]) : pick(r, [0xffffff, 0xf6e3c4, 0xffd6a5, 0xcde7f0, 0xe9edc9]);
    const roof = kind === "pastel" ? pick(r, [0xffffff, 0xd1495b]) : kind === "med" ? pick(r, [0xc8643b, 0xb5552e]) : pick(r, [0xd1495b, 0x2a9d8f, 0x8d5524, 0x3d5a80]);
    g.add(box(w, h, d, wall, 0, h / 2, 0));
    const rf = mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, kind === "med" ? 0.7 : 1.2, 4), mat(roof), 0, h + (kind === "med" ? 0.35 : 0.6), 0);
    rf.rotation.y = Math.PI / 4;
    rf.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    g.add(rf);
    g.add(box(0.5, 0.95, 0.05, kind === "med" ? 0x2a6fdb : 0x6d4c35, 0, 0.48, d / 2 + 0.01));
    windows(w, d, h, h * 0.62);
    rad = Math.max(w, d) * 0.8;
  } else if (kind === "cube") {
    const w = 2.4 + r() * 1.6, d = 2.2 + r() * 1.2, h = 1.8 + r() * 1.8, wall = pick(r, [0xffffff, 0xf3e3c3, 0xe8d3a9, 0xf7efe0]);
    g.add(box(w, h, d, wall, 0, h / 2, 0));
    g.add(box(w + 0.1, 0.25, d + 0.1, wall, 0, h + 0.05, 0));   // parapet
    if (r() < 0.3) g.add(mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.32, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff), 0, h + 0.15, 0));
    g.add(box(0.5, 1, 0.05, 0x8b5e3c, 0, 0.5, d / 2 + 0.01));
    windows(w, d, h, h * 0.65);
    rad = Math.max(w, d) * 0.8;
  } else if (kind === "tower") {
    const w = 3 + r() * 2.5, d = 3 + r() * 2, h = 6 + r() * 12, wall = pick(r, [0xdfe7ee, 0x9fb8cc, 0xe9d8b4, 0xc9d6df, 0xb7c9d6]);
    g.add(box(w + 1, 0.3, d + 1, 0xb9bec4, 0, 0.15, 0));   // plaza slab
    g.add(box(w, h, d, wall, 0, h / 2 + 0.3, 0));
    for (let y = 1.4; y < h - 0.4; y += 1.3) g.add(box(w + 0.06, 0.42, d + 0.06, winMat, 0, y + 0.3, 0));   // window bands
    g.add(box(w * 0.4, 0.8, d * 0.4, 0x8d99a6, 0, h + 0.7, 0));
    rad = Math.max(w, d) * 0.85 + 0.5;
  }
  return { obj: g, rad };
}

export function lighthouse() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const r0 = 1.1 - i * 0.12, r1 = 1.1 - (i + 1) * 0.12;
    g.add(mesh(new THREE.CylinderGeometry(r1, r0, 1.5, 10), mat(i % 2 ? 0xd1495b : 0xffffff), 0, 0.75 + i * 1.5, 0));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.15, 10), mat(0x2b2d42), 0, 7.6, 0));
  const lamp = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.8, 8), lampMat, 0, 8.1, 0);
  lamp.castShadow = false;
  g.add(lamp);
  g.add(mesh(new THREE.ConeGeometry(0.6, 0.6, 10), mat(0x2b2d42), 0, 8.8, 0));
  return g;
}

export function crane(color = 0xffb703) {
  const g = new THREE.Group();
  for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) g.add(box(0.2, 9, 0.2, color, x, 4.5, z));
  for (let y = 1.5; y < 9; y += 2) g.add(box(1.6, 0.12, 1.6, color, 0, y, 0));
  g.add(box(1.8, 1.2, 1.8, color, 0, 9.4, 0));
  g.add(box(9, 0.4, 0.5, color, 3, 10.1, 0));   // jib, reaching over the water
  g.add(box(1.4, 1, 1, 0x555b6e, -2, 9.8, 0));   // counterweight
  g.add(stick(V(6.5, 9.9, 0), V(6.5, 4, 0), 0.03, 0.03, mat(0x333333)));
  g.add(box(0.6, 0.4, 0.6, 0x333333, 6.5, 3.8, 0));
  return g;
}

export function containerStack(r) {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const c = pick(r, [0xd1495b, 0x2a6fdb, 0x2a9d8f, 0xffb703, 0xf77f00, 0x6c757d]);
    g.add(box(2.4, 1, 1, c, (i % 2) * 2.5, 0.5 + Math.floor(i / 4) * 1, Math.floor(i / 2) % 2 * 1.1));
  }
  return g;
}

/** A small stone fort tower for desert harbours. */
export function fort() {
  const g = new THREE.Group();
  g.add(mesh(jitter(new THREE.CylinderGeometry(1.8, 2.1, 4.5, 9), 0.08), mat(0xd9b98a), 0, 2.25, 0));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    g.add(box(0.5, 0.6, 0.5, 0xd9b98a, Math.cos(a) * 1.7, 4.8, Math.sin(a) * 1.7));
  }
  g.add(box(0.7, 1.2, 0.05, 0x6d4c35, 0, 0.6, 2.05));
  return g;
}

// ---------------------------------------------------------------- mission 1: things on the beach
export function makeBeachProp(id) {
  const g = new THREE.Group();
  switch (id) {
    case "cardboard":
      g.add(box(1.1, 0.06, 0.8, 0xc49a6c, 0, 0.03, 0));
      g.add(box(0.6, 0.45, 0.5, 0xb58552, 0.6, 0.22, 0.3));
      break;
    case "bottles":
      for (let i = 0; i < 4; i++) {
        const b = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 7), mat(i % 2 ? 0x8ecae6 : 0xe0f4ff), (i - 1.5) * 0.3, 0.11, (i % 2) * 0.2);
        b.rotation.z = Math.PI / 2;
        b.rotation.y = i * 0.5;
        g.add(b);
      }
      break;
    case "bamboo":
      for (let i = 0; i < 2; i++) {
        const b = mesh(new THREE.CylinderGeometry(0.1, 0.11, 3, 6), mat(0x9ccc65), 0, 0.1, i * 0.25);
        b.rotation.z = Math.PI / 2;
        g.add(b);
      }
      break;
    case "leaves":
      for (let i = 0; i < 3; i++) {
        const l = mesh(leafGeometry(1.8, 0.5, 0.02), mat(0x6cc551, { side: THREE.DoubleSide }), -0.8, 0.05 + i * 0.04, (i - 1) * 0.35);
        l.rotation.y = (i - 1) * 0.3;
        g.add(l);
      }
      break;
    case "rope":
      for (let i = 0; i < 3; i++) {
        const r = mesh(new THREE.TorusGeometry(0.32 - i * 0.07, 0.06, 5, 12), mat(0xa77a4f), 0, 0.06 + i * 0.07, 0);
        r.rotation.x = Math.PI / 2;
        g.add(r);
      }
      break;
    case "sap":
      g.add(mesh(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0x7a5230, { side: THREE.DoubleSide }), 0, 0.3, 0));
      g.add(mesh(new THREE.CircleGeometry(0.27, 8).rotateX(-Math.PI / 2), mat(0xf4a300, { emissive: 0x7a4a00, emissiveIntensity: 0.3 }), 0, 0.26, 0));
      break;
    case "oar": {
      const o = new THREE.Group();
      o.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), mat(0xb08355), 0, 0, 0));
      o.add(box(0.28, 0.6, 0.05, 0xb08355, 0, -1.2, 0));
      o.rotation.z = Math.PI / 2;
      o.position.y = 0.08;
      g.add(o);
      break;
    }
    case "supplies":
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.IcosahedronGeometry(0.22, 0), mat(0x6b4226), (i % 2) * 0.4, 0.2 + Math.floor(i / 2) * 0.3, (i % 2 ? 0.1 : -0.15)));
      g.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 8), mat(0x8b5e3c), -0.55, 0.28, 0.1));
      break;
  }
  return g;
}

// ---------------------------------------------------------------- at sea: things that float
export function makeFloater(kind) {
  const g = new THREE.Group();
  const log = (x, z, len, r) => { const l = mesh(new THREE.CylinderGeometry(r, r * 1.1, len, 7), mat(0x9b7653), x, 0, z); l.rotation.z = Math.PI / 2; return l; };
  switch (kind) {
    case "logs":
      for (let i = 0; i < 3; i++) g.add(log(0, (i - 1) * 0.45, 2.6, 0.2));
      break;
    case "fishing":
      g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(0xe63946), 0, 0.05, 0));   // a bobber
      g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff), 0, 0.06, 0));
      g.add(stick(V(-0.3, 0, 0), V(-1.8, 0.05, 0.3), 0.03, 0.02, mat(0x8d6346)));
      break;
    case "net":
      g.add(mesh(jitter(new THREE.IcosahedronGeometry(0.7, 0), 0.15).scale(1.4, 0.35, 1), mat(0x2e6f40), 0, 0, 0));
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.SphereGeometry(0.12, 6, 5), mat(0xffb703), Math.cos(i * 1.6) * 0.9, 0.1, Math.sin(i * 1.6) * 0.6));
      break;
    case "bottle": {
      const b = mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.6, 8), mat(0x4caf50, { transparent: true, opacity: 0.85 }), 0, 0.05, 0);
      b.rotation.z = Math.PI / 2 - 0.3;
      g.add(b);
      g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.15, 6), mat(0x8b5e3c), 0.38, 0.17, 0));   // cork
      break;
    }
    case "tarp":
      g.add(box(1.1, 0.7, 0.9, 0xb58552, 0, 0.15, 0));
      g.add(box(1.15, 0.1, 0.95, 0x2a6fdb, 0, 0.55, 0));
      break;
    case "crate":
      g.add(box(1.1, 0.9, 1.1, 0xb58552, 0, 0.2, 0));
      for (const y of [-0.15, 0.55]) g.add(box(1.14, 0.12, 1.14, 0x8b5e3c, 0, y, 0));
      break;
    case "barrel":
      g.add(mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 10).rotateZ(Math.PI / 2), mat(0x9b6f45), 0, 0.1, 0));
      for (const x of [-0.35, 0.35]) g.add(mesh(new THREE.TorusGeometry(0.46, 0.04, 4, 12).rotateY(Math.PI / 2), mat(0x555b6e), x, 0.1, 0));
      break;
    case "buoy":
      g.add(mesh(new THREE.SphereGeometry(0.5, 10, 8), mat(0xf77f00), 0, 0.15, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6), mat(0xffffff), 0, 0.9, 0));
      g.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), lampMat, 0, 1.6, 0));
      break;
    case "chest":
      g.add(box(1.1, 0.6, 0.7, 0x7a4b2a, 0, 0.15, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), mat(0x7a4b2a), 0, 0.45, 0));
      g.add(box(1.14, 0.1, 0.74, 0xffd23f, 0, 0.42, 0));
      g.add(box(0.15, 0.2, 0.05, 0xffd23f, 0, 0.35, 0.37));
      break;
    case "amphora":
      g.add(mesh(new THREE.LatheGeometry([[0, 0], [0.25, 0.05], [0.42, 0.45], [0.35, 0.85], [0.14, 1.05], [0.16, 1.3], [0, 1.3]].map(([x, y]) => new THREE.Vector2(x, y)), 10).rotateZ(1.2), mat(0xc8643b), 0, 0, 0));
      break;
    case "sack":
      g.add(mesh(jitter(new THREE.IcosahedronGeometry(0.55, 1), 0.1).scale(1, 0.75, 0.8), mat(0xc8b48a), 0, 0.1, 0));
      g.add(mesh(new THREE.ConeGeometry(0.18, 0.4, 6), mat(0xc8b48a), 0, 0.6, 0));
      break;
  }
  return g;
}

// ---------------------------------------------------------------- sea animals
export function makeAnimal(kind) {
  const g = new THREE.Group();
  const parts = [];
  if (kind === "dolphin") {
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Group();
      d.add(mesh(new THREE.CapsuleGeometry(0.32, 1.6, 4, 8).rotateZ(Math.PI / 2), mat(0x7d8fa3)));
      d.add(mesh(new THREE.ConeGeometry(0.12, 0.5, 4).rotateZ(Math.PI / 2), mat(0x7d8fa3), 1.3, -0.05, 0));   // beak
      d.add(mesh(new THREE.ConeGeometry(0.16, 0.5, 4), mat(0x6b7c90), 0, 0.42, 0));   // dorsal fin
      d.add(mesh(new THREE.BoxGeometry(0.2, 0.06, 0.9), mat(0x6b7c90), -1.2, 0, 0));   // tail flukes
      d.position.z = i * 1.6;
      g.add(d);
      parts.push(d);
    }
  } else if (kind === "whale") {
    const w = new THREE.Group();
    w.add(mesh(new THREE.CapsuleGeometry(1.4, 6, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.8, 1), mat(0x3d4f63)));
    w.add(mesh(new THREE.BoxGeometry(0.4, 0.15, 3), mat(0x2f3e4f), -4.4, 0.3, 0));   // flukes
    w.add(mesh(new THREE.ConeGeometry(0.3, 0.7, 4), mat(0x2f3e4f), -1.2, 1.2, 0));
    g.add(w);
    parts.push(w);
  } else if (kind === "turtle") {
    const t = new THREE.Group();
    t.add(mesh(new THREE.SphereGeometry(0.7, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.2, 0.6, 1), mat(0x6a8f3a)));
    t.add(mesh(new THREE.SphereGeometry(0.22, 7, 5), mat(0x9bb56a), 0.95, 0.05, 0));
    for (const [x, z] of [[0.4, 0.7], [0.4, -0.7], [-0.5, 0.55], [-0.5, -0.55]]) t.add(mesh(new THREE.BoxGeometry(0.45, 0.06, 0.22), mat(0x9bb56a), x, 0.02, z));
    g.add(t);
    parts.push(t);
  } else if (kind === "fish") {
    for (let i = 0; i < 6; i++) {
      const f = mesh(new THREE.ConeGeometry(0.16, 0.6, 5).rotateZ(-Math.PI / 2), mat(i % 2 ? 0x4cc9f0 : 0xb8e0f6));
      f.position.set((i % 3) * 0.9, 0, Math.floor(i / 3) * 0.8);
      g.add(f);
      parts.push(f);
    }
  }
  return { group: g, parts };
}

// ---------------------------------------------------------------- boats
/** The wrecked boat of mission 1, with every repair part, plus the finds of mission 2 that ride in her. */
export function buildBoat() {
  const boat = new THREE.Group();
  const geo = new THREE.BoxGeometry(5.2, 1, 1.9, 12, 3, 4);
  const p = geo.attributes.position, v = new THREE.Vector3();
  const shape = (x, y, z) => {
    const nx = x / 2.6;
    return [x, y + (y < 0 ? nx * nx * 0.35 : 0) + Math.max(0, nx) ** 2 * 0.35, z * (1 - nx * nx * 0.78) * (y < 0 ? 0.65 : 1)];
  };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    p.setXYZ(i, ...shape(v.x, v.y, v.z));
  }
  geo.computeVertexNormals();
  const hullOld = mat(0x9b8a78), hullNew = mat(0xb5703c, { roughness: 0.45 });
  const hull = mesh(geo, hullOld);
  boat.add(hull);
  boat.add(box(4.2, 0.05, 1.3, 0x7a6555, 0, 0.5, 0));   // floorboards
  const plank = mat(0x6e5a48);
  for (const side of [-1, 1]) {
    for (const y of [-0.05, 0.2]) {
      for (let k = -4; k < 4; k++) {
        const x = k * 0.6 + 0.3, [ax, ay, az] = shape(x - 0.3, y, side * 0.95), [bx, by, bz] = shape(x + 0.3, y, side * 0.95);
        boat.add(stick(V(ax, ay, az * 1.02), V(bx, by, bz * 1.02), 0.018, 0.018, plank, 4));
      }
    }
    for (let k = -5; k < 5; k++) {
      const x = k * 0.5 + 0.25, [ax, ay, az] = shape(x - 0.25, 0.5, side * 0.95), [bx, by, bz] = shape(x + 0.25, 0.5, side * 0.95);
      boat.add(stick(V(ax, ay + 0.02, az), V(bx, by + 0.02, bz), 0.05, 0.05, mat(0xc9a27a), 5));   // gunwale
    }
  }
  for (const x of [-0.9, 1.2]) boat.add(box(0.35, 0.08, 1.6, 0xa88566, x, 0.62, 0));   // thwarts
  const hole = box(0.6, 0.45, 0.06, 0x2b2018, 0.6, 0.05, 0.86);
  hole.rotation.y = -0.1;
  const cracks = new THREE.Group();
  for (const [x, y] of [[-1.4, 0.25], [-0.4, -0.1], [1.6, 0.2]]) cracks.add(box(0.9, 0.04, 0.04, 0x2b2018, x, y, 0.84));
  for (const [x, y] of [[-1.0, 0.1], [1.0, -0.05]]) cracks.add(box(0.9, 0.04, 0.04, 0x2b2018, x, y, -0.84));
  boat.add(hole, cracks);

  const parts = {};
  parts.cardboard = box(0.8, 0.6, 0.05, 0xc49a6c, 0.6, 0.05, 0.92);
  parts.bottles = new THREE.Group();
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 7), mat(i % 2 ? 0x8ecae6 : 0xe0f4ff), -1 + i * 0.9, 0.05, side * 1.04);
    b.rotation.z = Math.PI / 2;
    parts.bottles.add(b);
  }
  parts.bamboo = new THREE.Group();
  parts.bamboo.add(mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.6, 6), mat(0x9ccc65), 0.5, 2.25, 0));
  parts.bamboo.add(stick(V(0.5, 0.9, 0), V(-1.7, 0.95, 0), 0.05, 0.05, mat(0x9ccc65)));   // boom
  const sailShape = new THREE.Shape([new THREE.Vector2(0.45, 0.95), new THREE.Vector2(0.45, 3.9), new THREE.Vector2(-1.65, 1.0)]);
  parts.leaves = new THREE.Group();
  parts.leaves.add(mesh(new THREE.ShapeGeometry(sailShape), mat(0x6cc551, { side: THREE.DoubleSide })));
  for (let i = 0; i < 4; i++) parts.leaves.add(stick(V(0.45, 1.3 + i * 0.6, 0.01), V(-1.2 + i * 0.3, 1.05 + i * 0.1, 0.01), 0.015, 0.015, mat(0x3f8f35)));
  parts.rope = new THREE.Group();
  for (const end of [[2.7, 0.75, 0], [-2.6, 0.6, 0], [0.5, 0.55, 0.9], [0.5, 0.55, -0.9]]) parts.rope.add(stick(V(0.5, 4.0, 0), V(...end), 0.02, 0.02, mat(0xa77a4f)));
  const flag = mesh(new THREE.PlaneGeometry(0.5, 0.3), mat(0xff7b54, { side: THREE.DoubleSide }), 0.25, 4.0, 0);
  parts.rope.add(flag);
  parts.sap = new THREE.Group();   // shown by re-colouring the hull
  parts.oar = new THREE.Group();
  const oar = new THREE.Group();
  oar.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), mat(0xb08355)));
  oar.add(box(0.3, 0.6, 0.05, 0xb08355, 0, -1.3, 0));
  oar.rotation.set(0, 0.2, Math.PI / 2 - 0.2);
  oar.position.set(-2.4, 0.9, 0.3);
  parts.oar.add(oar);
  parts.supplies = new THREE.Group();
  for (let i = 0; i < 4; i++) parts.supplies.add(mesh(new THREE.IcosahedronGeometry(0.2, 0), mat(0x6b4226), -0.9 + (i % 2) * 0.35, 0.7 + Math.floor(i / 2) * 0.25, (i % 2 ? 0.25 : -0.2)));
  parts.supplies.add(mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.5, 8), mat(0x8b5e3c), -1.6, 0.78, 0));
  parts.fishing = new THREE.Group();
  parts.fishing.add(stick(V(-2.2, 0.6, -0.5), V(-3.6, 2.2, -1.4), 0.03, 0.02, mat(0x8d6346)));
  parts.fishing.add(mesh(new THREE.ConeGeometry(0.12, 0.45, 5).rotateZ(Math.PI), mat(0x4cc9f0), 1.6, 1.0, 0.75), mesh(new THREE.ConeGeometry(0.12, 0.45, 5).rotateZ(Math.PI), mat(0xffb703), 1.75, 1.0, 0.75));
  parts.rain = new THREE.Group();
  for (const x of [1.6, 1.9]) parts.rain.add(mesh(new THREE.SphereGeometry(0.2, 7, 6).scale(1, 1.3, 1), mat(0x8b5e3c), x, 0.75, -0.4));   // water skins
  parts.bottle = mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.45, 8), mat(0x4caf50, { transparent: true, opacity: 0.85 }), 1.2, 0.88, 0.3);
  for (const id in parts) { parts[id].visible = false; boat.add(parts[id]); }
  boat.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { boat, hull, hullOld, hullNew, hole, cracks, parts, flag };
}

/** The raft of mission 2: grows behind the boat, gets its mast and tarp sail on the atoll. */
export function buildRaft() {
  const raft = new THREE.Group();
  const parts = { logs1: new THREE.Group(), logs2: new THREE.Group(), net: new THREE.Group(), tarp: new THREE.Group(), rig: new THREE.Group() };
  const log = (z, color) => { const l = mesh(new THREE.CylinderGeometry(0.22, 0.24, 3.8, 7), mat(color), 0, 0, z); l.rotation.z = Math.PI / 2; return l; };
  for (let i = 0; i < 4; i++) parts.logs1.add(log(-0.25 - i * 0.46, i % 2 ? 0x9b7653 : 0xa98563));
  for (let i = 0; i < 4; i++) parts.logs2.add(log(0.21 + i * 0.46, i % 2 ? 0xa98563 : 0x9b7653));
  for (const x of [-1.4, 0, 1.4]) parts.net.add(box(0.1, 0.06, 3.9, 0x2e6f40, x, 0.22, 0));
  parts.net.add(box(3.6, 0.04, 0.08, 0x2e6f40, 0, 0.23, 0));
  parts.tarp.add(box(1.0, 0.25, 0.6, 0x2a6fdb, -0.9, 0.35, 0));
  parts.rig.add(mesh(new THREE.CylinderGeometry(0.08, 0.09, 4.2, 6), mat(0x8d6346), 0.3, 2.3, 0));   // mast
  parts.rig.add(stick(V(0.3, 4.1, -1.6), V(0.3, 4.1, 1.6), 0.04, 0.04, mat(0x8d6346)));   // yard
  const sail = new THREE.Group();
  sail.add(mesh(new THREE.PlaneGeometry(3.2, 3.0), mat(0x2a6fdb, { side: THREE.DoubleSide }), 0, 0, 0));
  sail.add(mesh(new THREE.PlaneGeometry(3.2, 0.4), mat(0xffd23f, { side: THREE.DoubleSide }), 0.01, 0.6, 0.0));
  sail.rotation.y = Math.PI / 2;
  sail.position.set(0.45, 2.55, 0);
  parts.rig.add(sail);
  for (const id in parts) { parts[id].visible = false; raft.add(parts[id]); }
  raft.visible = false;
  raft.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { raft, parts, sail };
}

/** A hull: a box bent into a boat shape (bow rises and narrows, the bottom curves). */
function hullGeometry(L, W, H, taper = 0.78, bowLift = 0.35) {
  const geo = new THREE.BoxGeometry(L, H, W, 16, 3, 4);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const nx = v.x / (L / 2), t = nx > 0 ? nx * nx * taper : nx * nx * taper * 0.4;
    p.setXYZ(i, v.x, v.y + (v.y < 0 ? nx * nx * H * 0.3 : 0) + Math.max(0, nx) ** 2 * H * bowLift, v.z * (1 - t) * (v.y < 0 ? 0.7 : 1));
  }
  geo.computeVertexNormals();
  return geo;
}

// Size and look of every boat from the outrigger canoe up (index = place in the ladder)
const SHIPS = {
  3: { L: 5.2, W: 0.9, H: 0.6, hull: 0xc0582f, deck: 0x8d6346, canoe: true },
  4: { L: 7.5, W: 2.4, H: 1.3, hull: 0xf4f1ea, deck: 0xc9a27a, stripe: 0x1d4e89, masts: [{ x: 0.7, h: 8, sail: "sloop" }], decks: [{ x: -0.9, l: 2.4, w: 1.6, h: 0.7, c: 0xf4f1ea }] },
  5: { L: 9, W: 3, H: 1.7, hull: 0x2a6fdb, deck: 0xd9d9d9, stripe: 0xffffff, decks: [{ x: -1.8, l: 2.6, w: 2.2, h: 1.9, c: 0xffffff, win: true }], masts: [{ x: 2.2, h: 5, boom: true }], nets: true },
  6: { L: 13, W: 3.4, H: 1.8, hull: 0x5a3d26, deck: 0xc9a27a, stripe: 0xe9c46a, masts: [{ x: 2.6, h: 10, sail: "gaff" }, { x: -2.2, h: 11.5, sail: "gaff" }], bowsprit: true },
  7: { L: 12, W: 3.2, H: 1.8, hull: 0x1f2d3d, deck: 0xc9a27a, stripe: 0xe63946, decks: [{ x: -1.3, l: 4.5, w: 2.4, h: 1.6, c: 0xf4f1ea, win: true }], funnels: [{ x: 0.5, h: 3.4, r: 0.45, c: 0xe63946, top: 0x1b1b1b }], masts: [{ x: 3.8, h: 4 }] },
  8: { L: 17, W: 4.2, H: 2.2, hull: 0xffffff, deck: 0xc9a27a, stripe: 0x1d3557, taper: 0.85, bowLift: 0.2, decks: [{ x: -1, l: 9, w: 3.4, h: 1.6, c: 0xffffff, win: true }, { x: -1.8, l: 5.5, w: 2.8, h: 1.3, c: 0xffffff, win: true }], arch: true },
  9: { L: 26, W: 7, H: 3.2, hull: 0x1d4e89, deck: 0xbfc7cf, stripe: 0xffffff, taper: 0.6, bowLift: 0.15, decks: [{ x: -1, l: 20, w: 6.4, h: 2, c: 0xffffff, win: true }, { x: -1.5, l: 16, w: 6, h: 2, c: 0xffffff, win: true }, { x: -3, l: 8, w: 5, h: 1.8, c: 0xffffff, win: true }], funnels: [{ x: -6, h: 3, r: 1.1, c: 0x1d4e89, top: 0xffffff }], lifeboats: 5 },
  10: { L: 38, W: 6.5, H: 4, hull: 0x1b1b1b, deck: 0xc9a27a, stripe: 0xd1495b, taper: 0.6, bowLift: 0.15, decks: [{ x: 0, l: 28, w: 5.8, h: 2.2, c: 0xffffff, win: true }, { x: 0, l: 20, w: 5, h: 2, c: 0xffffff, win: true }], funnels: [9, 3, -3, -9].map(x => ({ x, h: 6, r: 0.9, c: 0xe76f51, top: 0x1b1b1b })), masts: [{ x: 16, h: 10 }, { x: -16, h: 9 }], lifeboats: 6 },
  12: { L: 34, W: 7, H: 4, hull: 0xd1495b, deck: 0xbfc7cf, stripe: 0xffffff, taper: 0.6, bowLift: 0.25, decks: [{ x: -2, l: 22, w: 6.4, h: 2.2, c: 0xffffff, win: true }, { x: -3, l: 16, w: 5.8, h: 2, c: 0xffffff, win: true }, { x: -4, l: 9, w: 5, h: 1.8, c: 0xffffff, win: true }], funnels: [{ x: -9, h: 3.5, r: 1.2, c: 0xffffff, top: 0xd1495b }], masts: [{ x: -14.5, h: 7 }], heli: true, lifeboats: 4 },
  13: { L: 56, W: 11, H: 5, hull: 0x1d3557, deck: 0x8ecae6, stripe: 0xffd23f, taper: 0.55, bowLift: 0.12, decks: [0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ x: -2 - i * 0.8, l: 50 - i * 3.6, w: 10.6 - i * 0.45, h: 1.8, c: 0xffffff, win: true })), funnels: [{ x: -20, h: 4.5, r: 2.2, c: 0xffd23f, top: 0x1d3557 }], pool: true, wheel: true, jungle: true, lifeboats: 10 },
  11: { L: 46, W: 9, H: 4.4, hull: 0xf7f7f7, deck: 0x8ecae6, stripe: 0x1d3557, taper: 0.55, bowLift: 0.12, decks: [0, 1, 2, 3, 4, 5].map(i => ({ x: -2 - i * 0.8, l: 40 - i * 3.5, w: 8.6 - i * 0.4, h: 1.8, c: 0xffffff, win: true })), funnels: [{ x: -15, h: 4, r: 1.8, c: 0xe63946, top: 0xffffff }], pool: true, lifeboats: 8 },
};

/**
 * A boat from the ladder, bow pointing along +x, waterline at y = 0.
 * Returns { group, len, helm (where the captain stands), sails (they flutter), smoke (funnel tops) }.
 */
export function buildShip(tier) {
  if (tier <= 2) {   // the raft, finished
    const r = buildRaft();
    for (const id in r.parts) r.parts[id].visible = id !== "tarp";
    r.raft.visible = true;
    const g = new THREE.Group();
    g.add(r.raft);
    r.raft.position.y = 0.05;
    return { group: g, len: 4.5, width: 4, draft: 0.3, height: 0.5, helm: V(-1.2, 0.3, -0.6), sails: [r.sail], smoke: [] };
  }
  const S = SHIPS[Math.min(tier, 13)], g = new THREE.Group(), sails = [], smoke = [];
  const { L, W, H } = S, yc = H * 0.12, deckY = yc + H / 2;
  g.add(mesh(hullGeometry(L, W, H, S.taper, S.bowLift), mat(S.hull)));
  g.children[0].position.y = yc;
  if (S.stripe) {   // a coloured line along the hull
    const st = mesh(hullGeometry(L * 1.005, W * 1.01, H * 0.14, S.taper, S.bowLift * 0.6), mat(S.stripe));
    st.position.y = deckY - H * 0.18;
    g.add(st);
  }
  g.add(box(L * 0.82, 0.08, W * 0.78, S.deck, -L * 0.03, deckY, 0));
  let top = deckY, helm = V(-L * 0.28, deckY, 0);
  if (S.canoe) {
    g.add(mesh(new THREE.CapsuleGeometry(0.16, L * 0.6, 3, 6).rotateZ(Math.PI / 2), mat(0x8d6346), 0, 0.05, 1.7));
    for (const x of [-1, 1]) g.add(stick(V(x, deckY, 0), V(x, 0.15, 1.7), 0.05, 0.05, mat(0x8d6346)));
    g.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.6, 6), mat(0x8d6346), 0.3, deckY + 1.8, 0));
    const claw = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0.3, deckY + 0.3), new THREE.Vector2(1.9, deckY + 4.3), new THREE.Vector2(-1.5, deckY + 3.7)])), mat(0xd9b26f, { side: THREE.DoubleSide }));
    g.add(claw);
    sails.push(claw);
    helm = V(-1.6, deckY - 0.2, 0);
  }
  for (const d of S.decks || []) {   // superstructure, deck by deck
    g.add(box(d.l, d.h, d.w, d.c, d.x, top + d.h / 2, 0));
    if (d.win) for (const z of [-1, 1]) g.add(box(d.l * 0.92, d.h * 0.32, 0.06, winMat, d.x, top + d.h * 0.55, z * (d.w / 2 + 0.02)));
    if (d.win) g.add(box(0.06, d.h * 0.32, d.w * 0.8, winMat, d.x + d.l / 2 + 0.02, top + d.h * 0.55, 0));
    top += d.h;
  }
  if (S.decks && L > 10) { const d = S.decks[S.decks.length - 1]; helm = V(d.x + d.l * 0.32, top, 0); }   // on the bridge, top deck
  for (const f of S.funnels || []) {
    g.add(mesh(new THREE.CylinderGeometry(f.r, f.r * 1.08, f.h, 12), mat(f.c), f.x, top + f.h / 2, 0));
    g.add(mesh(new THREE.CylinderGeometry(f.r * 1.02, f.r * 1.02, f.h * 0.2, 12), mat(f.top), f.x, top + f.h * 0.9, 0));
    smoke.push(V(f.x, top + f.h + 0.2, 0));
  }
  for (const m of S.masts || []) {
    // A mast stands on the highest deck under it, or on the main deck
    let base = deckY, y0 = deckY;
    for (const d of S.decks || []) { if (Math.abs(m.x - d.x) <= d.l / 2) base = y0 + d.h; y0 += d.h; }
    g.add(mesh(new THREE.CylinderGeometry(0.07 + L * 0.004, 0.1 + L * 0.005, m.h, 6), mat(0x8d6346), m.x, base + m.h / 2, 0));
    if (m.sail === "sloop") {
      const main = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(m.x - 0.1, base + 0.9), new THREE.Vector2(m.x - 0.1, base + m.h - 0.3), new THREE.Vector2(m.x - L * 0.45, base + 0.9)])), mat(0xfaf6ee, { side: THREE.DoubleSide }));
      const jib = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(m.x + 0.15, base + m.h - 0.6), new THREE.Vector2(L / 2 - 0.1, base + 0.5), new THREE.Vector2(m.x + 0.15, base + 0.8)])), mat(0xfaf6ee, { side: THREE.DoubleSide }));
      g.add(main, jib);
      sails.push(main, jib);
      g.add(stick(V(m.x, base + 0.9, 0), V(m.x - L * 0.45, base + 0.9, 0), 0.05, 0.05, mat(0x8d6346)));
    } else if (m.sail === "gaff") {
      const s = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(m.x - 0.15, base + 1.2), new THREE.Vector2(m.x - 0.15, base + m.h * 0.82), new THREE.Vector2(m.x - 3.4, base + m.h * 0.95), new THREE.Vector2(m.x - 3.8, base + 1.2)])), mat(0xf5ecd7, { side: THREE.DoubleSide }));
      const topsail = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(m.x - 0.15, base + m.h * 0.85), new THREE.Vector2(m.x - 0.15, base + m.h - 0.2), new THREE.Vector2(m.x - 2.6, base + m.h * 0.97)])), mat(0xf5ecd7, { side: THREE.DoubleSide }));
      g.add(s, topsail);
      sails.push(s, topsail);
    } else if (m.boom) {
      for (const z of [-1, 1]) g.add(stick(V(m.x, base + m.h * 0.8, 0), V(m.x - 1, base + 1, z * 3), 0.04, 0.04, mat(0x8d6346)));
      g.add(mesh(new THREE.SphereGeometry(0.15, 6, 5), lampMat, m.x, base + m.h + 0.1, 0));
    }
  }
  if (S.bowsprit) {
    g.add(stick(V(L / 2 - 1, deckY + 0.3, 0), V(L / 2 + 2.6, deckY + 1.2, 0), 0.1, 0.06, mat(0x8d6346)));
    const jib = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(2.7, deckY + 9.4), new THREE.Vector2(L / 2 + 2.4, deckY + 1.3), new THREE.Vector2(3.2, deckY + 1.2)])), mat(0xf5ecd7, { side: THREE.DoubleSide }));
    g.add(jib);
    sails.push(jib);
  }
  if (S.nets) for (let i = 0; i < 3; i++) g.add(mesh(jitter(new THREE.IcosahedronGeometry(0.45, 0), 0.1), mat(0x2e6f40), -L * 0.38 + i * 0.5, deckY + 0.3, (i - 1) * 0.6));
  if (S.arch) g.add(mesh(new THREE.TorusGeometry(1.2, 0.12, 5, 10, Math.PI).rotateY(Math.PI / 2), mat(0x1d3557), -1.2, top, 0));
  if (S.lifeboats) {
    const y = deckY + (S.decks ? S.decks[0].h + 0.4 : 0.4), w = S.decks ? S.decks[0].w / 2 + 0.45 : W / 2;
    for (let i = 0; i < S.lifeboats; i++) for (const z of [-1, 1]) {
      g.add(mesh(new THREE.CapsuleGeometry(0.4, 1.8, 3, 6).rotateZ(Math.PI / 2).scale(1, 0.7, 0.8), mat(S.hull === 0x1b1b1b ? 0xffffff : 0xf77f00), -L * 0.25 + i * (L * 0.5 / S.lifeboats), y, z * w));
    }
  }
  if (S.heli) {   // a helipad on the bow deck
    g.add(box(5, 0.2, 4.6, 0x5c6b73, L * 0.35, deckY + 0.1, 0));
    g.add(mesh(new THREE.TorusGeometry(1.4, 0.12, 4, 20).rotateX(Math.PI / 2), mat(0xffd23f), L * 0.35, deckY + 0.25, 0));
  }
  if (S.wheel) {   // a Ferris wheel on the top deck
    g.add(mesh(new THREE.TorusGeometry(4, 0.25, 6, 24), mat(0xff7b54), -12, top + 5, 0));
    for (let i = 0; i < 8; i++) g.add(box(0.7, 0.7, 0.7, [0xffd23f, 0x4cc9f0, 0x9be564, 0xff5d73][i % 4], -12 + Math.cos(i * Math.PI / 4) * 4, top + 5 + Math.sin(i * Math.PI / 4) * 4, 0));
    for (const z of [-0.6, 0.6]) g.add(stick(V(-12, top, z), V(-12, top + 5, z), 0.15, 0.15, mat(0xdddddd)));
  }
  if (S.jungle) for (let i = 0; i < 5; i++) {   // palms on the top deck, like home
    const p = palm(3.2, 0.2, i * 1.3).group;
    p.position.set(10 + i * 2.6, top, (i % 2 ? 1 : -1) * 2.4);
    g.add(p);
  }
  if (S.pool) {
    g.add(box(6, 0.2, 3.4, 0x4cc9f0, 4, top + 0.12, 0));
    g.add(box(6.6, 0.3, 4, 0xffffff, 4, top, 0));
    const slide = mesh(new THREE.TorusGeometry(2.2, 0.3, 6, 16, Math.PI * 1.5), mat(0xffb703), -6, top + 2.4, 0);
    slide.rotation.x = Math.PI / 2;
    g.add(slide, mesh(new THREE.CylinderGeometry(0.2, 0.2, 4.4, 6), mat(0xff7b54), -8.2, top + 2.2, 0));
  }
  g.traverse(o => { if (o.isMesh && o.material !== winMat) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, len: L, width: S.canoe ? 3.4 : W, draft: H * 0.38, height: top, helm, sails, smoke };
}

/** A small island far out on the horizon. */
export function distantIsland(size, palms) {
  const g = new THREE.Group();
  const land = mesh(jitter(new THREE.CylinderGeometry(size * 0.6, size, size * 0.35, 9, 1), size * 0.08), mat(0xe9cf98), 0, -size * 0.05, 0);
  const green = mesh(jitter(new THREE.IcosahedronGeometry(size * 0.5, 0), size * 0.06), mat(0x5aa843), 0, size * 0.18, 0);
  green.scale.y = 0.45;
  g.add(land, green);
  for (let i = 0; i < palms; i++) {
    const p = palm(size * 0.55, 0.4, i * 2.1).group;
    p.position.set((i - (palms - 1) / 2) * size * 0.35, size * 0.15, 0);
    g.add(p);
  }
  return g;
}
