/* The 3D view. Each level gets its own world from world.js (where you leave from, where you're heading,
   your boat, a shipyard if you're building one); this file runs the camera, sky, sea and life, and
   animates the level as you study:
     repair   - level 1: the wreck on the beach, rebuilt item by item
     raft     - level 2: the first crossing, salvaging a raft that grows behind the boat
     voyage   - sailing port to port; finds float ahead, animals swim alongside, weather passes
     shipyard - your next boat appears on the slipway, part by part
   It reads the game state; the rules live in engine.js. */
import * as THREE from "three";
import { OrbitControls } from "../vendor/three/addons/OrbitControls.js";
import { mat, mesh, winMat, lampMat, textSprite, glowTexture, person, makeBeachProp, makeFloater, makeAnimal, buildBoat, buildRaft, distantIsland } from "./models.js";
import { world, heightAt, buildWorld, disposeWorld, ghostMat, HOME, BOAT_SPOT, LAUNCH_SPOT, MAN_SPOT, BEACH_SPOTS } from "./world.js";

const CW = window.CW;
const UNTOUCHED = { mission: 0, stage: "working", step: 0, progress: 0, session: null };
const smooth = THREE.MathUtils.smoothstep;
const FLOATS = new Set(["logs", "crate", "barrel", "bottle", "net", "buoy", "chest", "amphora", "sack", "fishing", "tarp"]);
const ANIMALS = new Set(["dolphin", "whale", "turtle", "fish"]);

function create(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const flash = document.createElement("div");   // a soft white fade between levels
  flash.className = "scene-flash";
  container.appendChild(flash);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcdeefb, 160, 520);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1600);
  camera.position.set(25, 14, 27);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(5, 1, 4);
  controls.enableDamping = true;
  controls.minDistance = 8;
  controls.maxDistance = 110;
  controls.maxPolarAngle = Math.PI * 0.45;
  controls.autoRotateSpeed = 0.25;
  let idleUntil = performance.now() + 12000, follow = null;
  controls.addEventListener("start", () => { idleUntil = performance.now() + 15000; follow = null; });

  // ---- sky dome, sun with a soft glow, moon and stars: all centred on the camera
  const sky = new THREE.Group();
  scene.add(sky);
  const skyU = { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
  sky.add(new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.02, 0.55, h)), 1.0); }",
  })));
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff1b8, fog: false }));
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  sunGlow.scale.setScalar(170);
  const moonDisc = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), new THREE.MeshBasicMaterial({ color: 0xeef3ff, fog: false }));
  const starPos = [];
  for (let i = 0; i < 800; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.9);
    starPos.push(650 * Math.sin(ph) * Math.cos(th), 650 * Math.cos(ph), 650 * Math.sin(ph) * Math.sin(th));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
  sky.add(sunDisc, sunGlow, moonDisc, stars);

  const hemi = new THREE.HemisphereLight(0xbfe9ff, 0xf2d29b, 0.9);
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 200 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  const moon = new THREE.DirectionalLight(0x9db8ff, 0);
  scene.add(hemi, sun, sun.target, moon, moon.target);

  // ---- a faceted sea that travels with you: see-through over sand, deep blue in open water
  const SEA_SIZE = 1000, SEA_SEG = 130, SPACING = SEA_SIZE / SEA_SEG;
  const seaGeo = new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE, SEA_SEG, SEA_SEG).rotateX(-Math.PI / 2);
  const seaPos = seaGeo.attributes.position;
  const base = Float32Array.from(seaPos.array);
  seaGeo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(seaPos.count * 4), 4));
  const seaCol = seaGeo.attributes.color;
  const shallow = new THREE.Color(0x48e0d2), mid = new THREE.Color(0x1aa3d6), ocean = new THREE.Color(0x0e5fa8), tc = new THREE.Color();
  const seaOffset = new THREE.Vector2(NaN, NaN);
  function paintSea(ox, oz) {
    for (let i = 0; i < seaPos.count; i++) {
      const x = base[i * 3] + ox, z = base[i * 3 + 2] + oz;
      let d = Infinity, r = Infinity;
      for (const isle of world.isles) { d = Math.min(d, isle.frac(x, z)); r = Math.min(r, Math.hypot(x - isle.cx, z - isle.cz) - isle.R); }
      tc.copy(shallow).lerp(mid, smooth(d, 1.15, 2.1)).lerp(ocean, smooth(r, 45, 200));
      seaCol.setXYZW(i, tc.r, tc.g, tc.b, 0.42 + 0.58 * smooth(d, 1.0, 1.9));
    }
    seaCol.needsUpdate = true;
  }
  const seaMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, flatShading: true, roughness: 0.3, metalness: 0.05 });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.receiveShadow = true;
  scene.add(sea);
  const wave = (x, z, t) => {
    let r = Infinity;
    for (const isle of world.isles) r = Math.min(r, Math.hypot(x - isle.cx, z - isle.cz) - isle.R);
    return (0.12 + 0.6 * smooth(r, 5, 55)) * (Math.sin(x * 0.16 + t * 1.1) * 0.6 + Math.sin(z * 0.21 + t * 0.85) * 0.5 + Math.sin((x + z) * 0.33 + t * 1.6) * 0.25) - 0.15;
  };

  const crests = new THREE.InstancedMesh(new THREE.ConeGeometry(0.6, 0.06, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }), 90);
  const crestData = Array.from({ length: 90 }, () => {
    const a = Math.random() * Math.PI * 2, r = 32 + Math.random() * 90;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, phase: Math.random() * 6, rot: Math.random() * Math.PI };
  });
  scene.add(crests);

  for (const [x, z, size, palms] of [[-230, 160, 22, 4], [120, -280, 12, 2], [-310, -150, 18, 2], [520, 120, 20, 3], [430, 420, 14, 2]]) {
    const isle = distantIsland(size, palms);
    isle.position.set(x, 0, z);
    scene.add(isle);
  }

  // ---- levels 1 and 2: the wreck, its finds, the raft; and the castaway, who's in every level
  const M1 = CW.LEVELS[0].items, M2 = CW.LEVELS[1].items;
  const beachProps = {}, beachHome = {};
  for (const it of M1) {
    const [x, z] = BEACH_SPOTS[it.id], spot = HOME.onShore(x, z);
    const pr = makeBeachProp(it.id);
    pr.position.copy(spot);
    pr.rotation.y = Math.random() * Math.PI;
    scene.add(pr);
    beachProps[it.id] = pr;
    beachHome[it.id] = spot;
  }
  const floaters = {};
  for (const it of M2) {
    if (!FLOATS.has(it.prop)) continue;
    floaters[it.id] = makeFloater(it.id === "fishing" ? "fishing" : it.id === "tarp" ? "tarp" : it.prop);
    floaters[it.id].visible = false;
    scene.add(floaters[it.id]);
  }
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.2, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(marker);
  const B = buildBoat();
  B.boat.position.copy(BOAT_SPOT);
  B.boat.rotation.order = "YXZ";
  scene.add(B.boat);
  const R = buildRaft();
  R.raft.rotation.order = "YXZ";
  scene.add(R.raft);
  const towGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const tow = new THREE.Line(towGeo, new THREE.LineBasicMaterial({ color: 0x6d4c35 }));
  scene.add(tow);
  const man = person({ hammer: true });
  scene.add(man.group);
  const partOf = id => B.parts[id] || R.parts[id];

  // ---- life: crabs, gulls, clouds, fish
  const crabs = [0, 1, 2].map(i => {
    const c = new THREE.Group();
    c.add(mesh(new THREE.SphereGeometry(0.25, 7, 5).scale(1, 0.5, 0.8), mat(0xe4572e)));
    for (const s of [-1, 1]) c.add(mesh(new THREE.SphereGeometry(0.1, 5, 4), mat(0xe4572e), s * 0.3, 0.05, 0.15));
    for (const s of [-1, 1]) c.add(mesh(new THREE.SphereGeometry(0.04, 5, 4), mat(0x111111), s * 0.08, 0.15, 0.18));
    scene.add(c);
    return { c, a: i * 2.1, speed: 0.08 + i * 0.03, d: 0.86 + i * 0.03 };
  });
  const gullMat = mat(0xffffff, { side: THREE.DoubleSide });
  const gulls = Array.from({ length: 6 }, (_, i) => {
    const g = new THREE.Group();
    const wing = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.25, 0, 0), new THREE.Vector3(0.1, 0, 0.7)]);
    wing.setIndex([0, 1, 2]);
    wing.computeVertexNormals();
    const l = new THREE.Mesh(wing, gullMat), r = new THREE.Mesh(wing, gullMat);
    r.scale.z = -1;
    g.add(l, r, new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 3, 6).rotateZ(Math.PI / 2), gullMat));
    scene.add(g);
    return { g, l, r, a: i * 1.3, rad: 14 + i * 4, h: 12 + i * 1.5, speed: 0.12 + i * 0.02 };
  });
  const clouds = new THREE.Group();
  scene.add(clouds);
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const puff = mesh(new THREE.IcosahedronGeometry(3 + Math.random() * 3, 0), mat(0xffffff), k * 3.2 - 6, Math.random() * 1.8, Math.random() * 2.5);
      puff.castShadow = false;
      puff.receiveShadow = false;
      c.add(puff);
    }
    const ang = (i / 14) * Math.PI * 2, r = 110 + (i % 4) * 45;
    c.position.set(Math.cos(ang) * r, 40 + (i % 3) * 12, Math.sin(ang) * r);
    clouds.add(c);
  }
  const fish = mesh(new THREE.ConeGeometry(0.18, 0.7, 5).rotateZ(-Math.PI / 2), mat(0xffb703));
  fish.visible = false;
  scene.add(fish);
  let fishT = -1, nextFish = 6;
  const fishFrom = new THREE.Vector3();

  // Clouds that rain: grey for distractions, a friendly squall for the rain finds
  function rainCloud(color, puffs) {
    const g = new THREE.Group();
    for (let k = 0; k < puffs; k++) g.add(mesh(new THREE.IcosahedronGeometry(1.2 + Math.random() * 0.6, 0), mat(color), k * 1.2 - puffs * 0.45, Math.random() * 0.4, Math.random() * 0.6));
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const p = new THREE.Vector3((Math.random() - 0.5) * puffs, -Math.random() * 4, (Math.random() - 0.5) * 1.5);
      pts.push(p, p.clone().add(new THREE.Vector3(0, -0.4, 0)));
    }
    const drops = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x9ec9ff }));
    g.add(drops);
    g.traverse(o => { o.castShadow = false; });
    g.visible = false;
    scene.add(g);
    return { g, drops };
  }
  const storm = rainCloud(0x6c7a89, 4), squall = rainCloud(0xb8c4d0, 6);
  let stormT = 0;
  // Wind: white streaks racing past the boat
  const windPts = [];
  for (let i = 0; i < 26; i++) {
    const p = new THREE.Vector3((Math.random() - 0.5) * 30, 1 + Math.random() * 6, (Math.random() - 0.5) * 20);
    windPts.push(p, p.clone().add(new THREE.Vector3(2.5, 0, 0)));
  }
  const wind = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(windPts), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  wind.visible = false;
  scene.add(wind);
  // A white wake behind boats under way
  const wakeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-1, 0, -0.35), new THREE.Vector3(-1, 0, 0.35)]);
  wakeGeo.setIndex([0, 1, 2]);
  const wake = new THREE.Mesh(wakeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(wake);
  // Funnel smoke
  const puffs = Array.from({ length: 36 }, () => {
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshBasicMaterial({ color: 0xd8dde3, transparent: true, opacity: 0, depthWrite: false }));
    p.visible = false;
    scene.add(p);
    return { p, t: 1, v: new THREE.Vector3() };
  });
  let puffNext = 0, puffI = 0;

  // Floating labels and sparkles
  const labels = [];
  function floatText(text, pos, color) {
    const s = textSprite(text, color);
    s.position.copy(pos);
    scene.add(s);
    labels.push({ s, t: 0 });
  }
  const sparkles = [];
  function burst(pos, colors = [0xffd23f, 0xff7b54, 0x8ecae6, 0x9be564], n = 24) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.12), new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
      m.position.copy(pos);
      scene.add(m);
      sparkles.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 6), t: 0 });
    }
  }

  // ---- the current level's world
  let W = null, snap = false, L2 = null;
  let cur = { key: "", kind: null, obj: null, animal: null };   // the find you're working on, from level 3 on
  function clearCur() { if (cur.obj) cur.obj.removeFromParent(); cur = { key: "", kind: null, obj: null, animal: null }; }
  function ensureWorld(s) {
    if (W && W.index === s.mission) return;
    const first = !W;
    if (W) disposeWorld(W);
    clearCur();
    W = buildWorld(s.mission);
    scene.add(W.group);
    seaOffset.set(NaN, NaN);
    const size = W.ship ? Math.max(W.ship.len, W.newShip ? W.newShip.len : 0) : 6;
    const S = Math.max(34, size * 0.9 + 12);
    Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S });
    sun.shadow.camera.updateProjectionMatrix();
    controls.maxDistance = 110 + size * 1.5;
    if (W.index === 1) {
      const landing = W.dest.atEdge(W.faceD, 1.3).setY(0.1), dir = new THREE.Vector3().subVectors(landing, LAUNCH_SPOT).setY(0).normalize();
      L2 = { landing, dir, heading: Math.atan2(-dir.z, dir.x) };
    }
    snap = W.index >= 2;
    shownF = null;
    if (!first) { flash.classList.remove("on"); void flash.offsetWidth; flash.classList.add("on"); }
  }
  const shipPart = () => (W.yard ? W.yard.parts[Math.max(0, W.yard.shown - 1)] : null);

  // ---- reacting to the game
  const flights = [], pops = [];
  CW.on("collect", ({ item, mission }) => {
    if (!W) return;
    jump = 1;
    if (mission <= 1) {
      const part = partOf(item.id);
      const pr = mission === 0 ? beachProps[item.id] : floaters[item.id];
      const from = pr ? pr.position.clone() : B.boat.position.clone().add(new THREE.Vector3(0, 3, 0));
      const to = (part && part.parent === R.raft ? R.raft : B.boat).localToWorld(new THREE.Vector3(0, 1.2, 0));
      flights.push({ pr, part, from, to, t: 0 });
      floatText(`+ ${item.name}!`, from.clone().add(new THREE.Vector3(0, 2, 0)), "#1b7a3d");
      burst(from.clone().add(new THREE.Vector3(0, 0.6, 0)));
      if (mission === 0) follow = { target: from.clone().lerp(B.boat.position, 0.5), until: performance.now() + 4000 };
      return;
    }
    if (W.kind === "voyage") {
      const deck = W.ship.group.localToWorld(W.ship.helm.clone().add(new THREE.Vector3(0, 0.6, 0)));
      const at = cur.obj ? cur.obj.position.clone() : deck.clone();
      if (cur.obj && FLOATS.has(cur.kind)) {
        flights.push({ pr: cur.obj, part: null, from: at.clone(), to: deck, t: 0, dispose: true });
        cur = { key: "", kind: null, obj: null, animal: null };   // the next find appears; this one flies aboard
      }
      floatText(`+ ${item.name}!`, at.clone().add(new THREE.Vector3(0, 2.5, 0)), "#1b7a3d");
      burst(at.clone().add(new THREE.Vector3(0, 0.8, 0)));
    } else if (W.yard) {
      const p = shipPart(), at = p ? p.m.getWorldPosition(new THREE.Vector3()) : W.yard.center.clone();
      floatText(`+ ${item.name}!`, at.clone().add(new THREE.Vector3(0, 3, 0)), "#1b7a3d");
      burst(at.clone().add(new THREE.Vector3(0, 1, 0)), [0xd4a373, 0xffd23f, 0xfaedcd, 0x8ecae6], 36);
    }
  });
  CW.on("penalty", e => {
    stormT = 3;
    storm.g.position.copy(man.group.position).add(new THREE.Vector3(0, 6, 0));
    floatText(e.added ? `+${e.added} min` : "max +6 min", man.group.position.clone().add(new THREE.Vector3(0, 3, 0)), "#c0392b");
  });
  CW.on("mission_done", ({ mission }) => {
    if (mission === 0) launchT = 0;
    const at = W && W.yard ? W.yard.center : W && W.ship ? W.ship.group.position : B.boat.position;
    burst(at.clone().add(new THREE.Vector3(0, 3, 0)), undefined, 40);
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

  let introT = -1, launchT = -1, jump = 0, shownF = null;
  const introFrom = new THREE.Vector3(120, 80, 140), introTo = new THREE.Vector3(25, 14, 27);
  function intro() {
    introT = 0;
    camera.position.copy(introFrom);
  }

  const clock = new THREE.Clock();
  const dayTop = new THREE.Color(0x46b3ee), dayBottom = new THREE.Color(0xd2f1fb);
  const duskTop = new THREE.Color(0x5a6fb5), duskBottom = new THREE.Color(0xffc49b);
  const nightTop = new THREE.Color(0x0a1733), nightBottom = new THREE.Color(0x24406b), duskSun = new THREE.Color(0xffa26b);
  const dummy = new THREE.Object3D(), prevTarget = controls.target.clone(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  let t = 0, shownKey = "";

  function frame() {
    requestAnimationFrame(frame);
    if (CW.cutscene) return;   // the story (js/cutscene.js) has the screen
    const dt = Math.min(clock.getDelta(), 0.1);
    t += dt;
    const s = (CW.state && CW.state()) || UNTOUCHED;   // before sign-up, show the island as it starts
    if (!container.clientWidth) return;
    ensureWorld(s);
    const working = s.stage === "working", item = working ? CW.itemOf(s) : null;

    // ---- real time of day (sunrise 6, sunset 18:30), unless the test panel picks one
    const now = new Date(), hour = CW.forceHour ?? now.getHours() + now.getMinutes() / 60;
    const elev = Math.sin(((hour - 6) / 12.5) * Math.PI);
    const day = smooth(elev, -0.15, 0.25), dusk = Math.max(0, 1 - Math.abs(elev) * 4) * 0.9;
    skyU.top.value.copy(nightTop).lerp(dayTop, day).lerp(duskTop, dusk * 0.5);
    skyU.bottom.value.copy(nightBottom).lerp(dayBottom, day).lerp(duskBottom, dusk);
    scene.fog.color.copy(skyU.bottom.value);
    const sunAngle = ((hour - 6) / 12.5) * Math.PI;
    sky.position.copy(camera.position);
    sunDisc.position.set(Math.cos(sunAngle) * 480, Math.sin(sunAngle) * 340, 220);
    sunGlow.position.copy(sunDisc.position);
    sunGlow.material.opacity = Math.min(1, day + dusk) * 0.9;
    moonDisc.position.set(-Math.cos(sunAngle) * 480, -Math.sin(sunAngle) * 340 + 60, -220);
    moonDisc.visible = day < 0.6;
    sun.color.setHex(0xfff0d0).lerp(duskSun, dusk * 0.8);
    // Nights stay bright and readable, just bluer: this is a game, not a horror film
    sun.intensity = 1.9 * day;
    hemi.intensity = 0.7 + 0.3 * day;
    hemi.color.setHex(day > 0.5 ? 0xbfe9ff : 0x8aa2e0);
    moon.intensity = 0.9 * (1 - day);
    stars.material.opacity = 1 - day;
    seaMat.color.setScalar(0.7 + 0.3 * day);
    winMat.emissiveIntensity = (1 - day) * 1.1;
    lampMat.emissiveIntensity = 0.3 + (1 - day) * 1.4;
    for (const f of W.fires) {
      f.light.intensity = (1 - day) * (2.2 + Math.sin(t * 13) * 0.3 + Math.sin(t * 7) * 0.2);
      f.flame.scale.set(1 + Math.sin(t * 11) * 0.08, 1 + Math.sin(t * 9) * 0.15, 1 + Math.cos(t * 10) * 0.08);
    }
    W.torches.forEach((tc2, i) => {
      tc2.light.intensity = (1 - day) * (1.6 + Math.sin(t * 12 + i) * 0.3);
      tc2.f.scale.setScalar(1 + Math.sin(t * 10 + i * 2) * 0.12);
    });

    // ---- progress along this level's crossing, smoothed
    const atSea = W.kind === "raft" || W.kind === "voyage";
    const targetF = atSea ? (working ? CW.missionProgress(s) : 1) : 0;
    if (shownF === null || Math.abs(targetF - shownF) > 0.25) shownF = targetF;
    else shownF += (targetF - shownF) * Math.min(1, dt * 2);
    const swell = atSea && shownF > 0.05 && shownF < 0.95 ? 2.2 : 1;   // bigger rolls in open water
    let focus = null, heading = 0, shipLen = 6;   // where the camera should look, and which way the boat points

    // ================================================================ levels 1 and 2
    B.boat.visible = W.index <= 1;
    R.raft.visible = false;
    tow.visible = false;
    if (W.index <= 1) {
      const floating = W.index === 1 || s.stage !== "working";
      if (launchT >= 0 && launchT < 1) launchT = Math.min(1, launchT + dt / 4);
      const lk = floating ? THREE.MathUtils.smootherstep(launchT < 0 ? 1 : launchT, 0, 1) : 0;
      const boatPos = new THREE.Vector3().lerpVectors(BOAT_SPOT, LAUNCH_SPOT, lk);
      heading = -0.62;
      if (W.index === 1) {
        boatPos.lerpVectors(LAUNCH_SPOT, L2.landing, smooth(shownF, 0, 1) * 0.15 + shownF * 0.85);
        heading = L2.heading;
      }
      B.boat.position.copy(boatPos);
      B.boat.position.y += floating ? Math.sin(t * 1.4) * 0.12 * swell : 0;
      B.boat.rotation.set(floating ? Math.sin(t * 1.1) * 0.04 * swell : 0.06, heading, floating ? Math.sin(t * 0.9) * 0.05 * swell : -0.12 * (1 - lk));
      B.flag.rotation.y = Math.sin(t * 4) * 0.4;

      // Finished repairs and finds (instantly on load, animated when you earn them)
      const key = `${s.mission}/${s.stage}/${s.step}`;
      if (key !== shownKey) {
        shownKey = key;
        const done1 = W.index > 0 ? M1.length : working ? s.step : M1.length;
        const done2 = W.index < 1 ? 0 : working ? s.step : M2.length;
        const flying = id => flights.some(f => f.part && f.part === partOf(id));
        M1.forEach((it, i) => {
          if (!flying(it.id)) { B.parts[it.id].visible = i < done1; beachProps[it.id].visible = W.index === 0 && i >= done1; }
        });
        M2.forEach((it, i) => {
          const part = partOf(it.id);
          if (part && !flying(it.id)) part.visible = i < done2;
          if (floaters[it.id] && !flights.some(f => f.pr === floaters[it.id])) floaters[it.id].visible = W.index === 1 && working && i === s.step;
        });
        B.hole.visible = done1 < 1;
        B.cracks.visible = done1 < 6;
        B.hull.material = done1 >= 6 ? B.hullNew : B.hullOld;
        R.parts.rig.visible = false;
      }
      if (W.index === 1) for (const id in beachProps) if (!flights.some(f => f.pr === beachProps[id])) beachProps[id].visible = false;

      // The raft, towed behind on the crossing
      if (W.index === 1) {
        R.raft.visible = R.parts.logs1.visible;
        const towed = B.boat.localToWorld(tmp.set(-7, -0.15, 0));
        R.raft.position.copy(towed);
        R.raft.position.y = Math.sin(t * 1.2 + 1) * 0.1 * swell;
        R.raft.rotation.set(Math.sin(t * 1.0) * 0.03 * swell, heading, Math.sin(t * 0.8) * 0.04 * swell);
        tow.visible = R.raft.visible;
        if (tow.visible) {
          const tp = towGeo.attributes.position;
          const a1 = B.boat.localToWorld(tmp.set(-2.6, 0.5, 0)), a2 = R.raft.localToWorld(tmp2.set(1.9, 0.3, 0));
          tp.setXYZ(0, a1.x, a1.y, a1.z);
          tp.setXYZ(1, a2.x, a2.y, a2.z);
          tp.needsUpdate = true;
        }
      }

      // The castaway: hammers on the beach in level 1, rides in the boat in level 2
      if (W.index === 0) {
        const busy = !!s.session;
        man.group.position.set(MAN_SPOT.x, MAN_SPOT.y + Math.max(0, Math.sin(jump * Math.PI)) * 1.2, MAN_SPOT.z);
        man.group.lookAt(B.boat.position.x, MAN_SPOT.y, B.boat.position.z);
        man.armR.rotation.x = busy ? -1.2 + Math.sin(t * 9) * 0.9 : Math.sin(t * 1.5) * 0.1;
        man.armL.rotation.x = busy ? -0.4 : Math.sin(t * 1.5 + 1) * 0.1;
        if (busy && Math.sin(t * 9) > 0.98) burst(B.boat.position.clone().add(new THREE.Vector3(0, 0.8, 0)), [0xd4a373, 0xfaedcd], 10);
      } else {
        man.group.position.copy(B.boat.localToWorld(tmp.set(-0.8, 0.45 + Math.max(0, Math.sin(jump * Math.PI)) * 0.8, 0)));
        man.group.rotation.set(0, heading + Math.PI / 2, 0);
        man.armR.rotation.x = s.session ? -0.9 + Math.sin(t * 3) * 0.3 : Math.sin(t * 1.5) * 0.1;
        man.armL.rotation.x = 0;
      }

      // What you're working on: a gold ring on the beach, or a find bobbing ahead of the bow
      marker.visible = false;
      if (item && W.index === 0 && beachProps[item.id].visible) {
        const pr = beachProps[item.id], home = beachHome[item.id];
        marker.visible = true;
        marker.position.set(home.x, home.y + 0.06, home.z);
        if (!flights.some(f => f.pr === pr)) pr.position.y = home.y + (s.session ? Math.abs(Math.sin(t * 2.5)) * 0.25 : 0);
      } else if (item && W.index === 1 && floaters[item.id] && !flights.some(f => f.pr === floaters[item.id])) {
        const fl = floaters[item.id];
        const ahead = B.boat.position.clone().addScaledVector(L2.dir, 11).add(tmp.set(L2.dir.z, 0, -L2.dir.x).multiplyScalar(3));
        fl.position.set(ahead.x, Math.sin(t * 1.6) * 0.12, ahead.z);
        fl.rotation.y = t * 0.2;
        marker.visible = true;
        marker.position.set(ahead.x, 0.12, ahead.z);
      }
      squall.g.visible = !!(item && item.prop === "rain" && s.session && W.index === 1);
      if (squall.g.visible) squall.g.position.copy(B.boat.position).add(tmp.set(0, 7, 0));
      wind.visible = false;
      focus = W.index === 1 ? B.boat.position.clone().addScaledVector(L2.dir, 3).setY(1)
        : s.stage === "done" ? B.boat.position.clone().lerp(new THREE.Vector3(5, 1, 4), 0.35)
          : follow && performance.now() < follow.until ? follow.target : new THREE.Vector3(5, 1, 4);
    } else {
      for (const id in beachProps) if (!flights.some(f => f.pr === beachProps[id])) beachProps[id].visible = false;
      for (const id in floaters) if (!flights.some(f => f.pr === floaters[id])) floaters[id].visible = false;
    }

    // ================================================================ voyages, from level 3 on
    const ship = W.ship;
    if (ship) shipLen = ship.len;
    if (W.kind === "voyage") {
      const k = smooth(shownF, 0, 1) * 0.15 + shownF * 0.85;
      const pos = new THREE.Vector3().lerpVectors(W.start, W.landing, k);
      heading = Math.atan2(-W.dir.z, W.dir.x);
      const roll = 1 / (1 + ship.len * 0.08);   // big ships roll less
      ship.group.position.set(pos.x, Math.sin(t * 1.4) * 0.12 * swell * roll, pos.z);
      ship.group.rotation.set(Math.sin(t * 1.1) * 0.04 * swell * roll, heading, Math.sin(t * 0.9) * 0.05 * swell * roll, "YXZ");
      ship.group.rotation.order = "YXZ";

      // The current find: something floating ahead, an animal alongside, or weather
      const key = item ? `${W.index}/${s.step}` : "";
      if (cur.key !== key) {
        clearCur();
        cur.key = key;
        if (item && FLOATS.has(item.prop)) { cur.kind = item.prop; cur.obj = makeFloater(item.prop); scene.add(cur.obj); }
        else if (item && ANIMALS.has(item.prop)) { cur.kind = item.prop; cur.animal = makeAnimal(item.prop); cur.obj = cur.animal.group; scene.add(cur.obj); }
        else if (item) cur.kind = item.prop;
      }
      const side = ship.width / 2;
      marker.visible = false;
      if (cur.obj && FLOATS.has(cur.kind)) {
        const ahead = pos.clone().addScaledVector(W.dir, ship.len * 0.5 + 9).addScaledVector(W.perp, -3);
        cur.obj.position.set(ahead.x, Math.sin(t * 1.6) * 0.12, ahead.z);
        cur.obj.rotation.y = t * 0.2;
        marker.visible = true;
        marker.position.set(ahead.x, 0.12, ahead.z);
        marker.scale.setScalar(1);
      } else if (cur.animal) {
        const a = cur.animal, g = a.group;
        g.rotation.y = heading;
        if (cur.kind === "dolphin") {
          g.position.copy(pos).addScaledVector(W.perp, -(side + 3.5)).addScaledVector(W.dir, Math.sin(t * 0.3) * 3 + ship.len * 0.2);
          a.parts.forEach((p, i) => { const ph = t * 2.4 + i * 1.3; p.position.y = Math.sin(ph) * 1.3 - 0.35; p.rotation.z = Math.cos(ph) * 0.7; });
        } else if (cur.kind === "whale") {
          g.position.copy(pos).addScaledVector(W.perp, -(side + 12)).addScaledVector(W.dir, 4);
          const up = Math.max(0, Math.sin(t * 0.4));
          a.parts[0].position.y = -1.6 + up * 1.4;
          a.parts[0].rotation.z = Math.cos(t * 0.4) * 0.08;
          if (up > 0.97 && Math.random() < 0.08) burst(g.position.clone().add(tmp.set(0, 1.5, 0)), [0xffffff, 0xcfeffd], 14);
        } else if (cur.kind === "turtle") {
          g.position.copy(pos).addScaledVector(W.perp, -(side + 2.5)).addScaledVector(W.dir, ship.len * 0.15);
          a.parts[0].position.y = -0.12 + Math.sin(t * 1.5) * 0.05;
        } else if (cur.kind === "fish") {
          g.position.copy(pos).addScaledVector(W.perp, side + 3.5);
          a.parts.forEach((p, i) => { const ph = t * 3 + i * 0.9; p.position.y = Math.max(-0.4, Math.sin(ph) * 1.1); p.rotation.z = Math.cos(ph) * 0.9; });
        }
      }
      squall.g.visible = cur.kind === "rain" && !!s.session;
      if (squall.g.visible) { squall.g.position.copy(pos).add(tmp.set(0, 7 + ship.height, 0)); squall.g.scale.setScalar(Math.max(1, ship.len / 8)); }
      wind.visible = cur.kind === "wind" && !!s.session;
      if (wind.visible) {
        wind.position.copy(pos).addScaledVector(W.dir, ((t * 18) % 30) - 15);
        wind.rotation.y = heading;
        wind.scale.setScalar(Math.max(1, ship.len / 12));
      }

      // The captain at the helm
      const helm = ship.group.localToWorld(tmp.copy(ship.helm));
      man.group.position.set(helm.x, helm.y + Math.max(0, Math.sin(jump * Math.PI)) * 0.8, helm.z);
      man.group.rotation.set(0, heading + Math.PI / 2, 0);
      man.armR.rotation.x = s.session ? -0.9 + Math.sin(t * 3) * 0.3 : Math.sin(t * 1.5) * 0.1;
      man.armL.rotation.x = 0;
      focus = pos.clone().addScaledVector(W.dir, ship.len * 0.15).setY(1 + ship.len * 0.06);

      // Wake and smoke while she's under way
      const moving = !!s.session && shownF > 0.01 && shownF < 0.99;
      wake.visible = moving;
      if (moving) {
        wake.position.copy(ship.group.localToWorld(tmp.set(-ship.len / 2, 0, 0))).setY(0.08);
        wake.rotation.y = heading;
        wake.scale.set(ship.len * 1.4 + 4, 1, ship.width * 1.2 + 1);
        wake.material.opacity = 0.22 + Math.sin(t * 2) * 0.06;
      }
    } else {
      wake.visible = false;
      if (W.index >= 2) { squall.g.visible = false; wind.visible = false; }
      if (W.index >= 2) clearCur();
    }

    // ================================================================ shipyard
    if (W.kind === "shipyard") {
      // Your current boat waits at the dock
      heading = Math.atan2(-W.dir.z, W.dir.x);
      ship.group.position.set(W.start.x, Math.sin(t * 1.2) * 0.06, W.start.z);
      ship.group.rotation.set(0, heading, Math.sin(t * 0.9) * 0.02, "YXZ");
      // The new one: parts turn from blueprint to solid as you study
      const Y = W.yard, frac = working ? CW.missionProgress(s) : 1, want = Math.round(frac * Y.parts.length);
      if (want !== Y.shown) {
        Y.parts.forEach((p, i) => { const solid = i < want; p.m.material = solid ? p.real : ghostMat; p.m.castShadow = solid; });
        Y.shown = want;
      }
      const sd = Y.dir, sp = new THREE.Vector3(-sd.z, 0, sd.x);
      const spot = Y.center.clone().addScaledVector(sp, W.newShip.width / 2 + 1.8).addScaledVector(sd, Math.sin(t * 0.2) * W.newShip.len * 0.2);
      const busy = !!s.session;
      man.group.position.set(spot.x, heightAt(spot.x, spot.z) + Math.max(0, Math.sin(jump * Math.PI)) * 1.2, spot.z);
      man.group.lookAt(Y.center.x, man.group.position.y, Y.center.z);
      man.armR.rotation.x = busy ? -1.2 + Math.sin(t * 9) * 0.9 : Math.sin(t * 1.5) * 0.1;
      man.armL.rotation.x = busy ? -0.4 : 0;
      if (busy && Math.sin(t * 9) > 0.98) burst(man.group.position.clone().addScaledVector(sp, -1).add(tmp.set(0, 1.4, 0)), [0xd4a373, 0xfaedcd, 0xffd23f], 8);
      marker.visible = false;
      shipLen = W.newShip.len;
      focus = Y.center.clone().lerp(W.start, 0.25).setY(1.5 + shipLen * 0.08);
    }
    if (jump > 0) jump = Math.max(0, jump - dt * 1.6);
    marker.scale.setScalar(1 + Math.sin(t * 3) * 0.12);
    marker.material.opacity = s.session ? 0.95 : 0.5;
    if (squall.g.visible) squall.drops.position.y = -((t * 6) % 1.5);

    // Funnel smoke
    const smokeFrom = ship && W.kind !== "repair" ? ship.smoke : [];
    if (smokeFrom.length && t > puffNext) {
      puffNext = t + 0.35;
      for (const sm of smokeFrom) {
        const pf = puffs[puffI++ % puffs.length];
        pf.p.position.copy(ship.group.localToWorld(tmp.copy(sm)));
        pf.t = 0;
        pf.v.set(-W.dir.x * 1.5 + (Math.random() - 0.5) * 0.4, 1.6, -W.dir.z * 1.5 + (Math.random() - 0.5) * 0.4);
        pf.p.visible = true;
      }
    }
    for (const pf of puffs) {
      if (pf.t >= 1) { pf.p.visible = false; continue; }
      pf.t += dt / 3;
      pf.p.position.addScaledVector(pf.v, dt);
      pf.p.scale.setScalar(0.6 + pf.t * 2.4);
      pf.p.material.opacity = 0.55 * (1 - pf.t);
    }

    // People on the docks wave when a boat comes close
    const boatAt = ship ? ship.group.position : B.boat.position;
    W.people.forEach(v => {
      const near = v.group.position.distanceTo(boatAt) < 40 + shipLen;
      v.group.lookAt(boatAt.x, v.group.position.y, boatAt.z);
      v.armR.rotation.x = near ? -2.6 + Math.sin(t * 6 + v.phase) * 0.5 : Math.sin(t * 1.3 + v.phase) * 0.1;
      v.armR.rotation.z = near ? 0.3 : 0;
    });

    // ---- flights of collected things, and parts popping into place (levels 1-2)
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i];
      f.t += dt / 1.3;
      const k = Math.min(1, f.t);
      if (f.pr) {
        f.pr.position.lerpVectors(f.from, f.to, k);
        f.pr.position.y += Math.sin(k * Math.PI) * 4;
        f.pr.rotation.y += dt * 8;
        f.pr.scale.setScalar(1 - k * 0.6);
      }
      if (k >= 1) {
        if (f.dispose) f.pr.removeFromParent();
        else if (f.pr) { f.pr.visible = false; f.pr.scale.setScalar(1); f.pr.position.copy(f.from); }
        if (f.part) { f.part.visible = true; f.part.scale.setScalar(0.01); pops.push(f.part); }
        flights.splice(i, 1);
        shownKey = "";
      }
    }
    for (let i = pops.length - 1; i >= 0; i--) {
      const part = pops[i];
      const sc = Math.min(1, part.scale.x + dt * 3);
      part.scale.setScalar(sc + Math.sin(sc * Math.PI) * 0.25);
      if (sc >= 1) { part.scale.setScalar(1); pops.splice(i, 1); }
    }

    // ---- the sea follows the camera; colours are repainted only when it moves a whole grid step
    const ox = Math.round(controls.target.x / SPACING) * SPACING, oz = Math.round(controls.target.z / SPACING) * SPACING;
    if (ox !== seaOffset.x || oz !== seaOffset.y) {
      seaOffset.set(ox, oz);
      sea.position.set(ox, 0, oz);
      paintSea(ox, oz);
    }
    const p = seaPos.array;
    for (let i = 0; i < seaPos.count; i++) p[i * 3 + 1] = wave(base[i * 3] + ox, base[i * 3 + 2] + oz, t);
    seaPos.needsUpdate = true;
    const wash = (Math.sin(t * 0.9) + 1) / 2;
    W.surfs.forEach(sf => {
      sf.outer.scale.setScalar(1 - wash * 0.025);
      sf.outer.material.opacity = 0.35 + 0.45 * (1 - wash);
      sf.inner.scale.setScalar(1 + wash * 0.02);
      sf.inner.material.opacity = 0.15 + 0.25 * wash;
    });
    crestData.forEach((c, i) => {
      const x = c.x + ox, z = c.z + oz;
      const dry = world.isles.some(isle => isle.frac(x, z) < 1.3);
      dummy.position.set(x, wave(x, z, t) + 0.05, z);
      dummy.rotation.set(0, c.rot, 0);
      dummy.scale.setScalar(dry ? 0 : Math.max(0, Math.sin(t * 0.7 + c.phase)) * 1.2);
      dummy.updateMatrix();
      crests.setMatrixAt(i, dummy.matrix);
    });
    crests.instanceMatrix.needsUpdate = true;
    W.sway.forEach(sw => { sw.crown.rotation.z = Math.sin(t * 0.9 + sw.phase) * 0.05; sw.crown.rotation.x = Math.sin(t * 0.7 + sw.phase) * 0.04; });

    // ---- life: crabs on the home beach, gulls over the nearest island (or your boat), clouds, fish
    const crabsHere = W.origin.id === "home";
    crabs.forEach(c => {
      c.c.visible = crabsHere;
      if (!crabsHere) return;
      c.a += c.speed * dt * Math.sin(t * 0.5 + c.d * 9);
      const pt = HOME.atEdge(c.a, c.d);
      c.c.position.set(pt.x, heightAt(pt.x, pt.z) + 0.08, pt.z);
      c.c.rotation.y = -c.a;
    });
    const nearIsle = world.isles.reduce((best, isle) => (controls.target.distanceTo(isle.center) < controls.target.distanceTo(best.center) ? isle : best));
    const birdsOnBoat = cur.kind === "bird" && W.kind === "voyage";
    const gullCenter = birdsOnBoat ? ship.group.position : nearIsle.center;
    const gullsOn = (birdsOnBoat || controls.target.distanceTo(nearIsle.center) < 120) && day > 0.3;
    gulls.forEach(g => {
      g.a += g.speed * dt;
      const rad = birdsOnBoat ? 6 + g.rad * 0.4 + shipLen * 0.3 : g.rad;
      g.g.position.set(gullCenter.x + Math.cos(g.a) * rad, (birdsOnBoat ? 6 + shipLen * 0.2 : g.h) + Math.sin(t + g.rad) * 0.8, gullCenter.z + Math.sin(g.a) * rad);
      g.g.rotation.y = -g.a;
      const flap = Math.sin(t * 8 + g.rad) * 0.5;
      g.l.rotation.x = flap;
      g.r.rotation.x = -flap;
      g.g.visible = gullsOn;
    });
    clouds.position.set(camera.position.x, 0, camera.position.z);
    clouds.children.forEach((c, i) => { c.position.x += dt * (0.8 + (i % 3) * 0.3); if (c.position.x > 300) c.position.x = -300; });
    nextFish -= dt;
    if (fishT < 0 && nextFish <= 0) {
      fishT = 0;
      const ang = Math.random() * Math.PI * 2, r = 14 + Math.random() * 12 + shipLen * 0.5;
      fishFrom.set(controls.target.x + Math.cos(ang) * r, 0, controls.target.z + Math.sin(ang) * r);
      fish.visible = world.isles.every(isle => isle.frac(fishFrom.x, fishFrom.z) > 1.15);
      fish.rotation.y = Math.random() * Math.PI * 2;
    }
    if (fishT >= 0) {
      fishT += dt / 1.1;
      fish.position.copy(fishFrom).add(tmp.set(Math.cos(fish.rotation.y) * fishT * 3, Math.sin(fishT * Math.PI) * 2 - 0.2, -Math.sin(fish.rotation.y) * fishT * 3));
      fish.rotation.z = (0.5 - fishT) * 1.6;
      if (fishT >= 1) { fishT = -1; fish.visible = false; nextFish = 5 + Math.random() * 9; }
    }

    // ---- effects
    storm.g.visible = stormT > 0;
    if (stormT > 0) {
      stormT -= dt;
      storm.drops.position.y = -((t * 6) % 1.5);
    }
    for (let i = labels.length - 1; i >= 0; i--) {
      const f = labels[i];
      f.t += dt;
      f.s.position.y += dt * 1.2;
      f.s.material.opacity = Math.min(1, 3 - f.t);
      if (f.t > 3) { scene.remove(f.s); f.s.material.map.dispose(); f.s.material.dispose(); labels.splice(i, 1); }
    }
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const sp = sparkles[i];
      sp.t += dt;
      sp.v.y -= 9 * dt;
      sp.m.position.addScaledVector(sp.v, dt);
      sp.m.rotation.x += dt * 6;
      if (sp.t > 1.4) { scene.remove(sp.m); sp.m.geometry.dispose(); sp.m.material.dispose(); sparkles.splice(i, 1); }
    }

    // ---- camera: intro swoop, then follow the action; the camera travels with its target
    if (introT >= 0) {
      introT = Math.min(1, introT + dt / 4.5);
      camera.position.lerpVectors(introFrom, introTo, THREE.MathUtils.smootherstep(introT, 0, 1));
      if (introT >= 1) introT = -1;
    }
    const goal = focus || new THREE.Vector3(5, 1, 4);
    const jumpFar = snap || controls.target.distanceTo(goal) > 40;
    controls.target.lerp(goal, jumpFar ? 1 : Math.min(1, dt * 1.5));
    if (jumpFar && introT < 0) {
      // Arriving somewhere new: a three-quarter view from the side and a little behind
      let side = W.perp ? W.perp.clone().negate() : new THREE.Vector3(1, 0, 0), back = W.dir ? W.dir.clone() : new THREE.Vector3(0, 0, 1);
      if (W.kind === "shipyard") { back = W.yard.dir.clone().negate(); side = new THREE.Vector3(-W.yard.dir.z, 0, W.yard.dir.x); }
      camera.position.copy(goal).addScaledVector(side, 12 + shipLen * 1.0).addScaledVector(back, -(7 + shipLen * 0.45)).setY(goal.y + 7 + shipLen * 0.35);
      snap = false;
    } else if (introT < 0) camera.position.add(tmp.subVectors(controls.target, prevTarget));
    prevTarget.copy(controls.target);
    controls.autoRotate = performance.now() > idleUntil && introT < 0;
    controls.update();
    sun.target.position.copy(controls.target);
    sun.position.copy(controls.target).add(tmp.set(Math.cos(sunAngle) * 60, Math.max(5, Math.sin(sunAngle) * 70), 30));
    moon.target.position.copy(controls.target);
    moon.position.copy(controls.target).add(tmp.set(-40, 60, -30));
    renderer.render(scene, camera);
  }

  frame();
  return { intro };
}

const container = document.getElementById("scene");
try {
  CW.scene = create(container);
} catch (error) {
  container.innerHTML = `<p class="scene-error">The 3D world couldn't start here (${error.message}). The rest still works.</p>`;
  console.error(error);
}
