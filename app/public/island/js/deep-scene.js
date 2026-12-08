/* THE DEEP: the underwater 3D view (loaded instead of scene.js with ?world=deep).
   Each dive gets its own seabed (reef, kelp, wreck, ruins, vents, abyss, trench) and water that darkens with the
   site's real depth. Your submarine glides forward as you study; every discovery appears beside it with its name,
   and joins the scene when you find it. Level 1 and the zone ends are assembly levels: the old submarine below your island,
   then each new submarine under the research ship, piece by piece. It reads the game state; the rules live in engine.js. */
import * as THREE from "three";
import { OrbitControls } from "../vendor/three/addons/OrbitControls.js";
import { mat, mesh, textSprite, hash, srand } from "./models.js";
import { buildSub, makeCreature, coralPiece, kelpStrand, rock, shipHull } from "./deep-models.js";

const CW = window.CW;
const UNTOUCHED = { mission: 0, stage: "working", step: 0, progress: 0, session: null };
const TRACK = 130, SURFACE = 26, CRUISE = -3;
const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

/** How the water looks at a depth: colour, how far you can see, and how much sunlight is left (0..1). */
function water(depth, look) {
  const stops = [[0, 0x46c7e0], [30, 0x1f95c4], [120, 0x125f8f], [400, 0x0a2c4f], [1000, 0x04132a], [4000, 0x01060f]];
  let i = 0;
  while (i < stops.length - 2 && depth > stops[i + 1][0]) i++;
  const [d0, c0] = stops[i], [d1, c1] = stops[i + 1];
  const k = Math.min(1, Math.max(0, Math.log(1 + depth - d0) / Math.log(1 + d1 - d0)));
  const color = new THREE.Color(c0).lerp(new THREE.Color(c1), k);
  if (look === "ice") color.lerp(new THREE.Color(0x9fd8f0), 0.3);
  if (look === "vent") color.lerp(new THREE.Color(0x1a0d06), 0.25);
  const sun = Math.max(0, Math.min(1, 1 - Math.log10(Math.max(depth, 8) / 8) / 2.3));
  return { color, sun, near: 8 + sun * 20, far: 60 + sun * 110 };
}

/** Seabed height at (x, z) for a level: gentle dunes, with the walls of holes and trenches. */
function groundAt(x, z, look, seed) {
  let y = -10 + Math.sin(x * 0.07 + seed) * 1.2 + Math.cos(z * 0.09 + seed * 2) * 1.0 + Math.sin((x + z) * 0.21 + seed) * 0.35;
  if (look === "trench") y += -4 + Math.min(18, Math.max(0, Math.abs(z) - 14) * 1.4);   // steep walls on both sides
  if (look === "blue") y += Math.max(0, z - 18) * 1.1;
  if (look === "lagoon") y += Math.max(0, -z - 10) * 0.6;
  return y;
}

const SAND = { lagoon: 0xeedfb4, reef: 0xe9d8a6, blue: 0xd8c896, ruins: 0xd9c79c, kelp: 0x9c8f6a, wreck: 0x8f8a7a, twilight: 0x6b6f75,
  vent: 0x2b2f36, abyss: 0x4f4a44, trench: 0x3a3833, ice: 0xdfe9f0, ship: 0xc9b98f };

function create(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const flash = document.createElement("div");
  flash.className = "scene-flash";
  container.appendChild(flash);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1f95c4);
  scene.fog = new THREE.Fog(0x1f95c4, 20, 150);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 900);
  camera.position.set(-14, 4, 16);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 6;
  controls.maxDistance = 70;
  controls.maxPolarAngle = Math.PI * 0.6;
  controls.autoRotateSpeed = 0.3;
  let idleUntil = performance.now() + 12000;
  controls.addEventListener("start", () => { idleUntil = performance.now() + 15000; });

  // ---- light: a sun from above (fades with depth), soft fill so it's never too dark to play, and the sub's lamps
  const hemi = new THREE.HemisphereLight(0x9fe3ff, 0x2b4a5a, 1.0);
  const sun = new THREE.DirectionalLight(0xe6f7ff, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
  const fill = new THREE.AmbientLight(0x4a6a8a, 0.5);
  scene.add(hemi, sun, sun.target, fill);

  // ---- the surface seen from below, and sun rays
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(600, 600, 60, 60).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
  surface.position.y = SURFACE;
  scene.add(surface);
  const rays = new THREE.Group();
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.04, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.6 + (i % 3) * 0.4, 2.5 + (i % 4), 46, 8, 1, true), rayMat);
    r.position.set(-30 + i * 12, SURFACE - 22, -12 + (i % 3) * 10);
    r.rotation.z = 0.25;
    r.userData.phase = i;
    rays.add(r);
  }
  scene.add(rays);

  // ---- marine snow and plankton: drifting specks everywhere (more of them, and glowing, the deeper you go)
  const SNOW = 900, snowPos = new Float32Array(SNOW * 3);
  for (let i = 0; i < SNOW; i++) snowPos.set([(Math.random() - 0.5) * 120, (Math.random() - 0.5) * 50, (Math.random() - 0.5) * 120], i * 3);
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xe6f7ff, size: 0.09, transparent: true, opacity: 0.6, depthWrite: false }));
  scene.add(snow);
  const GLOW = 160, glowPos = new Float32Array(GLOW * 3);
  for (let i = 0; i < GLOW; i++) glowPos.set([(Math.random() - 0.5) * 90, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 90], i * 3);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute("position", new THREE.BufferAttribute(glowPos, 3));
  const glowDots = new THREE.Points(glowGeo, new THREE.PointsMaterial({ color: 0x7ff0ff, size: 0.22, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(glowDots);

  // ---- bubbles from the sub
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const bubbles = Array.from({ length: 50 }, () => {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.09 + Math.random() * 0.1, 6, 4), bubbleMat);
    b.visible = false;
    scene.add(b);
    return { b, life: 0, v: new THREE.Vector3() };
  });
  let bubbleNext = 0, bubbleI = 0;
  function bubble(at, n = 1, spread = 0.3) {
    for (let k = 0; k < n; k++) {
      const p = bubbles[bubbleI++ % bubbles.length];
      p.b.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread));
      p.v.set((Math.random() - 0.5) * 0.4, 1.4 + Math.random(), (Math.random() - 0.5) * 0.4);
      p.life = 1;
      p.b.visible = true;
    }
  }

  // ---- ambient fish schools (sunlit and twilight water only)
  const schools = [0xff8a3d, 0x4cc0e6, 0xffd23f].map((color, si) => {
    const n = 26, inst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.12, 0.5, 4).rotateZ(-Math.PI / 2), mat(color), n);
    const seeds = Array.from({ length: n }, () => [Math.random() * 6.28, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.4 + Math.random() * 0.3]);
    scene.add(inst);
    return { inst, seeds, center: new THREE.Vector3(20 + si * 40, -2 + si * 2, (si - 1) * 14) };
  });

  // ---- floating labels and sparkles
  const labels = [];
  function floatText(text, pos, color = "#0f6aae") {
    const s = textSprite(text, color);
    s.material.fog = false;
    s.position.copy(pos);
    scene.add(s);
    labels.push({ s, t: 0 });
  }
  const sparkles = [];
  function burst(pos, colors = [0xffd23f, 0x4cc0e6, 0xff7b54, 0x9be564], n = 26) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.12), new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
      m.position.copy(pos);
      scene.add(m);
      sparkles.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 5, (Math.random() - 0.2) * 4, (Math.random() - 0.5) * 5), t: 0 });
    }
  }
  const silt = [];
  function siltCloud(pos) {
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.4 + Math.random() * 0.5, 6, 4), new THREE.MeshStandardMaterial({ color: 0x8a7b5a, transparent: true, opacity: 0.5, depthWrite: false }));
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3));
      scene.add(m);
      silt.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 0.6, (Math.random() - 0.5) * 2), t: 0 });
    }
  }

  // ================================================================ a level's world
  function ghostOf(sub) {
    const meshes = [];
    sub.group.traverse(o => { if (o.isMesh) meshes.push(o); });
    meshes.forEach(m => { m.userData.real = m.material; });
    const ghost = new THREE.MeshBasicMaterial({ color: 0x9fe3ff, wireframe: true, transparent: true, opacity: 0.35 });
    const chunk = i => Math.min(7, Math.floor((i / meshes.length) * 8));
    let shown = -1;
    return {
      show(n, animate) {
        if (n === shown) return;
        meshes.forEach((m, i) => {
          const on = chunk(i) < n;
          m.material = on ? m.userData.real : ghost;
          if (on && animate && chunk(i) === n - 1) m.userData.pop = 1;
        });
        shown = n;
      },
      meshes,
    };
  }

  function buildWorld(index) {
    const L = CW.LEVELS[index], placeId = L.kind === "dive" ? L.to : L.from, place = CW.PLACES[placeId];
    const look = L.kind === "upgrade" ? "ship" : place.look, depth = L.kind === "upgrade" ? 30 : place.depth;
    const seed = (hash(placeId) % 1000) / 100, rand = srand(hash(placeId + index));
    const group = new THREE.Group(), anims = [];
    const ground = (x, z) => groundAt(x, z, look, seed);

    // seabed
    const geo = new THREE.PlaneGeometry(340, 160, 85, 40).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position, colors = [], base = new THREE.Color(SAND[look] || 0xe9d8a6), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + 60, z = pos.getZ(i);
      pos.setXYZ(i, x, ground(x, z) + (rand() - 0.5) * 0.25, z);
      c.copy(base).multiplyScalar(0.85 + rand() * 0.25);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const bed = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
    bed.receiveShadow = true;
    group.add(bed);

    const place_ = (obj, x, z, lift = 0) => { obj.position.set(x, ground(x, z) + lift, z); group.add(obj); return obj; };
    const away = () => { let z; do z = (rand() - 0.5) * 90; while (Math.abs(z) < 7); return z; };
    const xs = n => Array.from({ length: n }, () => -40 + rand() * 220);

    // rocks everywhere
    const rockCol = { vent: 0x1d2128, abyss: 0x3a3833, trench: 0x2b2a27, twilight: 0x4a4e57, ice: 0xbfd3e0 }[look] || 0x8a8070;
    for (const x of xs(look === "trench" ? 40 : 24)) place_(rock(0.6 + rand() * 2.2, rockCol, rand), x, away(), -0.3);

    if (["lagoon", "reef", "blue", "ruins", "ship"].includes(look)) {   // coral gardens, sea grass and anemones
      const cols = [0xff5d73, 0xffb347, 0x9b5de5, 0x4cc0e6, 0xffd23f, 0x2bb673, 0xff8fab];
      for (const x of xs(look === "reef" ? 90 : 40)) {
        const z = away(), k = coralPiece(cols[Math.floor(rand() * cols.length)], rand);
        k.scale.setScalar(0.8 + rand() * 1.6);
        place_(k, x, z, -0.1);
      }
      for (const x of xs(30)) {
        const tuft = new THREE.Group();
        for (let i = 0; i < 6; i++) { const b = mesh(new THREE.BoxGeometry(0.06, 0.8 + rand() * 0.8, 0.2), mat(0x4f9d3a), (rand() - 0.5) * 0.8, 0.5, (rand() - 0.5) * 0.8); b.rotation.z = (rand() - 0.5) * 0.4; tuft.add(b); }
        place_(tuft, x, away());
        anims.push(t => { tuft.rotation.z = Math.sin(t * 1.2 + x) * 0.08; });
      }
    }
    if (look === "kelp") {
      for (const x of xs(70)) {
        const k = kelpStrand(10 + rand() * 18, rand);
        place_(k, x, away());
        anims.push(t => k.traverse(s => { if (s.isGroup && s !== k) s.rotation.z = Math.sin(t * 0.8 + x * 0.3) * 0.05; }));
      }
    }
    if (look === "ruins") {
      for (const x of xs(16)) {
        const col = new THREE.Group();
        const h = 1 + rand() * 4;
        col.add(mesh(new THREE.CylinderGeometry(0.45, 0.5, h, 8), mat(0xc9b28a), 0, h / 2, 0));
        if (rand() > 0.5) col.add(mesh(new THREE.BoxGeometry(1.3, 0.4, 1.3), mat(0xb5a07a), 0, h, 0));
        col.rotation.z = (rand() - 0.5) * 0.4;
        place_(col, x, away());
      }
      for (const x of xs(20)) place_(mesh(new THREE.BoxGeometry(1.5, 0.7, 1), mat(0xc9b28a)), x, away(), 0.2).rotation.y = rand() * 3;
    }
    if (look === "wreck") {   // the wreck lies across the route, halfway along
      const w = makeCreature("wreck", place.name.includes("Titanic") ? "Titanic bow" : "hull").group;
      if (!place.name.includes("Titanic")) {
        w.add(mesh(new THREE.BoxGeometry(22, 4, 5), mat(0x5a4030), 0, 2, 0));
        w.add(mesh(new THREE.BoxGeometry(4, 3, 3), mat(0x4a3424), -4, 5, 0));
        w.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 8, 6), mat(0x4a3424), 4, 7, 0));
      } else w.scale.setScalar(2.2);
      w.rotation.set(0.05, 0.4, 0.12);
      place_(w, 70, -16, -1);
      for (const x of xs(14)) place_(mesh(new THREE.BoxGeometry(1 + rand(), 0.8, 1), mat(0x6b4a2b)), x, away(), 0.3).rotation.y = rand() * 3;
    }
    if (look === "vent") {
      for (const x of xs(8)) { const v = makeCreature("vent", "chimney " + x); place_(v.group, x, away()); anims.push(v.animate); }
      for (const x of xs(10)) { const w = makeCreature("worm", "tubes " + x); place_(w.group, x, away()); anims.push(w.animate); }
    }
    if (look === "abyss" || look === "trench") {
      for (const x of xs(14)) place_(makeCreature("nodule", "n" + x).group, x, away());
      for (const x of xs(10)) place_(makeCreature("sponge", "glass sponge " + x).group, x, away());
    }
    if (look === "twilight") for (const x of xs(10)) place_(makeCreature("sponge", "glass sponge " + x).group, x, away());
    if (look === "ship" || look === "lagoon") {   // the research ship (or your jetty) above
      if (look === "ship") { const h = shipHull(); h.position.set(4, SURFACE - 2.6, 0); group.add(h); }
      else {
        for (let i = 0; i < 6; i++) group.add(mesh(new THREE.CylinderGeometry(0.25, 0.3, 40, 6), mat(0x6b4a2b), -8 + i * 4, ground(-8 + i * 4, -6) + 20, -6));
        group.add(mesh(new THREE.BoxGeometry(24, 0.4, 3), mat(0x8a5f2a), 2, SURFACE + 0.4, -6));
      }
    }
    return { index, group, look, depth, kind: L.kind, ground, water: water(depth, look), anims };
  }

  // ================================================================ the submarine(s)
  let W = null, sub = null, sub2 = null, ghost = null, cable = null, shownF = null, snap = false;
  let cur = { key: "", c: null, label: null }, seen = [];

  const headlight = new THREE.SpotLight(0xfff3c4, 0, 45, 0.55, 0.6, 1);
  const subGlow = new THREE.PointLight(0x9fe3ff, 0, 20, 1);
  scene.add(headlight, headlight.target, subGlow);
  function setSub(tier) {
    if (sub) sub.group.removeFromParent();
    sub = buildSub(tier);
    scene.add(sub.group);
    if (!cable) { cable = mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 4), mat(0x2b2f36)); scene.add(cable); }
  }
  function clearCur() { if (cur.c) cur.c.group.removeFromParent(); if (cur.label) cur.label.removeFromParent(); cur = { key: "", c: null, label: null }; }
  function clearSeen() { seen.forEach(x => x.c.group.removeFromParent()); seen = []; }

  /** A discovery that has been found stays in the scene: still things on the seabed, swimmers roaming. */
  function addSeen(item, at, i) {
    const c = makeCreature(item.prop, item.name);
    c.group.position.copy(at);
    if (c.still) c.group.position.y = W.ground(at.x, at.z) - 0.1;
    scene.add(c.group);
    seen.push({ c, home: at.clone(), phase: i * 1.7, r: 6 + (i % 3) * 3 + c.size });
  }

  function ensureWorld(s) {
    if (W && W.index === s.mission) return;
    const first = !W;
    if (W) { W.group.removeFromParent(); W.group.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
    clearCur();
    clearSeen();
    W = buildWorld(s.mission);
    scene.add(W.group);
    scene.background.copy(W.water.color);   // a new dive: the right water at once
    const L = CW.LEVELS[s.mission];
    if (sub2) { sub2.group.removeFromParent(); sub2 = null; ghost = null; }
    if (L.kind === "repair" || L.kind === "upgrade") {
      // the new sub (or the bell) is being assembled; in an upgrade, your current sub hangs beside it
      sub2 = buildSub(L.tierAfter);
      ghost = ghostOf(sub2);
      scene.add(sub2.group);
      setSub(L.kind === "upgrade" ? CW.tierOf(s) : 1);
      sub.group.visible = L.kind === "upgrade";
    } else {
      setSub(CW.tierOf(s));
      sub.group.visible = true;
      // finds already made in this dive
      const done = s.stage === "working" ? s.step : L.items.length;
      L.items.slice(0, done).forEach((it, i) => {
        if (it.prop && it.prop !== "none") addSeen(it, new THREE.Vector3((i / 8) * TRACK + 8, CRUISE + (i % 3) - 1, ((i % 2) ? 1 : -1) * (6 + i)), i);
      });
    }
    W.big = Math.max(1, (sub2 || sub).len / 9);   // big subs: the camera steps back (and you can see further)
    controls.maxDistance = 70 * W.big;
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40 });
    sun.shadow.camera.updateProjectionMatrix();
    shownF = null;
    snap = true;
    if (!first) { flash.classList.remove("on"); void flash.offsetWidth; flash.classList.add("on"); }
  }

  // ================================================================ reacting to the game
  let alarmT = 0, jump = 0;
  CW.on("collect", ({ item }) => {
    if (!W) return;
    jump = 1;
    if (W.kind === "dive" && cur.c) {
      const at = cur.c.group.position.clone();
      floatText(`+ ${item.name}!`, at.clone().add(new THREE.Vector3(0, cur.c.size * 0.6 + 1.5, 0)), "#0f6aae");
      burst(at.clone().add(new THREE.Vector3(0, 1, 0)));
      // it joins the scene: hand it over to the "seen" list where it keeps swimming
      seen.push({ c: cur.c, home: at, phase: seen.length * 1.7, r: 6 + (seen.length % 3) * 3 + cur.c.size });
      if (cur.label) cur.label.removeFromParent();
      cur = { key: "", c: null, label: null };
    } else if (sub2) {
      const at = sub2.group.position.clone().add(new THREE.Vector3(0, 2.5, 0));
      floatText(`+ ${item.name}!`, at, "#0f6aae");
      burst(at, [0xffd23f, 0x9fe3ff, 0xff7b54, 0xffffff], 34);
    } else if (sub) {
      floatText(`+ ${item.name}!`, sub.group.position.clone().add(new THREE.Vector3(0, 3, 0)), "#0f6aae");
    }
  });
  CW.on("penalty", e => {
    alarmT = 2.5;
    const at = (sub && sub.group.visible ? sub.group : sub2 ? sub2.group : null);
    if (!at) return;
    siltCloud(at.position);
    floatText(e.added ? `+${e.added} min` : "max +6 min", at.position.clone().add(new THREE.Vector3(0, 3.5, 0)), "#c0392b");
  });
  CW.on("mission_done", () => {
    const at = sub2 ? sub2.group.position : sub ? sub.group.position : new THREE.Vector3();
    burst(at.clone().add(new THREE.Vector3(0, 3, 0)), undefined, 46);
    bubble(at, 30, 3);
  });

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  let introT = -1;
  function intro() { introT = 0; }

  // ================================================================ every frame
  const clock = new THREE.Clock(), tmp = new THREE.Vector3(), prevTarget = controls.target.clone();
  let t = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;
    if (!container.clientWidth) return;
    const s = (CW.state && CW.state()) || UNTOUCHED;
    ensureWorld(s);
    const L = CW.LEVELS[s.mission], working = s.stage === "working", item = working ? CW.itemOf(s) : null;
    const studying = !!s.session;

    // ---- the water: colour, fog and sunlight for this depth (a little brighter than real life, it's a game)
    const w = W.water;
    scene.background.lerp(w.color, Math.min(1, dt * 2));
    scene.fog.color.copy(scene.background);
    scene.fog.near = w.near * W.big;
    scene.fog.far = w.far * W.big;
    sun.intensity = 0.2 + 1.05 * w.sun;
    hemi.intensity = 0.35 + 0.5 * w.sun;
    fill.intensity = 0.45 + 0.2 * (1 - w.sun);
    surface.visible = W.depth <= 130;
    rays.visible = w.sun > 0.35;
    rays.children.forEach(r => { r.material.opacity = 0.035 * w.sun; r.rotation.z = 0.25 + Math.sin(t * 0.3 + r.userData.phase) * 0.06; });
    const sp = surface.geometry.attributes.position;
    if (surface.visible) { for (let i = 0; i < sp.count; i += 1) sp.setY(i, Math.sin(sp.getX(i) * 0.08 + t) * 0.4 + Math.cos(sp.getZ(i) * 0.06 + t * 0.8) * 0.4); sp.needsUpdate = true; }
    glowDots.material.opacity = (1 - w.sun) * (0.55 + Math.sin(t * 1.7) * 0.25);
    snow.material.opacity = 0.25 + (1 - w.sun) * 0.45;

    // ---- where the sub is: gliding along the dive as you study; hanging under the ship in an upgrade
    const targetF = W.kind === "dive" ? (working ? CW.missionProgress(s) : 1) : 0;
    if (shownF === null || Math.abs(targetF - shownF) > 0.25) shownF = targetF;
    else shownF += (targetF - shownF) * Math.min(1, dt * 2);
    const subPos = new THREE.Vector3();
    let focus;
    if (W.kind === "dive") {
      const x = shownF * TRACK;
      const descend = smooth(shownF, 0, 0.06), ascend = working ? 0 : 1;
      const floor = W.ground(x, 0);
      const cruise = Math.max(floor + 4.5, CRUISE);
      subPos.set(x, lerp(SURFACE - 3, cruise, descend), 0);
      if (ascend) subPos.y = lerp(cruise, SURFACE - 6, 0.35);   // dive done: rising back toward the ship
      subPos.y += Math.sin(t * 0.9) * 0.25;
      sub.group.position.copy(subPos);
      sub.group.rotation.set(Math.sin(t * 0.7) * 0.03, 0, Math.sin(t * 0.5) * 0.04 + (descend < 1 ? -0.25 * (1 - descend) : 0));
      focus = subPos.clone();
    } else {
      // assembly: the new sub (or bell) on the bed of the lagoon / under the ship
      const at = new THREE.Vector3(2, W.kind === "repair" ? W.ground(2, 0) + 1.6 : 2, 0);
      const done = working ? s.step : L.items.length;
      ghost.show(done, true);
      sub2.group.position.copy(at);
      sub2.group.position.y += working ? 0 : Math.sin(t * 0.9) * 0.3;
      sub2.group.rotation.y = W.kind === "upgrade" ? t * 0.15 : 0;
      ghost.meshes.forEach(m => { if (m.userData.pop > 0) { m.userData.pop = Math.max(0, m.userData.pop - dt * 1.5); m.scale.setScalar(1 + Math.sin(m.userData.pop * Math.PI) * 0.35); } });
      if (sub.group.visible) {
        sub.group.position.set(-6, 7 + Math.sin(t * 0.8) * 0.3, -12);   // your current sub waits behind, on its cable
        sub.group.rotation.y = -0.4;
      }
      focus = at.clone();
    }
    // the cable from the ship or jetty, for bells and bathyspheres
    const hung = sub.group.visible && sub.cable ? sub.group : sub2 && sub2.cable && !working ? sub2.group : null;
    cable.visible = !!hung;
    if (hung) {
      const top = hung.position.y + 1.3, h = SURFACE - top;
      cable.scale.set(1, Math.max(0.1, h), 1);
      cable.position.set(hung.position.x, top + h / 2, hung.position.z);
    }

    // ---- the sub: propellers turn and bubbles stream while you study; lamps glow in the dark; red alarm on distractions
    if (alarmT > 0) alarmT -= dt;
    for (const target of [sub, sub2]) {
      if (!target) continue;
      target.props.forEach(p => { p.rotation.x += dt * (studying || target === sub2 ? 14 : 2); });
      target.lamps.forEach(l => {
        if (!l.material.emissive) return;   // still a wireframe ghost (being built)
        l.material.emissive.setHex(alarmT > 0 && Math.sin(t * 14) > 0 ? 0xff3b30 : 0xfff3c4);
        l.material.emissiveIntensity = 0.6 + (1 - w.sun) * 2.2;
      });
    }
    // headlights: the darker the water, the more they matter
    const lit = sub.group.visible ? sub.group : sub2 ? sub2.group : null;
    if (lit) {
      const dark = 1 - w.sun;
      headlight.intensity = dark * 45 * (alarmT > 0 && Math.sin(t * 14) > 0 ? 0.3 : 1);
      headlight.position.copy(lit.localToWorld(tmp.set(1.5, 0, 0)));
      headlight.target.position.copy(lit.localToWorld(tmp.set(12, -6, 0)));
      subGlow.intensity = dark * 14 * W.big;
      subGlow.distance = 20 * W.big;
      subGlow.position.copy(lit.position).add(tmp.set(0, 2, 0));
    }
    if (studying && sub.group.visible && t > bubbleNext) {
      bubbleNext = t + 0.12;
      bubble(sub.group.localToWorld(new THREE.Vector3(-(sub.len / 2 + 0.3), 0, 0)), 1);
    }
    bubbles.forEach(p => {
      if (!p.b.visible) return;
      p.life -= dt * 0.25;
      p.b.position.addScaledVector(p.v, dt);
      p.b.position.x += Math.sin(t * 3 + p.life * 10) * dt * 0.3;
      if (p.life <= 0 || p.b.position.y > SURFACE) p.b.visible = false;
    });

    // ---- the discovery you're working on: it appears beside the sub, with its name
    const wantKey = W.kind === "dive" && working && item && item.prop && item.prop !== "none" ? `${s.mission}/${s.step}` : "";
    if (wantKey !== cur.key) {
      clearCur();
      if (wantKey) {
        const c = makeCreature(item.prop, item.name);
        scene.add(c.group);
        const label = textSprite(`${item.icon}  ${item.name}`, "#0f2a44", "rgba(255,255,255,0.88)");
        label.scale.multiplyScalar(0.7);
        label.material.fog = false;
        if (c.still) c.group.scale.setScalar(1.6);
        c.base = c.still ? 1.6 : 1.4;   // the find you are working on is shown a little larger
        scene.add(label);
        cur = { key: wantKey, c, label, born: t };
      } else cur.key = wantKey;
    }
    if (cur.c) {
      const c = cur.c, k = Math.min(1, (t - cur.born) / 2);
      const bow = sub.len / 2;
      if (c.still) c.group.position.set(subPos.x + bow + 7, W.ground(subPos.x + bow + 7, 5), 5);
      else {
        // a slow loop in front of the sub, on the camera's side, so you can watch it
        const r = 3 + c.size * 0.45, a = t * 0.3;
        c.group.position.set(subPos.x + bow + 3 + Math.cos(a) * r, subPos.y + 0.5 + Math.sin(t * 0.6) * 0.8, 3 + W.big + Math.sin(a) * r * 0.5);
        c.group.rotation.y = -a - Math.PI / 2;
      }
      c.group.scale.setScalar(k * (c.base || 1));
      c.animate(t, dt);
      cur.label.position.copy(c.group.position).add(new THREE.Vector3(0, c.size * 0.55 + 1.4, 0));
      cur.label.material.opacity = k;
    }
    seen.forEach((x, i) => {
      x.c.animate(t + x.phase, dt);
      if (x.c.still) return;
      const a = t * 0.12 + x.phase;
      x.c.group.position.set(x.home.x + Math.cos(a) * x.r, x.home.y + Math.sin(t * 0.4 + i) * 1.5, x.home.z + Math.sin(a) * x.r * 0.6);
      x.c.group.rotation.y = -a - Math.PI / 2;
    });
    W.anims.forEach(f => f(t, dt));

    // ---- ambient schools, snow, glowing plankton
    const dummy = new THREE.Object3D();
    schools.forEach((sc, si) => {
      sc.inst.visible = w.sun > 0.2;
      if (!sc.inst.visible) return;
      sc.seeds.forEach(([a0, r, y, spd], i) => {
        const a = a0 + t * spd;
        dummy.position.set(sc.center.x + Math.cos(a) * r * 2, sc.center.y + y + Math.sin(t + a0) * 0.3, sc.center.z + Math.sin(a) * r);
        dummy.rotation.y = -a - Math.PI / 2;
        dummy.updateMatrix();
        sc.inst.setMatrixAt(i, dummy.matrix);
      });
      sc.inst.instanceMatrix.needsUpdate = true;
      sc.center.x = 20 + si * 40 + Math.sin(t * 0.05 + si) * 20;
    });
    const sp2 = snowGeo.attributes.position;
    for (let i = 0; i < SNOW; i++) {
      let y = sp2.getY(i) - dt * 0.35;
      if (y < -25) y += 50;
      sp2.setY(i, y);
    }
    sp2.needsUpdate = true;
    snow.position.set(focus.x, focus.y, focus.z);
    glowDots.position.copy(snow.position);
    glowDots.rotation.y = t * 0.02;

    labels.forEach((l, i) => { l.t += dt; l.s.position.y += dt * 0.8; l.s.material.opacity = 1 - smooth(l.t, 1.2, 2.2); if (l.t > 2.2) { l.s.removeFromParent(); labels.splice(i, 1); } });
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const p = sparkles[i];
      p.t += dt;
      p.v.multiplyScalar(1 - dt * 1.2);
      p.m.position.addScaledVector(p.v, dt);
      p.m.rotation.x += dt * 5;
      if (p.t > 1.6) { p.m.removeFromParent(); sparkles.splice(i, 1); }
    }
    for (let i = silt.length - 1; i >= 0; i--) {
      const p = silt[i];
      p.t += dt;
      p.m.position.addScaledVector(p.v, dt);
      p.m.scale.setScalar(1 + p.t);
      p.m.material.opacity = 0.5 * (1 - p.t / 3);
      if (p.t > 3) { p.m.removeFromParent(); silt.splice(i, 1); }
    }

    // ---- camera: follows the sub; arriving somewhere new, a three-quarter view
    if (jump > 0) jump = Math.max(0, jump - dt * 2);
    if (introT >= 0) {
      introT = Math.min(1, introT + dt / 4.5);
      const k = smooth(introT, 0, 1);
      camera.position.lerpVectors(new THREE.Vector3(focus.x - 30, SURFACE + 18, 40), new THREE.Vector3(focus.x - 13, focus.y + 4, 15), k);
      if (introT >= 1) introT = -1;
    }
    controls.target.lerp(focus, snap ? 1 : Math.min(1, dt * 1.5));
    if (snap && introT < 0) {
      camera.position.copy(focus).add(tmp.set(W.kind === "dive" ? -13 : -12, 4.5, W.kind === "dive" ? 15 : 14).multiplyScalar(W.big));
      snap = false;
    } else if (introT < 0) camera.position.add(tmp.subVectors(controls.target, prevTarget));
    prevTarget.copy(controls.target);
    if (camera.position.y < W.ground(camera.position.x, camera.position.z) + 1.5) camera.position.y = W.ground(camera.position.x, camera.position.z) + 1.5;
    if (camera.position.y > SURFACE - 1) camera.position.y = SURFACE - 1;
    controls.autoRotate = performance.now() > idleUntil && introT < 0;
    controls.update();
    sun.position.copy(focus).add(tmp.set(12, 50, 18));
    sun.target.position.copy(focus);
    renderer.render(scene, camera);
  }

  frame();
  return { intro };
}

const container = document.getElementById("scene");
try {
  CW.scene = create(container);
} catch (error) {
  container.innerHTML = `<p class="scene-error">The 3D sea couldn't start here (${error.message}). The rest still works.</p>`;
  console.error(error);
}
