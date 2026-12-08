/* The places: every port of the journey becomes a sculpted island in its own style (a castaway camp,
   a village, a reef, a volcanic island, a town, a city with towers and cranes, a desert harbour, a
   Mediterranean port, a Caribbean bay). Each level shows two of them: where you leave from, at the
   origin, and where you're heading, 330 units away. buildWorld() makes everything for one level. */
import * as THREE from "three";
import {
  SHARED, lampMat, mat, mesh, jitter, stick, srand, hash, palm, bananaPlant, bambooGrove, cypress, roundTree, campfire, shelter,
  stiltHut, person, dock, canoe, building, lighthouse, crane, containerStack, fort, flameGroup, buildShip,
} from "./models.js";

const CW = window.CW;
const smooth = THREE.MathUtils.smoothstep;
export const D = new THREE.Vector3(260, 0, 205);   // where the destination island sits
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- islands
const DEFAULT_COLORS = { sandDeep: 0xc9a46a, sandWet: 0xe4c48c, sand: 0xf6dca5, grassA: 0x7ccf5b, grassB: 0x6abf4b, hillTop: 0x4f9a3c };

export const STYLES = {
  camp: { R: 17 },
  village: { R: 14, hill: 1.8 },
  reef: { R: 12, hill: 0.8, palms: 9, houses: "hut", n: 2 },
  volcanic: { R: 19, hill: 9, spread: 70, palms: 9, houses: "house", n: 5, colors: { grassA: 0x5cc24f, grassB: 0x4fb244, hillTop: 0x2f7f3a } },
  town: { R: 21, hill: 3, palms: 7, houses: "house", n: 11, lighthouse: true, trees: 3 },
  city: { R: 26, hill: 1, palms: 3, houses: "tower", n: 10, cranes: true, lighthouse: true, trees: 6, colors: { grassA: 0x86c96a, grassB: 0x79bd5d } },
  desert: { R: 22, hill: 2.5, palms: 5, dates: true, houses: "cube", n: 12, fort: true, dry: true,
    colors: { sand: 0xf2dfb0, grassA: 0xdcc287, grassB: 0xd2b577, hillTop: 0xb98b5e } },
  med: { R: 22, hill: 5, cypress: 9, trees: 4, houses: "med", n: 12, lighthouse: true, colors: { grassA: 0xa9c46c, grassB: 0x97b85c, hillTop: 0x7b9a4a } },
  caribbean: { R: 20, hill: 3.5, palms: 10, houses: "pastel", n: 10, lighthouse: true },
};

/** An island: coastline shape by angle, a ground profile, and an optional hill. */
export function makeIsle({ id, style, cx, cz, R, edge, hill, colors }) {
  const frac = (x, z) => { const lx = x - cx, lz = z - cz; return Math.hypot(lx, lz) / (R * edge(Math.atan2(lz, lx))); };
  const height = (x, z) => {
    const d = frac(x, z);
    let h;
    if (d < 0.55) h = 0.95;
    else if (d < 0.72) h = 0.95 - (d - 0.55) / 0.17 * 0.5;
    else if (d < 1) h = 0.45 * (1 - (d - 0.72) / 0.28);
    else h = -Math.min(3.6, (d - 1) * 9);
    if (hill) {
      const hx = x - cx - hill[0], hz = z - cz - hill[1];
      h += hill[2] * Math.exp(-(hx * hx + hz * hz) / hill[3]) * (1 - smooth(d, 0.45, 0.8));
    }
    return h + 0.14 * Math.sin(x * 0.7) * Math.sin(z * 0.6) * (d < 1 ? 1 : 0.3);
  };
  const onShore = (x, z, minHeight = 0.12) => {
    let k = 1;
    const at = k2 => [cx + (x - cx) * k2, cz + (z - cz) * k2];
    while (height(...at(k)) < minHeight && k > 0.3) k -= 0.02;
    const [px, pz] = at(k);
    return V(px, height(px, pz), pz);
  };
  const atEdge = (th, f) => V(cx + Math.cos(th) * R * edge(th) * f, 0, cz + Math.sin(th) * R * edge(th) * f);
  return { id, style, cx, cz, R, edge, frac, height, onShore, atEdge, center: V(cx, 0, cz), colors: { ...DEFAULT_COLORS, ...colors } };
}

/** The island for a place. Home and Palm Atoll are hand-shaped; every other place is shaped from its name. */
export function isleFor(id, cx, cz) {
  const style = CW.PLACES[id].style;
  if (id === "home") {
    return makeIsle({ id, style, cx, cz, R: 17, hill: [-6, -5, 3.3, 24],
      edge: th => 1 + 0.11 * Math.sin(3 * th + 1) + 0.07 * Math.sin(5 * th + 2.3) + 0.04 * Math.sin(9 * th + 0.7) });
  }
  if (id === "atoll") {
    return makeIsle({ id, style, cx, cz, R: 14, hill: [3, 4, 1.8, 18],
      edge: th => 1 + 0.13 * Math.sin(2 * th + 0.5) + 0.06 * Math.sin(7 * th + 1) + 0.04 * Math.sin(11 * th) });
  }
  const st = STYLES[style], r = srand(hash(id));
  const p = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28], a = 0.06 + r() * 0.07, b = 0.04 + r() * 0.05, c = 0.03 + r() * 0.03, k = 2 + Math.floor(r() * 2);
  const edge = th => 1 + a * Math.sin(k * th + p[0]) + b * Math.sin((k + 2) * th + p[1]) + c * Math.sin(7 * th + p[2]) + 0.03 * Math.sin(11 * th + p[3]);
  const ha = r() * 6.28, hr = st.R * 0.18;
  return makeIsle({ id, style, cx, cz, R: st.R * (0.92 + r() * 0.16), edge, hill: [Math.cos(ha) * hr, Math.sin(ha) * hr, st.hill, st.spread || 26], colors: st.colors });
}

/** The islands of the current level; the sea, the waves and everything placed on land read this. */
export const world = { isles: [] };
export const heightAt = (x, z) => world.isles.reduce((h, isle) => Math.max(h, isle.height(x, z)), -3.6);

// The home island never changes, so mission 1's spots are fixed
export const HOME = isleFor("home", 0, 0);
export const BOAT_SPOT = (() => { const p = HOME.onShore(11.8, 6.7, 0.15); p.y += 0.3; return p; })();
export const LAUNCH_SPOT = V(18, 0.1, 11);
export const MAN_SPOT = V(9.3, HOME.height(9.3, 3.6), 3.6);
export const BEACH_SPOTS = {
  cardboard: [7.5, 9.5], bottles: [4.5, 12.6], bamboo: [-9.5, 5.5], leaves: [-4.5, 8.5],
  rope: [1.8, 12.8], sap: [-6.8, -0.5], oar: [12.8, 0.5], supplies: [8.5, -3.5],
};

// ---------------------------------------------------------------- terrain
function buildTerrain(isle) {
  const rings = [], A = 72;
  for (let i = 0; i <= 30; i++) { const t = i / 30; rings.push(1.45 * (t < 0.6 ? t / 0.6 * 0.62 : 0.62 + (t - 0.6) / 0.4 * 0.83)); }
  const pos = [], idx = [];
  pos.push(isle.cx, isle.height(isle.cx, isle.cz), isle.cz);
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < A; j++) {
      const th = j / A * Math.PI * 2, r = rings[i] * isle.R * isle.edge(th) + 0.35 * Math.sin(i * 7.1 + j * 3.3);
      const x = isle.cx + Math.cos(th) * r, z = isle.cz + Math.sin(th) * r;
      pos.push(x, isle.height(x, z) + 0.08 * Math.sin(i * 5.3 + j * 2.1), z);
    }
  }
  const at = (i, j) => (i === 0 ? 0 : 1 + (i - 1) * A + (j % A));
  for (let j = 0; j < A; j++) idx.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < rings.length - 1; i++) {
    for (let j = 0; j < A; j++) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo = geo.toNonIndexed();   // one colour per face, for crisp low-poly patches

  const C = isle.colors, p = geo.attributes.position, colors = [], c = new THREE.Color();
  const sandDeep = new THREE.Color(C.sandDeep), sandWet = new THREE.Color(C.sandWet), sand = new THREE.Color(C.sand);
  const grassA = new THREE.Color(C.grassA), grassB = new THREE.Color(C.grassB), hillTop = new THREE.Color(C.hillTop);
  for (let f = 0; f < p.count; f += 3) {
    const cx = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3, cz = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3, d = isle.frac(cx, cz);
    const noise = Math.sin(cx * 3.1 + cz * 1.7) * Math.cos(cx * 1.3 - cz * 2.9);
    if (cy < -0.1) c.copy(sandWet).lerp(sandDeep, smooth(-cy, 0.2, 3));
    else if (d > 0.62 && cy < 0.62) c.copy(sand).lerp(sandWet, smooth(d, 0.88, 1.02));
    else c.copy(grassA).lerp(grassB, 0.5 + noise * 0.5).lerp(hillTop, smooth(cy, 1.6, 3.6));
    c.offsetHSL(0, 0, noise * 0.025);
    for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  terrain.receiveShadow = true;
  return terrain;
}

/** Surf: a strip just off the waterline that follows the real coastline. */
function buildSurf(isle, offsetIn, offsetOut, opacity) {
  const pos = [], idx = [], A = 120;
  for (let j = 0; j <= A; j++) {
    const th = j / A * Math.PI * 2, e = isle.R * isle.edge(th);
    pos.push(Math.cos(th) * e * offsetIn, 0, Math.sin(th) * e * offsetIn, Math.cos(th) * e * offsetOut, 0, Math.sin(th) * e * offsetOut);
    if (j < A) idx.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.position.set(isle.cx, 0.04, isle.cz);
  return m;
}

/** Scatter an instanced mesh over an island where `where(d, h)` allows. */
function scatter(parent, isle, geo, material, count, where, colors, scale = [1, 1], seed = 1) {
  const r = srand(hash(isle.id) + seed);
  const inst = new THREE.InstancedMesh(geo, material, count);
  const dummy = new THREE.Object3D(), c = new THREE.Color();
  let n = 0;
  for (let tries = 0; n < count && tries < count * 40; tries++) {
    const a = r() * Math.PI * 2, rr = r() * isle.R * 1.15;
    const x = isle.cx + Math.cos(a) * rr, z = isle.cz + Math.sin(a) * rr, d = isle.frac(x, z), h = isle.height(x, z);
    if (!where(d, h)) continue;
    dummy.position.set(x, h, z);
    dummy.rotation.set(0, r() * Math.PI * 2, 0);
    dummy.scale.setScalar(scale[0] + r() * (scale[1] - scale[0]));
    dummy.updateMatrix();
    inst.setMatrixAt(n, dummy.matrix);
    inst.setColorAt(n, c.setHex(colors[n % colors.length]));
    n++;
  }
  inst.count = n;
  inst.castShadow = true;
  inst.receiveShadow = true;
  parent.add(inst);
}

const starShape = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.1 : 0.28;
    s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
})();

function smallThings(g, isle) {
  const st = STYLES[isle.style] || {}, k = isle.id === "home" ? 1 : 0.8, dry = st.dry;
  scatter(g, isle, new THREE.ConeGeometry(0.13, 0.55, 4).translate(0, 0.25, 0), mat(0xffffff), Math.round(170 * k * (dry ? 0.5 : 1)),
    (d, h) => d < 0.6 && h < 2.6, dry ? [0xb9a05a, 0xa8914c, 0xc9b06a] : [0x5fb847, 0x74c95a, 0x4fa63b, 0x86d96a], [0.7, 1.4], 1);
  if (!dry) scatter(g, isle, new THREE.IcosahedronGeometry(0.11, 0).translate(0, 0.2, 0), mat(0xffffff), Math.round(50 * k),
    d => d < 0.55, [0xff5d73, 0xffd23f, 0xffffff, 0xff8fab, 0xc77dff], [0.8, 1.3], 2);
  scatter(g, isle, new THREE.SphereGeometry(0.12, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff), Math.round(26 * k),
    d => d > 0.72 && d < 0.97, [0xffe5ec, 0xfff1e6, 0xffd6a5, 0xf8edeb], [0.7, 1.3], 3);
  scatter(g, isle, new THREE.ExtrudeGeometry(starShape, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.03, 0), mat(0xffffff), Math.round(9 * k),
    d => d > 0.76 && d < 0.96, [0xff7b54, 0xffb347, 0xe76f51], [0.8, 1.2], 4);
}

function addRocks(g, isle, count, avoid) {
  for (let i = 0; i < count; i++) {
    const th = i * 0.72 + 0.4, p = isle.atEdge(th, 0.97 + (i % 3) * 0.04), r = 0.7 + (i % 4) * 0.35;
    if (avoid.some(a => Math.hypot(p.x - a.x, p.z - a.z) < (a.rad || 6))) continue;
    const rock = mesh(jitter(new THREE.DodecahedronGeometry(r, 0), r * 0.2), mat(0x9aa4b1), p.x, heightAt(p.x, p.z) + r * 0.2, p.z);
    rock.rotation.set(i, i * 2, 0);
    g.add(rock);
    if (i % 2) g.add(mesh(jitter(new THREE.IcosahedronGeometry(r * 0.55, 0), 0.05), mat(0x6aa84f), p.x, heightAt(p.x, p.z) + r * 0.8, p.z));
  }
}

// ---------------------------------------------------------------- what's on each island
function addPalm(g, ctx, x, z, h, lean, rot, leaves) {
  const p = palm(h, lean, rot, leaves);
  p.group.position.set(x, heightAt(x, z) - 0.1, z);
  g.add(p.group);
  ctx.sway.push({ crown: p.crown, phase: x + z });
}

/** Nameless Island: your camp, exactly as you left it. */
function decorateCamp(g, ctx) {
  for (const args of [[-9, 2, 7.5, 0.5, 0.3], [-1.5, -8.5, 8.5, 0.35, 2.2], [4, -6, 6.5, 0.55, -0.6], [-12, -4, 7, 0.4, 1.4], [-5, 6, 6, 0.6, 2.8], [6.5, -11.5, 7, 0.6, -1.2]]) addPalm(g, ctx, ...args);
  for (const [x, z] of [[-6.5, 9.5], [-2, 9.8], [-11, 6.5]]) { const b = bananaPlant(); b.position.set(x, heightAt(x, z), z); g.add(b); }
  const grove = bambooGrove();
  grove.position.set(-11, heightAt(-11, 2.5), 2.5);
  g.add(grove);
  for (const [x, z, r] of [[-4, -1, 1.1], [1, -3, 0.9], [-8, -8, 1.3], [-14, 1, 0.9], [-2, -12, 1.0]]) {
    g.add(mesh(jitter(new THREE.IcosahedronGeometry(r, 0), 0.15), mat(0x4e9a3f), x, heightAt(x, z) + r * 0.5, z));
  }
  addRocks(g, HOME, 9, [BOAT_SPOT]);
  const hut = shelter();
  hut.position.set(-1, heightAt(-1, 1), 1);
  hut.rotation.y = 0.6;
  g.add(hut);
  const fire = campfire();
  fire.group.position.set(3.5, heightAt(3.5, 5.5), 5.5);
  g.add(fire.group);
  ctx.fires.push(fire);
  for (const [x, z, rot] of [[-12.5, 8.5, 0.4], [10, -9.5, 1.9], [-3, 13.5, 2.6]]) {   // driftwood
    const p = HOME.onShore(x, z);
    const w = mesh(new THREE.CylinderGeometry(0.13, 0.18, 2.2, 6), mat(0xb8a98f), p.x, p.y + 0.1, p.z);
    w.rotation.set(Math.PI / 2, 0, rot);
    g.add(w);
  }
}

function addTorch(g, ctx, p, scale = 0.45) {
  const t = new THREE.Group();
  t.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 6), mat(0x6d4c35), 0, 1.1, 0));
  const f = flameGroup(scale);
  f.position.y = 2.1;
  t.add(f);
  const light = new THREE.PointLight(0xff8a3d, 0, 12, 1.6);
  light.position.y = 2.5;
  t.add(light);
  t.position.set(p.x, heightAt(p.x, p.z), p.z);
  g.add(t);
  ctx.torches.push({ f, light });
}

function addPeople(g, ctx, isle, face, count) {
  const looks = [[0xe63946, 0xf1faee, 0x8d5524], [0x2a9d8f, 0xe9c46a, 0xc68642], [0xffb703, 0x264653, 0x6f4e37], [0x8ecae6, 0x3a3a3a, 0xe0a878]];
  for (let i = 0; i < count; i++) {
    const [shirt, shorts, skin] = looks[(i + isle.id.length) % looks.length];
    const v = person({ shirt, shorts, skin, hat: false });
    const p = isle.atEdge(face - 0.05 - i * 0.2, 0.8);
    v.group.position.set(p.x, heightAt(p.x, p.z), p.z);
    g.add(v.group);
    ctx.people.push({ ...v, phase: i * 1.7 });
  }
}

/** Palm Atoll and other villages: stilt huts, a dock, a canoe, torches and friendly people. */
function decorateVillage(g, isle, face, ctx) {
  for (const [th, f, h, lean] of [[0.3, 0.45, 7.5, 0.4], [1.4, 0.5, 8, 0.5], [2.3, 0.35, 6.5, 0.35], [3.2, 0.55, 7, 0.55], [4.4, 0.4, 8.5, 0.4], [5.3, 0.55, 7, 0.6], [0.9, 0.15, 6.5, 0.3]]) {
    const p = isle.atEdge(face + th + 0.4, f);
    addPalm(g, ctx, p.x, p.z, h, lean, th + 1.5);
  }
  for (const th of [2.0, 4.9]) { const p = isle.atEdge(face + th, 0.5), b = bananaPlant(); b.position.set(p.x, heightAt(p.x, p.z), p.z); g.add(b); }
  for (const [th, f, wall, roof] of [[-0.55, 0.62, 0xe9d8b4, 0x6cc551], [-0.95, 0.5, 0xf2c6a0, 0x5fae4e], [-1.4, 0.62, 0xdcc49a, 0x7cb342]]) {
    const p = isle.atEdge(face + th, f), h = stiltHut(wall, roof);
    h.position.set(p.x, heightAt(p.x, p.z) - 0.2, p.z);
    h.rotation.y = Math.PI / 2 - (face + th);
    g.add(h);
  }
  const dockFrom = isle.atEdge(face - 0.15, 0.82), dockTo = isle.atEdge(face - 0.15, 1.24);
  g.add(dock(dockFrom, dockTo));
  const c = canoe(), cs = isle.atEdge(face - 0.32, 1.12);
  c.position.set(cs.x, 0.05, cs.z);
  c.rotation.y = -(face - 0.15);
  g.add(c);
  for (const th of [face - 0.3, face + 0.05]) addTorch(g, ctx, isle.atEdge(th, 0.78));
  addRocks(g, isle, 7, [dockFrom, dockTo, ...ctx.reserved]);
  addPeople(g, ctx, isle, face, 3);
}

/** Every other place: buildings around the harbour, trees, a dock, and whatever the style brings. */
function decorateTown(g, isle, face, ctx) {
  const st = STYLES[isle.style], r = srand(hash(isle.id) + 99);
  const placed = ctx.reserved.filter(p => Math.hypot(p.x - isle.cx, p.z - isle.cz) < isle.R * 2.5).map(p => ({ ...p }));
  const free = (x, z, rad) => placed.every(p => Math.hypot(p.x - x, p.z - z) > p.rad + rad);
  const ground = (x, z) => isle.height(x, z);
  const dockFrom = isle.atEdge(face, 0.8), dockTo = isle.atEdge(face, 1.24);
  g.add(dock(dockFrom, dockTo));
  placed.push({ x: dockFrom.x, z: dockFrom.z, rad: 3 }, { x: dockTo.x, z: dockTo.z, rad: 3 });

  const special = (obj, th, f, rad, rotY = Math.PI / 2 - th) => {
    for (let k = 0; k < 8; k++) {
      const p = isle.atEdge(th + k * 0.12 * (k % 2 ? 1 : -1), f);
      if (!free(p.x, p.z, rad) || ground(p.x, p.z) < 0.15) continue;
      obj.position.set(p.x, heightAt(p.x, p.z) - 0.1, p.z);
      obj.rotation.y = rotY;
      g.add(obj);
      placed.push({ x: p.x, z: p.z, rad });
      return obj;
    }
    return null;
  };
  if (st.lighthouse) special(lighthouse(), face + 1.0, 0.86, 1.6);
  if (st.fort) special(fort(), face - 0.85, 0.72, 2.6);
  if (st.cranes) {
    for (const side of [-1, 1]) special(crane(side > 0 ? 0xffb703 : 0xe63946), face + side * 0.24, 0.86, 1.6, -face);
    special(containerStack(r), face + 0.45, 0.74, 3);
  }
  // Buildings face the harbour, densest near the water
  for (let k = 0, tries = 0; k < st.n && tries < 400; tries++) {
    const th = face + (r() - 0.5) * (tries < 200 ? 1.9 : 3.6), f = 0.22 + r() * 0.46;
    const p = isle.atEdge(th, f), b = building(st.houses, r);
    if (!free(p.x, p.z, b.rad) || ground(p.x, p.z) < 0.3) continue;
    b.obj.position.set(p.x, heightAt(p.x, p.z) - 0.25, p.z);
    b.obj.rotation.y = Math.PI / 2 - th + (r() - 0.5) * 0.3;
    g.add(b.obj);
    placed.push({ x: p.x, z: p.z, rad: b.rad });
    k++;
  }
  const plant = (make, n, minF, maxF, rad) => {
    for (let k = 0, tries = 0; k < n && tries < 200; tries++) {
      const th = r() * Math.PI * 2, f = minF + r() * (maxF - minF), p = isle.atEdge(th, f);
      if (!free(p.x, p.z, rad) || ground(p.x, p.z) < 0.2) continue;
      make(p, th);
      placed.push({ x: p.x, z: p.z, rad });
      k++;
    }
  };
  if (st.palms) plant((p, th) => addPalm(g, ctx, p.x, p.z, 6 + r() * 2.5, 0.3 + r() * 0.3, th, st.dates ? [0x5c8f3a, 0x6f9a44] : undefined), st.palms, 0.25, 0.82, 1.4);
  if (st.cypress) plant(p => { const t = cypress(3.5 + r() * 2.5); t.position.set(p.x, heightAt(p.x, p.z), p.z); g.add(t); }, st.cypress, 0.15, 0.7, 1.1);
  if (st.trees) plant(p => { const t = roundTree(2.6 + r() * 1.6, st.dry ? 0x7a9a4a : 0x5aa843); t.position.set(p.x, heightAt(p.x, p.z), p.z); g.add(t); }, st.trees, 0.15, 0.65, 1.4);
  addRocks(g, isle, 7, placed.map(p => ({ x: p.x, z: p.z, rad: p.rad + 2 })));
  for (const th of [face - 0.12, face + 0.12]) {   // lamps at the head of the dock
    const p = isle.atEdge(th, 0.78), lamp = new THREE.Group();
    lamp.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.4, 6), mat(0x2b2d42), 0, 1.2, 0));
    lamp.add(mesh(new THREE.SphereGeometry(0.2, 8, 6), lampMat, 0, 2.5, 0));
    lamp.position.set(p.x, heightAt(p.x, p.z), p.z);
    g.add(lamp);
  }
  addPeople(g, ctx, isle, face, 2 + (hash(isle.id) % 2));
}

// ---------------------------------------------------------------- the shipyard
export const ghostMat = new THREE.MeshBasicMaterial({ color: 0x9ad8ff, transparent: true, opacity: 0.25, depthWrite: false });
SHARED.add(ghostMat);

/** The next boat on a slipway, with cradle blocks and scaffolding; its parts appear as you study. */
function buildSlipway(g, isle, th, ship) {
  const dir = V(Math.cos(th), 0, Math.sin(th)), perp = V(-dir.z, 0, dir.x);
  // Slipways run down into the water: only the stern end of the keel is over land
  const center = isle.atEdge(th, 1.0).addScaledVector(dir, ship.len * 0.36);
  const H = ship.height, keel = ship.draft;
  const y = 0.55 + keel + 0.35;
  ship.group.position.set(center.x, y, center.z);
  ship.group.rotation.y = -th;
  g.add(ship.group);
  const width = Math.max(1.5, ship.width);
  for (let s = -ship.len / 2 + 0.8; s < ship.len / 2 - 0.5; s += 2.2) {
    const p = center.clone().addScaledVector(dir, s), hb = Math.max(-3.6, heightAt(p.x, p.z)), top = y - keel;
    const block = mesh(new THREE.BoxGeometry(0.6, Math.max(0.2, top - hb), width * 0.6), mat(0x8d6346), p.x, (top + hb) / 2, p.z);
    block.rotation.y = -th;
    g.add(block);
    for (const side of [-1, 1]) {   // scaffolding poles
      const q = p.clone().addScaledVector(perp, side * (width / 2 + 0.9)), qb = Math.max(-3.6, heightAt(q.x, q.z)), qt = y + H * 0.7 + 1;
      g.add(stick(V(q.x, qb, q.z), V(q.x, qt, q.z), 0.07, 0.07, mat(0xb08355), 5));
    }
  }
  for (const side of [-1, 1]) {   // planks along the scaffolding
    const a = center.clone().addScaledVector(dir, -ship.len / 2 + 0.8).addScaledVector(perp, side * (width / 2 + 0.9)).setY(y + H * 0.45);
    const b = center.clone().addScaledVector(dir, ship.len / 2 - 1).addScaledVector(perp, side * (width / 2 + 0.9)).setY(y + H * 0.45);
    g.add(stick(a, b, 0.12, 0.12, mat(0xc9a27a), 4));
  }
  if (ship.len > 15) {
    const c = crane(0xffb703), p = center.clone().addScaledVector(perp, width / 2 + 6);
    c.position.set(p.x, heightAt(p.x, p.z), p.z);
    c.rotation.y = Math.atan2(perp.z, -perp.x) + Math.PI;
    g.add(c);
  }
  // Remember every part in build order, and its real material, so they can appear one by one
  const parts = [];
  ship.group.traverse(o => { if (o.isMesh) { parts.push({ m: o, real: o.material }); o.material = ghostMat; o.castShadow = false; } });
  return { center: center.setY(y), dir, parts, shown: 0 };
}

// ---------------------------------------------------------------- one level's world
/**
 * Builds the islands, ports, ships and shipyard for level `index`. Returns everything the scene animates.
 */
export function buildWorld(index) {
  const L = CW.LEVELS[index], next = CW.LEVELS[index + 1];
  const fromId = L.from, toId = L.kind === "voyage" ? L.to : next && next.kind === "voyage" ? next.to : null;
  const origin = isleFor(fromId, 0, 0), dest = toId ? isleFor(toId, D.x, D.z) : null;
  world.isles = dest ? [origin, dest] : [origin];
  const faceO = Math.atan2(D.z, D.x), faceD = faceO + Math.PI;
  const dir = D.clone().normalize(), perp = V(-dir.z, 0, dir.x);
  const group = new THREE.Group();
  const ctx = { sway: [], torches: [], fires: [], people: [], reserved: [] };
  const W = { index, level: L, kind: index === 0 ? "repair" : index === 1 ? "raft" : L.kind, group, origin, dest, faceO, faceD, dir, perp, ...ctx };

  // The boat you sail (from level 3 on), and in a shipyard the boat you're building
  const tier = CW.tierOf({ mission: index });
  if (index >= 2) {
    W.ship = buildShip(tier);
    const sideOff = (W.ship.len > 10 ? W.ship.len * 0.12 : 2.5) + 1.5;
    W.start = origin.atEdge(faceO, 1.25).addScaledVector(dir, W.ship.len * 0.45).addScaledVector(perp, sideOff);
    W.landing = dest ? dest.atEdge(faceD, 1.25).addScaledVector(dir, -(W.ship.len * 0.5 + 1)).addScaledVector(perp, sideOff) : W.start.clone();
    group.add(W.ship.group);
  }
  if (L.kind === "shipyard") {
    W.newShip = buildShip(L.tierAfter);
    const th = faceO + 0.85, sdir = V(Math.cos(th), 0, Math.sin(th));
    for (let s = -W.newShip.len * 0.5 - 2; s < W.newShip.len * 0.4; s += 2) {   // keep the slipway clear of buildings
      const p = origin.atEdge(th, 1.0).addScaledVector(sdir, W.newShip.len * 0.36 + s);
      ctx.reserved.push({ x: p.x, z: p.z, rad: W.newShip.width / 2 + 2.5 });
    }
    W.slipAngle = th;
  }

  for (const isle of world.isles) {
    const seabed = new THREE.Mesh(new THREE.CircleGeometry(isle.R * 4, 48).rotateX(-Math.PI / 2), mat(0xc9a46a));
    seabed.position.set(isle.cx, -3.6, isle.cz);
    seabed.receiveShadow = true;
    group.add(seabed, buildTerrain(isle));
    const outer = buildSurf(isle, 1.0, 1.045, 0.75), inner = buildSurf(isle, 1.07, 1.1, 0.35);
    group.add(outer, inner);
    (W.surfs = W.surfs || []).push({ outer, inner });
    const face = isle === origin ? faceO : faceD;
    // Your island keeps its camp at the start; when you come home, the atoll's villagers have settled there
    if (isle.style === "camp" && index <= 1) decorateCamp(group, ctx);
    else if (isle.style === "village" || isle.style === "camp") decorateVillage(group, isle, face, ctx);
    else decorateTown(group, isle, face, ctx);
    smallThings(group, isle);
  }
  if (W.newShip) W.yard = buildSlipway(group, origin, W.slipAngle, W.newShip);
  Object.assign(W, ctx);
  return W;
}

/** Free a world's GPU memory (shared materials stay). */
export function disposeWorld(W) {
  W.group.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) if (!SHARED.has(m)) m.dispose();
  });
  if (W.yard) for (const p of W.yard.parts) if (!SHARED.has(p.real)) p.real.dispose();
  W.group.removeFromParent();
}
