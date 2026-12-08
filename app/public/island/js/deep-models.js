/* THE DEEP: everything under the sea, modelled in code as low-poly meshes (no model files).
   Submarines for every tier, the creatures you discover, and the seabed: coral, kelp, rocks, vents, wrecks, ruins.
   Every creature returns { group, animate(t, dt) } so the scene can make it swim, pulse or glow. */
import * as THREE from "three";
import { mat, mesh, hash, srand, jitter } from "./models.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const box = (w, h, d, color, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), mat(color), x, y, z);
/** Glowing material (bioluminescence, lamps): not shared, so each one can pulse on its own. */
export const glowMat = (color, intensity = 1.5) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, flatShading: true, roughness: 0.4 });
const glass = (color = 0xbfe9fb, opacity = 0.35) =>
  new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.05, metalness: 0.1, depthWrite: false });

// ================================================================ submarines
/** tier 1 the rusty old submarine, 2 mini sub ... 9 nuclear submarine. Returns { group, props (spinning), lamps (emissive), len, cable }. */
export function buildSub(tier) {
  const g = new THREE.Group(), props = [], lamps = [];
  const lamp = (x, y, z, r = 0.16) => { const m = mesh(new THREE.SphereGeometry(r, 8, 6), glowMat(0xfff3c4, 1.2), x, y, z); lamps.push(m); g.add(m); return m; };
  const prop = (x, y, z, r = 0.5, color = 0x3d4f63) => {
    const p = new THREE.Group();
    for (let i = 0; i < 3; i++) { const b = mesh(new THREE.BoxGeometry(0.06, r * 2, 0.22), mat(color)); b.rotation.x = (i * Math.PI * 2) / 3; p.add(b); }
    p.add(mesh(new THREE.SphereGeometry(0.12, 6, 4), mat(color)));
    p.position.set(x, y, z);
    props.push(p);
    g.add(p);
    return p;
  };
  const window_ = (x, y, z, r, axis = "x") => {
    const w = mesh(new THREE.CylinderGeometry(r, r, 0.12, 14), glowMat(0x9fe3ff, 0.35), x, y, z);
    if (axis === "x") w.rotation.z = Math.PI / 2; else w.rotation.x = Math.PI / 2;
    g.add(w);
    return w;
  };
  let len = 3, cable = false;
  // a long submarine hull along x: a cylinder with a rounded bow and a tapered stern
  const hull = (L, R, color) => {
    g.add(mesh(new THREE.CylinderGeometry(R, R, L * 0.62, 18).rotateZ(Math.PI / 2), mat(color), 0, 0, 0));
    g.add(mesh(new THREE.SphereGeometry(R, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2), mat(color), L * 0.31, 0, 0));
    g.add(mesh(new THREE.CylinderGeometry(R * 0.12, R, L * 0.38, 18).rotateZ(Math.PI / 2), mat(color), -L * 0.5, 0, 0));
  };

  if (tier <= 1) {   // the rusty old submarine Gazam found on a ledge below the island (repaired in level 1)
    const s = 0.85;
    g.add(mesh(new THREE.CapsuleGeometry(0.9 * s, 2.4 * s, 6, 12).rotateZ(Math.PI / 2), mat(0xb8862b, { roughness: 1 })));
    for (const [x, y, z, w, h] of [[-0.8, 0.3, 0.78, 0.7, 0.35], [0.4, -0.35, 0.8, 0.5, 0.3], [-0.2, 0.55, -0.7, 0.6, 0.25], [1.1, 0.1, -0.78, 0.4, 0.4]])
      g.add(box(w, h, 0.05, 0x8a4b2a, x * s, y * s, z * s));   // rust
    g.add(mesh(new THREE.CylinderGeometry(0.35 * s, 0.42 * s, 0.5 * s, 10), mat(0xa57a2a), 0.1 * s, 0.95 * s, 0));   // hatch tower
    g.add(mesh(new THREE.TorusGeometry(0.3 * s, 0.05, 5, 10).rotateX(Math.PI / 2), mat(0x6b4a2b), 0.1 * s, 1.22 * s, 0));
    window_(2.0 * s, 0.12 * s, 0, 0.45 * s);
    g.add(box(0.6 * s, 0.08, 1.2 * s, 0x5a4a3a, -1.95 * s, 0, 0));
    g.add(box(0.6 * s, 0.9 * s, 0.08, 0x5a4a3a, -1.95 * s, 0, 0));
    prop(-2.35 * s, 0, 0, 0.42 * s, 0x5a4a3a);
    lamp(1.85 * s, -0.5 * s, 0, 0.13);
    len = 4.4 * s;
  } else if (tier === 2 || tier === 3) {   // mini sub (yellow, one seat) / twin explorer (orange, two seats, arm)
    const s = tier === 2 ? 0.8 : 1.05, color = tier === 2 ? 0xffd23f : 0xff7b54;
    g.add(mesh(new THREE.CapsuleGeometry(0.9 * s, 2.6 * s, 6, 12).rotateZ(Math.PI / 2), mat(color)));
    g.add(mesh(new THREE.CylinderGeometry(0.42 * s, 0.5 * s, 0.7 * s, 10), mat(color), 0.2 * s, 1.0 * s, 0));
    window_(2.15 * s, 0.15 * s, 0, 0.5 * s);
    if (tier === 3) { window_(1.4, 0.25, 0.85, 0.22, "z"); window_(1.4, 0.25, -0.85, 0.22, "z"); }
    g.add(mesh(new THREE.BoxGeometry(0.7 * s, 0.08, 1.4 * s), mat(0x3d4f63), -2.0 * s, 0, 0));
    g.add(mesh(new THREE.BoxGeometry(0.7 * s, 1.0 * s, 0.08), mat(0x3d4f63), -2.0 * s, 0, 0));
    prop(-2.45 * s, 0, 0, 0.45 * s);
    for (const z of [0.95 * s, -0.95 * s]) g.add(mesh(new THREE.CylinderGeometry(0.22 * s, 0.22 * s, 0.7 * s, 8).rotateZ(Math.PI / 2), mat(0x3d4f63), 0.6 * s, -0.45 * s, z));
    lamp(2.0 * s, -0.45 * s, 0.45 * s); lamp(2.0 * s, -0.45 * s, -0.45 * s);
    if (tier === 3) { const arm = mesh(new THREE.BoxGeometry(1.2, 0.12, 0.12), mat(0x9aa8b5), 2.4, -0.8, 0.3); arm.rotation.z = -0.4; g.add(arm); }
    len = 5 * s;
  } else if (tier === 4) {   // glass-dome sub: a clear acrylic dome on a yellow frame
    g.add(mesh(new THREE.SphereGeometry(1.25, 16, 12), glass(0xd8f3ff, 0.28)));
    g.add(mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), mat(0xff7b54), 0, -0.6, 0));
    g.add(mesh(new THREE.SphereGeometry(0.22, 8, 6), mat(0xe0a878), 0.05, -0.05, 0));   // the pilot: you
    for (const z of [1.15, -1.15]) {
      g.add(mesh(new THREE.BoxGeometry(2.8, 0.18, 0.18), mat(0xffd23f), -0.2, -1.05, z));
      g.add(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 10).rotateZ(Math.PI / 2), mat(0x2b2f36), -1.4, -0.4, z));
      prop(-1.9, -0.4, z, 0.3);
    }
    lamp(1.25, -0.8, 0.6); lamp(1.25, -0.8, -0.6);
    len = 3.4;
  } else if (tier === 5) {   // diesel-electric sub: long grey hull, conning tower, periscope and snorkel mast, deck
    const grey = 0x4a5563;
    hull(14, 1.2, grey);
    g.add(mesh(new THREE.BoxGeometry(9, 0.25, 1.2), mat(0x3a434f), 0.3, 1.1, 0));   // deck
    g.add(mesh(new THREE.BoxGeometry(2.4, 1.6, 0.9), mat(grey), 1.4, 1.9, 0));   // conning tower
    g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 6), mat(0x2b2f36), 1.8, 3.4, 0));   // periscope
    g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.5, 6), mat(0x2b2f36), 1.0, 3.1, 0));   // snorkel mast
    for (const z of [1, -1]) g.add(mesh(new THREE.BoxGeometry(0.8, 0.08, 1.2), mat(grey), 1.4, 2.0, z));   // sail planes
    for (const z of [1.2, -1.2]) g.add(mesh(new THREE.BoxGeometry(1.0, 0.1, 1.2), mat(grey), -6.6, 0, z));   // stern planes
    g.add(mesh(new THREE.BoxGeometry(1.0, 2.2, 0.1), mat(grey), -6.8, 0, 0));   // rudder
    prop(-7.5, 0, 0, 0.9, 0xb5833c);
    for (let i = 0; i < 6; i++) window_(4 - i * 1.6, 0.3, 1.18, 0.12, "z");
    lamp(5.3, -0.4, 0.5); lamp(5.3, -0.4, -0.5); lamp(1.4, 2.8, 0, 0.1);
    len = 14;
  } else if (tier === 6 || tier === 7) {   // research sub (white & red) / deep research sub (white & sea blue, light towers)
    const s = tier === 7 ? 1.15 : 1, stripe = tier === 6 ? 0xe63946 : 0x1b86d6;
    g.add(mesh(new THREE.CapsuleGeometry(1.0 * s, 3.2 * s, 6, 14).rotateZ(Math.PI / 2), mat(0xf2f4f6)));
    g.add(mesh(new THREE.BoxGeometry(4.2 * s, 0.25 * s, 2.06 * s), mat(stripe), -0.2 * s, 0.35 * s, 0));
    g.add(mesh(new THREE.BoxGeometry(1.2 * s, 0.7 * s, 0.5 * s), mat(0xf2f4f6), -0.3 * s, 1.15 * s, 0));
    window_(2.55 * s, -0.1, 0, 0.42 * s);
    window_(1.9 * s, -0.55 * s, 0.6 * s, 0.16 * s, "z"); window_(1.9 * s, -0.55 * s, -0.6 * s, 0.16 * s, "z");
    prop(-2.7 * s, 0, 0, 0.5 * s);
    for (const z of [1.15 * s, -1.15 * s]) prop(-0.6 * s, 0.6 * s, z, 0.3 * s);
    const arm = new THREE.Group();
    arm.add(mesh(new THREE.BoxGeometry(1.4 * s, 0.14, 0.14), mat(0x9aa8b5), 0.7 * s, 0, 0));
    arm.add(mesh(new THREE.BoxGeometry(0.14, 0.4, 0.3), mat(0x9aa8b5), 1.4 * s, -0.1, 0));
    arm.position.set(2.0 * s, -0.8 * s, 0.4 * s); arm.rotation.z = -0.35;
    g.add(arm);
    lamp(2.5 * s, -0.75 * s, 0.6 * s); lamp(2.5 * s, -0.75 * s, -0.6 * s);
    if (tier === 7) for (const z of [1.3, -1.3]) { g.add(mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), mat(0x9aa8b5), 1.2, 1.3, z)); lamp(1.2, 2.2, z, 0.14); }
    len = 5.5 * s;
  } else if (tier === 8) {   // abyss sub: a titanium sphere at the bottom of a tall frame
    g.add(mesh(new THREE.BoxGeometry(4.6, 2.4, 1.6), mat(0xe9eef3), 0, 0.6, 0));
    g.add(mesh(new THREE.BoxGeometry(4.62, 0.35, 1.62), mat(0xff7b54), 0, 1.3, 0));
    g.add(mesh(new THREE.SphereGeometry(0.85, 14, 10), mat(0x8a96a3, { metalness: 0.6, roughness: 0.35 }), 1.2, -0.9, 0));
    window_(1.95, -0.85, 0, 0.18);
    for (const x of [-1.6, 1.6]) for (const z of [0.95, -0.95]) prop(x, 1.8, z, 0.35);
    lamp(2.4, -0.2, 0.6); lamp(2.4, -0.2, -0.6); lamp(2.4, 1.6, 0);
    len = 4.8;
  } else {   // 9: the nuclear submarine: huge, black, a tall sail with planes, a cross tail, a pump-jet, a glowing reactor line
    const black = 0x27303b;   // very dark blue-grey, so she still shows in the deep
    hull(24, 1.9, black);
    g.add(mesh(new THREE.BoxGeometry(3.4, 2.6, 1.0), mat(black), 4.5, 2.9, 0));   // sail
    g.add(mesh(new THREE.SphereGeometry(0.5, 10, 6).scale(3.4, 1, 1), mat(black), 4.5, 4.2, 0));
    for (const z of [1.4, -1.4]) g.add(mesh(new THREE.BoxGeometry(1.2, 0.1, 2.2), mat(black), 4.6, 3.3, z));   // sail planes
    g.add(mesh(new THREE.BoxGeometry(1.8, 4.6, 0.12), mat(black), -10.6, 0, 0));   // cross tail: upper and lower rudder
    g.add(mesh(new THREE.BoxGeometry(1.8, 0.12, 4.6), mat(black), -10.6, 0, 0));   // and the stern planes
    g.add(mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.2, 14, 1, true).rotateZ(Math.PI / 2), mat(0x2b2f36, { side: THREE.DoubleSide }), -12.0, 0, 0));   // pump-jet shroud
    prop(-12.0, 0, 0, 0.6, 0x3d4f63);
    for (const z of [1.91, -1.91]) { const r = mesh(new THREE.BoxGeometry(9, 0.12, 0.05), glowMat(0x4cc0e6, 1.6), -2, 0.2, z); g.add(r); lamps.push(r); }
    for (let i = 0; i < 10; i++) window_(8 - i * 1.6, 0.9, 1.75, 0.1, "z");
    lamp(11.5, -0.6, 0.8, 0.2); lamp(11.5, -0.6, -0.8, 0.2); lamp(4.5, 4.6, 0, 0.14);
    len = 24;
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  return { group: g, props, lamps, len, cable };
}

// ================================================================ creatures
const PALETTES = [[0xff7b54, 0xffffff], [0xffd23f, 0x1b86d6], [0x4cc0e6, 0xffd23f], [0x9b5de5, 0xffd23f], [0x2bb673, 0xffe08a], [0xff5d73, 0xfff1e6], [0x1b86d6, 0xff8fab]];

function fishBody(len, c1, c2) {
  const f = new THREE.Group();
  f.add(mesh(new THREE.SphereGeometry(len * 0.5, 10, 7).scale(1, 0.62, 0.38), mat(c1)));
  f.add(mesh(new THREE.ConeGeometry(len * 0.28, len * 0.45, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.3), mat(c2), -len * 0.62, 0, 0));
  f.add(mesh(new THREE.ConeGeometry(len * 0.16, len * 0.35, 4).scale(1, 1, 0.25), mat(c2), -len * 0.05, len * 0.3, 0));
  f.add(mesh(new THREE.BoxGeometry(len * 0.08, len * 0.48, len * 0.4), mat(c2), len * 0.05, 0, 0));   // a stripe
  for (const z of [0.15, -0.15]) f.add(mesh(new THREE.SphereGeometry(len * 0.06, 6, 4), mat(0x111111), len * 0.36, len * 0.08, z * len));
  return f;
}

/** A creature or find for one discovery. kind = the item's prop, name = its name (picks colours). */
export function makeCreature(kind, name = "") {
  const rand = srand(hash(name + kind));
  const [c1, c2] = PALETTES[Math.floor(rand() * PALETTES.length)];
  const g = new THREE.Group();
  let animate = () => {}, still = false, size = 1.5;

  if (kind === "fish") {
    const special = /angler/i.test(name) ? null : name;
    let f;
    if (/lion/i.test(special)) { f = fishBody(1.3, 0xd9532c, 0xfff1e6); for (let i = 0; i < 7; i++) { const sp = mesh(new THREE.ConeGeometry(0.04, 0.8, 3), mat(0xfff1e6), -0.3 + i * 0.12, 0.5, 0); sp.rotation.z = 0.4 - i * 0.05; f.add(sp); } }
    else if (/puffer/i.test(special)) { f = new THREE.Group(); f.add(mesh(new THREE.IcosahedronGeometry(0.7, 0), mat(0xe9c46a))); for (let i = 0; i < 14; i++) { const d = V(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(); const sp = mesh(new THREE.ConeGeometry(0.05, 0.3, 3), mat(0x8a5f2a)); sp.position.copy(d.clone().multiplyScalar(0.72)); sp.quaternion.setFromUnitVectors(V(0, 1, 0), d); f.add(sp); } }
    else if (/clown/i.test(special)) f = fishBody(1.0, 0xff7b29, 0xffffff);
    else if (/barreleye/i.test(special)) { f = fishBody(1.2, 0x3d4f63, 0x6b7c90); f.add(mesh(new THREE.SphereGeometry(0.35, 10, 8), glass(0xc8f1ff, 0.4), 0.3, 0.25, 0)); f.add(mesh(new THREE.SphereGeometry(0.1, 6, 4), glowMat(0x2bb673, 1), 0.3, 0.3, 0)); }
    else if (/tripod/i.test(special)) { f = fishBody(1.2, 0x6b7c90, 0x45556a); for (const [x, z] of [[0.3, 0.2], [0.3, -0.2], [-0.7, 0]]) f.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), mat(0x9aa8b5), x, -0.8, z)); }
    else if (/snail/i.test(special)) f = fishBody(1.1, 0xf2d4d0, 0xe8b4b8);
    else if (/wrasse/i.test(special)) f = fishBody(2.2, 0x2a9d8f, 0x1b86d6);
    else if (/hatchet/i.test(special)) { f = fishBody(0.9, 0xc9d6df, 0x9aa8b5); f.add(mesh(new THREE.BoxGeometry(0.5, 0.06, 0.2), glowMat(0x4cc0e6, 1.2), 0.05, -0.32, 0)); }
    else f = fishBody(1.1 + rand() * 0.6, c1, c2);
    g.add(f);
    animate = t => { f.rotation.y = Math.sin(t * 6) * 0.12; };
  } else if (kind === "school") {
    const n = 40, color = /lantern/i.test(name) ? 0x6b7c90 : /krill/i.test(name) ? 0xff8a65 : 0xff8a3d;
    const glow = /lantern/i.test(name);
    const inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.1, 0.42, 4).rotateZ(-Math.PI / 2), glow ? glowMat(0x9fe3ff, 0.8) : mat(color), n);
    const seeds = Array.from({ length: n }, () => [rand() * 6.28, 1 + rand() * 2.2, (rand() - 0.5) * 1.6, 0.6 + rand() * 0.8]);
    const dummy = new THREE.Object3D();
    g.add(inst);
    animate = t => {
      seeds.forEach(([a, r, y, sp], i) => {
        const ang = a + t * sp;
        dummy.position.set(Math.cos(ang) * r, y + Math.sin(t * 2 + a) * 0.2, Math.sin(ang) * r);
        dummy.rotation.y = -ang - Math.PI / 2 * Math.sign(sp);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
    };
    size = 2.5;
  } else if (kind === "turtle") {
    const iguana = /iguana/i.test(name);
    if (iguana) {
      g.add(mesh(new THREE.CapsuleGeometry(0.25, 1.2, 4, 8).rotateZ(Math.PI / 2), mat(0x3d4f4a)));
      g.add(mesh(new THREE.ConeGeometry(0.12, 1.4, 5).rotateZ(Math.PI / 2), mat(0x2f3e3a), -1.3, 0, 0));
      for (let i = 0; i < 6; i++) g.add(mesh(new THREE.ConeGeometry(0.05, 0.2, 3), mat(0x8a9a5b), 0.5 - i * 0.2, 0.28, 0));
      animate = t => { g.children[1].rotation.y = Math.sin(t * 4) * 0.4; };
    } else {
      const shell = mesh(new THREE.SphereGeometry(0.9, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.25, 0.55, 1), mat(/hawks/i.test(name) ? 0x8a5f2a : 0x6a8f3a));
      g.add(shell, mesh(new THREE.SphereGeometry(0.28, 8, 6), mat(0x9bb56a), 1.2, 0.05, 0));
      const fl = [];
      for (const [x, z] of [[0.5, 0.95], [0.5, -0.95], [-0.7, 0.7], [-0.7, -0.7]]) { const f = mesh(new THREE.BoxGeometry(0.6, 0.06, 0.3), mat(0x9bb56a), x, 0.05, z); fl.push(f); g.add(f); }
      animate = t => fl.forEach((f, i) => { f.rotation.x = Math.sin(t * 2.4 + (i % 2) * Math.PI) * 0.5 * (i < 2 ? 1 : 0.5); });
      size = 2;
    }
  } else if (kind === "ray") {
    const body = new THREE.Group();
    const wingGeo = new THREE.BufferGeometry().setFromPoints([V(0.8, 0, 0), V(-0.6, 0, 0), V(0, 0, 1.8)]);
    wingGeo.setIndex([0, 1, 2, 0, 2, 1]); wingGeo.computeVertexNormals();
    const col = /blue-spot/i.test(name) ? 0xc29a6b : 0x2b3440;
    const L = mesh(wingGeo, mat(col, { side: THREE.DoubleSide })), R = mesh(wingGeo.clone().scale(1, 1, -1), mat(col, { side: THREE.DoubleSide }));
    body.add(mesh(new THREE.SphereGeometry(0.6, 8, 5).scale(1.4, 0.35, 0.9), mat(col)), L, R);
    body.add(mesh(new THREE.CylinderGeometry(0.04, 0.02, 1.8, 4).rotateZ(Math.PI / 2), mat(col), -1.4, 0, 0));
    if (/manta/i.test(name)) { body.scale.setScalar(1.8); body.add(mesh(new THREE.SphereGeometry(0.5, 8, 5).scale(1.3, 0.2, 0.8), mat(0xf2f4f6), 0, -0.12, 0)); }
    g.add(body);
    animate = t => { L.rotation.x = Math.sin(t * 1.8) * 0.4; R.rotation.x = -Math.sin(t * 1.8) * 0.4; };
    size = /manta/i.test(name) ? 4 : 2;
  } else if (kind === "shark" || kind === "dolphin") {
    const dolphin = kind === "dolphin", hammer = /hammer/i.test(name);
    const col = dolphin ? 0x7d8fa3 : 0x6b7c90, n = hammer ? 3 : dolphin ? 2 : 1;
    const bodies = [];
    for (let i = 0; i < n; i++) {
      const b = new THREE.Group();
      b.add(mesh(new THREE.CapsuleGeometry(0.38, 2.2, 4, 10).rotateZ(Math.PI / 2), mat(col)));
      b.add(mesh(new THREE.ConeGeometry(0.22, 0.75, 4), mat(col), 0.1, 0.55, 0));
      const tail = mesh(new THREE.ConeGeometry(0.3, 0.8, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.25), mat(col), -1.75, 0.05, 0);
      b.add(tail);
      if (hammer) b.add(mesh(new THREE.BoxGeometry(0.3, 0.12, 1.2), mat(col), 1.45, 0, 0));
      if (dolphin) b.add(mesh(new THREE.ConeGeometry(0.1, 0.45, 5).rotateZ(-Math.PI / 2), mat(col), 1.65, -0.08, 0));
      if (/blacktip/i.test(name)) b.add(mesh(new THREE.ConeGeometry(0.05, 0.16, 4), mat(0x111111), 0.1, 0.92, 0));
      for (const z of [0.3, -0.3]) b.add(mesh(new THREE.BoxGeometry(0.5, 0.05, 0.4), mat(col), 0.5, -0.25, z * 1.4));
      b.position.set(-i * 1.2, i * 0.6, i * 1.8);
      bodies.push({ b, tail });
      g.add(b);
    }
    animate = t => bodies.forEach(({ b, tail }, i) => { tail.rotation.y = Math.sin(t * 5 + i) * 0.4; if (dolphin) b.position.y = i * 0.6 + Math.sin(t * 1.6 + i) * 0.5; });
    size = 3;
  } else if (kind === "whale") {
    const shark = /shark/i.test(name), sperm = /sperm/i.test(name);
    const col = shark ? 0x45556a : sperm ? 0x4a4e57 : 0x34495e;
    const w = new THREE.Group();
    w.add(mesh(new THREE.CapsuleGeometry(1.5, 7, 6, 12).rotateZ(Math.PI / 2).scale(1, 0.8, 1), mat(col)));
    if (sperm) w.add(mesh(new THREE.BoxGeometry(2.6, 2.2, 2.2), mat(col), 3.6, 0.1, 0));
    if (shark) for (let i = 0; i < 18; i++) w.add(mesh(new THREE.SphereGeometry(0.1, 5, 4), mat(0xf2f4f6), -3 + rand() * 7, 0.5 + rand() * 0.7, (rand() - 0.5) * 2.2));
    if (!shark) w.add(mesh(new THREE.BoxGeometry(2.4, 0.15, 0.6), mat(0xe8edf2), 1, -1.15, 0));
    const tail = new THREE.Group();
    tail.add(mesh(new THREE.BoxGeometry(0.4, 0.15, 3.4), mat(col)));
    tail.position.set(-5.1, 0, 0);
    w.add(tail);
    for (const z of [1.4, -1.4]) w.add(mesh(new THREE.BoxGeometry(1.6, 0.1, 1.2), mat(col), 1.6, -0.7, z));
    g.add(w);
    animate = t => { tail.rotation.z = Math.sin(t * 1.2) * 0.3; w.rotation.z = Math.sin(t * 0.6) * 0.04; };
    size = 9;
  } else if (kind === "jelly") {
    const col = /comb/i.test(name) ? 0x9fe3ff : /siphono/i.test(name) ? 0xff8fab : 0xc77dff;
    const n = /siphono/i.test(name) ? 8 : 1;
    const bells = [];
    for (let k = 0; k < n; k++) {
      const j = new THREE.Group();
      j.add(mesh(new THREE.SphereGeometry(0.7, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6, transparent: true, opacity: 0.6, depthWrite: false })));
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; j.add(mesh(new THREE.CylinderGeometry(0.02, 0.01, 1.6 + rand(), 3), glowMat(col, 0.8), Math.cos(a) * 0.5, -0.8, Math.sin(a) * 0.5)); }
      j.position.set(-k * 0.9, Math.sin(k) * 0.3, 0);
      if (n > 1) j.scale.setScalar(0.45);
      bells.push(j);
      g.add(j);
    }
    animate = t => bells.forEach((j, k) => { const p = 1 + Math.sin(t * 2.5 + k * 0.6) * 0.12; j.children[0].scale.set(p, 2 - p, p); j.children[0].material.emissiveIntensity = 0.5 + Math.sin(t * 3 + k) * 0.35; });
    size = n > 1 ? 4 : 1.6;
  } else if (kind === "octopus" || kind === "squid") {
    const squid = kind === "squid", giant = /giant/i.test(name), vampire = /vampire/i.test(name), dumbo = /dumbo/i.test(name), dancer = /dancer/i.test(name);
    const col = vampire ? 0x5a1a2e : dumbo ? 0xf4a6b0 : squid ? 0xd64545 : dancer ? 0xe63946 : 0xc4683f;
    const o = new THREE.Group();
    if (dancer) {
      o.add(mesh(new THREE.SphereGeometry(0.8, 10, 6).scale(1.4, 0.3, 1), mat(col, { side: THREE.DoubleSide })));
      o.add(mesh(new THREE.TorusGeometry(0.85, 0.12, 5, 16).rotateX(Math.PI / 2).scale(1.4, 1, 1), mat(0xfff1e6)));
      g.add(o);
      animate = t => { o.rotation.z = Math.sin(t * 2) * 0.3; o.scale.y = 1 + Math.sin(t * 4) * 0.3; };
    } else {
      o.add(mesh(squid ? new THREE.ConeGeometry(0.5, 2.2, 8).rotateZ(-Math.PI / 2) : new THREE.SphereGeometry(0.7, 10, 8).scale(1, 1.2, 1), mat(col), squid ? 0.9 : 0, squid ? 0 : 0.6, 0));
      if (dumbo) for (const z of [0.6, -0.6]) o.add(mesh(new THREE.SphereGeometry(0.3, 6, 4).scale(1, 0.3, 1.4), mat(col), 0, 1.0, z));
      if (squid) o.add(mesh(new THREE.ConeGeometry(0.6, 0.4, 3).rotateZ(-Math.PI / 2).scale(1, 1, 0.15), mat(col), 2.0, 0, 0));
      for (const z of [0.25, -0.25]) o.add(mesh(new THREE.SphereGeometry(giant ? 0.28 : 0.12, 8, 6), mat(0xf2f4f6), squid ? -0.1 : 0.45, squid ? 0.25 : 0.7, z));
      const arms = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, arm = new THREE.Group();
        for (let k = 0; k < 5; k++) arm.add(mesh(new THREE.CylinderGeometry(0.1 - k * 0.016, 0.1 - k * 0.018, 0.42, 5), mat(col), 0, -k * 0.38, 0));
        if (squid) { arm.rotation.z = Math.PI / 2; arm.position.set(-0.3, Math.cos(a) * 0.2, Math.sin(a) * 0.2); }
        else { arm.position.set(Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4); arm.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); }
        arms.push(arm);
        o.add(arm);
      }
      if (giant) o.scale.setScalar(2.2);
      g.add(o);
      animate = t => {
        arms.forEach((arm, i) => { arm.children.forEach((s, k) => { s.rotation.x = Math.sin(t * 3 + i + k * 0.6) * 0.25; }); });
        if (squid && /humboldt/i.test(name)) o.children[0].material.color.setHex(Math.sin(t * 6) > 0.4 ? 0xf2f4f6 : 0xd64545);
        if (!squid) o.position.y = Math.sin(t * 1.5) * 0.3;
      };
    }
    size = /giant/i.test(name) ? 5 : 2;
  } else if (kind === "angler") {
    g.add(mesh(new THREE.SphereGeometry(0.9, 10, 8).scale(1.1, 0.9, 0.8), mat(0x2b2f36)));
    g.add(mesh(new THREE.ConeGeometry(0.5, 0.5, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.3), mat(0x1d2128), -1.1, 0, 0));
    for (let i = 0; i < 7; i++) { const tooth = mesh(new THREE.ConeGeometry(0.04, 0.28, 3), mat(0xf2f4f6), 0.85, 0.05, -0.35 + i * 0.12); tooth.rotation.z = Math.PI; g.add(tooth); }
    const stalk = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), mat(0x2b2f36), 0.4, 1.3, 0);
    stalk.rotation.z = -0.6;
    const bulb = mesh(new THREE.SphereGeometry(0.16, 8, 6), glowMat(0x9fe3ff, 3), 1.05, 1.8, 0);
    const light = new THREE.PointLight(0x9fe3ff, 3, 8, 2);
    light.position.copy(bulb.position);
    g.add(stalk, bulb, light);
    animate = t => { const k = 0.6 + Math.sin(t * 3) * 0.4; bulb.material.emissiveIntensity = 2 + k * 2; light.intensity = 2 + k * 3; };
  } else if (kind === "eel") {
    const col = /gulper/i.test(name) ? 0x1d2128 : /baby/i.test(name) ? 0xc8e6f5 : 0x7b8f3a;
    const segs = [];
    for (let i = 0; i < 10; i++) { const s = mesh(new THREE.SphereGeometry(0.22 - i * 0.012, 6, 5), mat(col), -i * 0.32, 0, 0); segs.push(s); g.add(s); }
    if (/gulper/i.test(name)) g.add(mesh(new THREE.ConeGeometry(0.7, 1.0, 8).rotateZ(Math.PI / 2), mat(col), 0.55, 0, 0));
    animate = t => segs.forEach((s, i) => { s.position.z = Math.sin(t * 4 - i * 0.6) * 0.25 * (i / 10 + 0.3); });
  } else if (kind === "crab") {
    const yeti = /yeti/i.test(name), shrimp = /shrimp|amphipod/i.test(name);
    const col = yeti ? 0xf2f4f6 : shrimp ? 0xff8a65 : 0xd9532c;
    if (shrimp) {
      for (let i = 0; i < 6; i++) g.add(mesh(new THREE.SphereGeometry(0.28 - i * 0.03, 6, 5), mat(col), -i * 0.3, Math.sin(i * 0.5) * 0.15, 0));
      for (let i = 0; i < 2; i++) g.add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.2, 3), mat(col), 0.5, 0.2, i ? 0.1 : -0.1));
      animate = t => { g.rotation.z = Math.sin(t * 3) * 0.08; };
    } else {
      g.add(mesh(new THREE.SphereGeometry(0.6, 8, 6).scale(1, 0.5, 1.2), mat(col)));
      const legs = [];
      for (let i = 0; i < 6; i++) { const z = i < 3 ? 0.7 : -0.7, x = -0.3 + (i % 3) * 0.3; const l = mesh(new THREE.CylinderGeometry(yeti ? 0.08 : 0.05, 0.04, 0.8, 4), mat(col), x, -0.2, z); l.rotation.x = z > 0 ? 0.9 : -0.9; legs.push(l); g.add(l); }
      for (const z of [0.5, -0.5]) g.add(mesh(new THREE.SphereGeometry(0.22, 6, 4).scale(1.4, 0.8, 1), mat(col), 0.75, 0, z));
      animate = t => legs.forEach((l, i) => { l.rotation.y = Math.sin(t * 6 + i) * 0.3; });
    }
    still = true;
  } else if (kind === "seal") {
    const otter = /otter/i.test(name), dugong = /dugong/i.test(name), penguin = /penguin/i.test(name);
    const col = otter ? 0x6b4a2b : dugong ? 0x9aa8b5 : penguin ? 0x1d2128 : 0x8a6f4f;
    const n = otter || penguin ? 2 : 1, bodies = [];
    for (let i = 0; i < n; i++) {
      const b = new THREE.Group();
      b.add(mesh(new THREE.CapsuleGeometry(dugong ? 0.6 : 0.4, dugong ? 2.4 : 1.2, 4, 10).rotateZ(Math.PI / 2), mat(col)));
      if (penguin) b.add(mesh(new THREE.CapsuleGeometry(0.32, 1.0, 4, 8).rotateZ(Math.PI / 2), mat(0xf2f4f6), 0.05, -0.12, 0));
      b.add(mesh(new THREE.SphereGeometry(dugong ? 0.45 : 0.33, 8, 6), mat(col), dugong ? 1.7 : 1.0, 0.1, 0));
      b.add(mesh(new THREE.BoxGeometry(0.2, 0.08, dugong ? 1.4 : 0.8), mat(col), dugong ? -1.8 : -1.0, 0, 0));
      b.position.set(i * -0.4, i * 0.3, i * 1.0);
      bodies.push(b);
      g.add(b);
    }
    animate = t => bodies.forEach((b, i) => { b.rotation.z = Math.sin(t * 2 + i) * 0.15; b.position.y = i * 0.3 + Math.sin(t * 1.3 + i) * 0.3; });
    size = dugong ? 3 : 2;
  } else if (kind === "clam") {
    const top = new THREE.Group();
    const half = new THREE.SphereGeometry(1.0, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.3, 0.5, 0.9);
    g.add(mesh(half.clone().rotateX(Math.PI), mat(0xc9d6df)));
    top.add(mesh(half, mat(0xc9d6df)));
    g.add(top, mesh(new THREE.SphereGeometry(0.95, 10, 6).scale(1.25, 0.12, 0.85), mat(0x4cc0e6, { emissive: 0x1b86d6, emissiveIntensity: 0.4 })));
    animate = t => { top.rotation.z = 0.15 + Math.sin(t * 0.8) * 0.12; };
    still = true; size = 2;
  } else if (kind === "glow") {
    const n = 70, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(rand() - 0.5) * 6, (rand() - 0.5) * 4, (rand() - 0.5) * 6], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: /pressure/i.test(name) ? 0xff8a65 : 0x9fe3ff, size: 0.18, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(pts);
    animate = t => { pts.material.opacity = 0.5 + Math.sin(t * 2) * 0.4; pts.rotation.y = t * 0.2; };
    size = 3;
  } else {
    // things that sit on the seabed: coral, kelp, worms, vents, ruins, wrecks, nodules, sponges, chests
    const s = seabedThing(kind, name, rand);
    g.add(s.group);
    animate = s.animate;
    still = true; size = s.size || 2;
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, animate, still, size };
}

// ================================================================ seabed
function seabedThing(kind, name, rand) {
  const g = new THREE.Group();
  let animate = () => {}, size = 2;
  if (kind === "coral") {
    const cols = /cold/i.test(name) ? [0xf2f4f6, 0xffd6a5] : /elkhorn/i.test(name) ? [0xd4a373, 0xe9c46a] : [0xff5d73, 0xffb347, 0x9b5de5, 0x4cc0e6];
    for (let i = 0; i < 9; i++) {
      const c = coralPiece(cols[i % cols.length], rand, /elkhorn/i.test(name) ? "branch" : null);
      c.position.set((rand() - 0.5) * 3, 0, (rand() - 0.5) * 3);
      g.add(c);
    }
    size = 3;
  } else if (kind === "kelp") {
    const strands = [];
    for (let i = 0; i < 6; i++) { const k = kelpStrand(8 + rand() * 6, rand); k.position.set((rand() - 0.5) * 3, 0, (rand() - 0.5) * 3); strands.push(k); g.add(k); }
    animate = t => strands.forEach((k, i) => k.children.forEach((s, j) => { s.rotation.z = Math.sin(t * 0.9 + i + j * 0.3) * 0.06 * j * 0.2; }));
    size = 6;
  } else if (kind === "worm") {
    if (/pig/i.test(name)) {
      for (let i = 0; i < 3; i++) {
        const p = new THREE.Group();
        p.add(mesh(new THREE.CapsuleGeometry(0.3, 0.8, 4, 8).rotateZ(Math.PI / 2), mat(0xf4c7c3, { transparent: true, opacity: 0.85 })));
        for (let k = 0; k < 4; k++) p.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 4), mat(0xf4c7c3), -0.3 + k * 0.2, -0.35, 0.18));
        for (let k = 0; k < 2; k++) p.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 4), mat(0xf4c7c3), 0.5, 0.3, k ? 0.1 : -0.1));
        p.position.set(i * 1.1 - 1, 0.35, (rand() - 0.5) * 2);
        g.add(p);
      }
      animate = t => g.children.forEach((p, i) => { p.position.x = i * 1.1 - 1 + Math.sin(t * 0.3 + i) * 0.3; });
    } else {
      const plumes = [];
      for (let i = 0; i < 14; i++) {
        const h = 1.2 + rand() * 1.8, x = (rand() - 0.5) * 2.4, z = (rand() - 0.5) * 2.4;
        g.add(mesh(new THREE.CylinderGeometry(0.09, 0.11, h, 6), mat(0xf2f4f6), x, h / 2, z));
        const p = mesh(new THREE.SphereGeometry(0.16, 6, 4).scale(1, 1.6, 1), glowMat(0xe63946, 0.5), x, h + 0.15, z);
        plumes.push(p);
        g.add(p);
      }
      animate = t => plumes.forEach((p, i) => { p.scale.y = 1.4 + Math.sin(t * 2 + i) * 0.3; });
    }
  } else if (kind === "vent") {
    const brine = /brine/i.test(name), white = /white/i.test(name);
    if (brine) {
      g.add(mesh(new THREE.CylinderGeometry(3, 3.2, 0.1, 24), new THREE.MeshStandardMaterial({ color: 0x3a4d8f, roughness: 0.05, metalness: 0.4, emissive: 0x1b2a55, emissiveIntensity: 0.4 }), 0, 0.06, 0));
      g.add(mesh(new THREE.TorusGeometry(3.1, 0.18, 6, 28).rotateX(Math.PI / 2), mat(0xc9b28a), 0, 0.1, 0));
      size = 5;
    } else {
      const h = white ? 6 : 4, col = white ? 0xe8edf2 : 0x2b2f36;
      g.add(mesh(jitter(new THREE.CylinderGeometry(0.4, 1.1, h, 8, 4), 0.15), mat(col), 0, h / 2, 0));
      g.add(mesh(jitter(new THREE.CylinderGeometry(0.25, 0.6, h * 0.6, 7, 3), 0.12), mat(col), 1.0, h * 0.3, 0.4));
      const glow = new THREE.PointLight(0xff7b29, 2.5, 7, 2);
      glow.position.set(0, h + 0.2, 0);
      g.add(glow, mesh(new THREE.SphereGeometry(0.3, 8, 6), glowMat(0xff7b29, 2), 0, h, 0));
      const puffs = [];
      for (let i = 0; i < 10; i++) { const p = mesh(new THREE.SphereGeometry(0.45, 7, 5), new THREE.MeshStandardMaterial({ color: white ? 0xf2f4f6 : 0x111418, transparent: true, opacity: 0.6, depthWrite: false }), 0, h, 0); puffs.push(p); g.add(p); }
      animate = t => {
        puffs.forEach((p, i) => { const k = (t * 0.35 + i / puffs.length) % 1; p.position.set(Math.sin(i * 3 + k * 4) * k * 0.8, h + k * 6, Math.cos(i * 2) * k * 0.6); p.scale.setScalar(0.6 + k * 2.2); p.material.opacity = 0.65 * (1 - k); });
        glow.intensity = 2 + Math.sin(t * 5) * 0.5;
      };
      size = 5;
    }
  } else if (kind === "ruin") {
    const stone = mat(0xc9b28a), dark = mat(0x9c8a6a);
    if (/sphinx/i.test(name)) {
      g.add(mesh(new THREE.BoxGeometry(2.6, 0.9, 1.0), stone, 0, 0.45, 0));
      g.add(mesh(new THREE.BoxGeometry(0.8, 1.0, 0.9), stone, 1.1, 1.3, 0));
      g.add(mesh(new THREE.BoxGeometry(0.9, 0.9, 1.3), dark, 1.15, 1.5, 0));
    } else if (/anchor/i.test(name)) {
      const a = mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.35, 3), stone, 0, 0.6, 0);
      a.rotation.x = Math.PI / 2;
      g.add(a, mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.4, 8).rotateX(Math.PI / 2), mat(0x45556a), 0, 0.9, 0));
    } else {
      for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(1.2, 0.6, 0.8), i % 2 ? stone : dark, (i - 1.5) * 1.3, 0.3 + (i === 1 ? 0.6 : 0), (rand() - 0.5)));
      g.add(mesh(new THREE.CylinderGeometry(0.35, 0.4, 2.5, 8), stone, -1.5, 1.25, 1.2));
    }
    g.traverse(o => { if (o.isMesh) o.rotation.z += (rand() - 0.5) * 0.15; });
  } else if (kind === "wreck") {
    const rust = mat(0x8a4b2a), dark = mat(0x4a3424);
    if (/locomotive/i.test(name)) {
      g.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 2.6, 10).rotateZ(Math.PI / 2), rust, 0, 1.0, 0));
      g.add(mesh(new THREE.BoxGeometry(1.0, 1.4, 1.3), dark, -1.5, 1.1, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.7, 8), dark, 1.0, 1.8, 0));
      for (const x of [-1, 0, 1]) for (const z of [0.6, -0.6]) g.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 10).rotateX(Math.PI / 2), dark, x, 0.4, z));
    } else if (/motor/i.test(name)) {
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Group();
        for (const x of [-0.55, 0.55]) b.add(mesh(new THREE.TorusGeometry(0.3, 0.07, 5, 10), dark, x, 0.3, 0));
        b.add(mesh(new THREE.BoxGeometry(1.0, 0.25, 0.25), rust, 0, 0.55, 0));
        b.position.set(i * 0.2, i * 0.15, i * 0.7 - 0.7);
        g.add(b);
      }
    } else {   // the Titanic's bow
      const hull = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(6, 0), new THREE.Vector2(9, 1.5), new THREE.Vector2(9.5, 4), new THREE.Vector2(0, 4)]);
      const geo = new THREE.ExtrudeGeometry(hull, { depth: 2.6, bevelEnabled: false }).translate(-4, 0, -1.3);
      g.add(mesh(geo, mat(0x3a2a22)));
      g.add(mesh(new THREE.BoxGeometry(9.5, 0.12, 2.7), rust, 0.5, 4, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 6), rust, 3, 5.5, 0));
      for (let i = 0; i < 18; i++) {   // rusticles: hanging rust, made by bacteria eating the iron
        const r = mesh(new THREE.ConeGeometry(0.12, 0.6, 4), mat(0xb35a2a), -3 + rand() * 9, 3.7, (rand() - 0.5) * 2.4);
        r.rotation.x = Math.PI;
        g.add(r);
      }
      g.rotation.z = 0.05;
      size = 8;
    }
  } else if (kind === "nodule") {
    for (let i = 0; i < 28; i++) g.add(mesh(new THREE.IcosahedronGeometry(0.15 + rand() * 0.25, 0), mat(0x1d2128), (rand() - 0.5) * 5, 0.1, (rand() - 0.5) * 5));
    size = 4;
  } else if (kind === "sponge") {
    const xeno = /xeno/i.test(name);
    if (xeno) g.add(mesh(jitter(new THREE.SphereGeometry(0.7, 8, 6), 0.2), mat(0xd4a373), 0, 0.5, 0));
    else {
      const pts = [0, 0.3, 0.45, 0.5, 0.55, 0.6, 0.5].map((r, i) => new THREE.Vector2(r, i * 0.5));
      g.add(mesh(new THREE.LatheGeometry(pts, 14), new THREE.MeshStandardMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, wireframe: false, emissive: 0x9fe3ff, emissiveIntensity: 0.25, depthWrite: false })));
    }
  } else if (kind === "chest") {
    g.add(mesh(new THREE.BoxGeometry(1.2, 0.7, 0.8), mat(0x6b4a2b), 0, 0.35, 0));
    g.add(mesh(new THREE.BoxGeometry(1.25, 0.3, 0.85), mat(0x8a5f2a), 0, 0.85, 0));
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.2, 0.5), glowMat(0xffd23f, 0.9), 0, 0.75, 0));
  }
  return { group: g, animate, size };
}

export function coralPiece(color, rand, type) {
  const g = new THREE.Group();
  const t = type || ["branch", "brain", "fan", "tube"][Math.floor(rand() * 4)];
  if (t === "branch") {
    const add = (from, dir, len, r, depth) => {
      const to = from.clone().addScaledVector(dir, len);
      const m = mesh(new THREE.CylinderGeometry(r * 0.7, r, len, 5), mat(color));
      m.position.copy(from).addScaledVector(dir, len / 2);
      m.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
      g.add(m);
      if (depth > 0) for (let i = 0; i < 2; i++) add(to, dir.clone().add(V((rand() - 0.5) * 1.2, 0.3, (rand() - 0.5) * 1.2)).normalize(), len * 0.7, r * 0.7, depth - 1);
    };
    add(V(0, 0, 0), V(0, 1, 0), 0.6 + rand() * 0.4, 0.12, 3);
  } else if (t === "brain") {
    g.add(mesh(jitter(new THREE.SphereGeometry(0.5 + rand() * 0.5, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.08), mat(color)));
  } else if (t === "fan") {
    const fan = mesh(new THREE.CircleGeometry(0.8 + rand() * 0.6, 9, 0, Math.PI), mat(color, { side: THREE.DoubleSide }));
    fan.rotation.y = rand() * Math.PI;
    g.add(fan);
  } else {
    for (let i = 0; i < 5; i++) { const h = 0.4 + rand() * 0.9; g.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, h, 6, 1, true), mat(color, { side: THREE.DoubleSide }), (rand() - 0.5) * 0.6, h / 2, (rand() - 0.5) * 0.6)); }
  }
  return g;
}

export function kelpStrand(height, rand) {
  const g = new THREE.Group();
  let parent = g;
  const segs = 10, h = height / segs;
  for (let i = 0; i < segs; i++) {
    const s = new THREE.Group();
    s.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, h, 4), mat(0x7a6a2a), 0, h / 2, 0));
    const leaf = mesh(new THREE.BoxGeometry(0.5, h * 0.9, 0.04), mat(i % 2 ? 0x8a7b2a : 0x6b8e23), 0.3 * (i % 2 ? 1 : -1), h / 2, 0);
    leaf.rotation.z = (i % 2 ? -1 : 1) * 0.4 + (rand() - 0.5) * 0.3;
    s.add(leaf);
    s.position.y = i ? h : 0;
    parent.add(s);
    parent = s;
  }
  return g;
}

/** A rounded rock. */
export function rock(size, color, rand) {
  const m = mesh(jitter(new THREE.DodecahedronGeometry(size, 0), size * 0.25), mat(color));
  m.scale.set(1 + rand() * 0.5, 0.5 + rand() * 0.4, 1 + rand() * 0.4);
  m.rotation.y = rand() * 6;
  return m;
}

/** The research ship's hull, seen from under the water. */
export function shipHull() {
  const g = new THREE.Group();
  const hull = new THREE.Shape([new THREE.Vector2(-14, 0), new THREE.Vector2(12, 0), new THREE.Vector2(16, 2.5), new THREE.Vector2(-14, 2.5)]);
  g.add(mesh(new THREE.ExtrudeGeometry(hull, { depth: 8, bevelEnabled: false }).translate(0, 0, -4), mat(0x1d3c63)));
  g.add(mesh(new THREE.BoxGeometry(30, 0.6, 8.1), mat(0xe63946), 0, 0.2, 0));
  g.add(mesh(new THREE.BoxGeometry(2, 1.5, 0.5), mat(0x45556a), -13, -0.6, 0));   // rudder
  return g;
}
