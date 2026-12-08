/* The 3D world: the sea chart rebuilt as land and ocean, with the ship sailing the real route.

   The coastlines from data.js become land with hills; every port gets a town, a lighthouse, a
   waving crowd and a name sign (and New York its Statue of Liberty). The ship follows the voyage
   distance, the camera follows the ship, the sky follows the game clock, and the weather changes
   along the route. Dolphins, whales, gulls and passing steamers keep the sea alive, and cutscenes
   mark departures, arrivals and icebergs. It only reads the game state; the rules live in engine.js.

   Scale: 1 unit = 10 metres for the ship, and 1 nautical mile = 4 units for the world. The ship is
   drawn about 7x larger than true scale so it stays visible against whole countries. */
import * as THREE from "three";
import { OrbitControls } from "../vendor/three/addons/OrbitControls.js";
import { Water } from "../vendor/three/addons/Water.js";
import { Sky } from "../vendor/three/addons/Sky.js";

const TG = window.TG;
const C = TG.CONFIG;
const HULL_TOP = 1.2, HULL_BOTTOM = -0.9, A_DECK = 1.54, BOAT_DECK = 1.8;
const FUNNEL_X = [5.4, 2.6, -0.2, -3.0];   // the aft one was a dummy, for looks
const PEOPLE_PER_FIGURE = 25;

// World projection: lon/lat -> x (east) / z (south)
const NM = 4, LAT0 = 48, LON0 = -38;
const K = NM * 60, COS0 = Math.cos(LAT0 * Math.PI / 180);
const project = ([lon, lat]) => new THREE.Vector3((lon - LON0) * K * COS0, 0, -(lat - LAT0) * K);
const unproject = (x, z) => [x / (K * COS0) + LON0, -z / K + LAT0];
const LAND_TOP = 3;

// Camera presets, relative to the ship (bow along +x)
const VIEWS = {
  overview: { pos: [-30, 13, 18], target: [8, 1.6, 0] },
  deck: { pos: [2.6, 3.1, 4.4], target: [2, 1.9, 0] },
  bow: { pos: [20, 2.4, 5], target: [6, 1.6, 0] },
  sky: { pos: [-260, 900, 420], target: [0, 0, 0] },
  stern: { pos: [-38, 3.5, -4], target: [0, 2, 0] },
  beam: { pos: [2, 1.4, 24], target: [0, 2.2, 0] },
  quarter: { pos: [30, 6, -22], target: [0, 2, 0] },
  high: { pos: [-50, 42, 58], target: [0, 0, 0] },
};
const CINEMA = ["overview", "bow", "deck", "stern", "beam", "quarter", "high"];

// Weather presets: cloud cover, rain, haze multiplier, ship roll, darkness, wave roughness
const WEATHER = {
  clear: { clouds: 0.25, rain: 0, fog: 1, roll: 1, dark: 0, waves: 1.6, mist: 0 },
  cloudy: { clouds: 0.8, rain: 0, fog: 1.4, roll: 1.5, dark: 0.2, waves: 2.2, mist: 0 },
  rain: { clouds: 1, rain: 0.8, fog: 2.2, roll: 2.5, dark: 0.45, waves: 3, mist: 0.2 },
  fog: { clouds: 0.5, rain: 0, fog: 7, roll: 0.8, dark: 0.25, waves: 1.2, mist: 1 },
  storm: { clouds: 1, rain: 1, fog: 2.8, roll: 5, dark: 0.75, waves: 5, mist: 0.3 },
};

/** Same weather for the same day and stretch of sea, so reloading doesn't change it. */
function weatherFor(s, nm) {
  if (TG.weatherOverride) return TG.weatherOverride;
  const x = Math.sin(TG.gameDay(s) * 12.9898 + Math.floor(nm / 120) * 78.233) * 43758.5453;
  const r = x - Math.floor(x);
  const lon = TG.route.pointAt(nm).at[0];
  if (lon < -44 && lon > -56 && r < 0.45) return "fog";   // the Grand Banks are famous for fog
  if (lon < -12 && lon > -66 && r > 0.86) return "storm";
  if (r > 0.7) return "rain";
  if (r > 0.45) return "cloudy";
  return "clear";
}

// ---------------------------------------------------------------- geography helpers
function inPolygon([x, y], pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const onLand = (x, z) => TG.COASTS.some(c => inPolygon(unproject(x, z), c.pts));

function routePoint(nm) {
  const p = project(TG.route.pointAt(nm).at);
  const ahead = project(TG.route.pointAt(Math.min(nm + 2, TG.route.total)).at);
  const behind = project(TG.route.pointAt(Math.max(nm - 2, 0)).at);
  const dir = ahead.sub(behind);
  return { pos: p, heading: Math.atan2(-dir.z, dir.x) };
}

// ---------------------------------------------------------------- textures drawn in code
function canvasTexture(w, h, draw, srgb = true) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function waterNormals() {
  // Tileable ripples: a sum of sine waves with whole-number frequencies, turned into a normal map.
  const N = 256;
  const waves = [[3, 1, 0.9], [1, 4, 0.7], [5, -2, 0.5], [-4, 3, 0.45], [7, 5, 0.3], [2, -7, 0.25], [9, -1, 0.2], [-6, -8, 0.15]]
    .map(([kx, ky, a]) => ({ kx, ky, a, p: Math.random() * Math.PI * 2 }));
  const tex = canvasTexture(N, N, (g) => {
    const img = g.createImageData(N, N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        let du = 0, dv = 0;
        for (const w of waves) {
          const c = Math.cos(2 * Math.PI * (w.kx * x / N + w.ky * y / N) + w.p) * w.a * 2 * Math.PI;
          du += c * w.kx;
          dv += c * w.ky;
        }
        const nx = -du * 0.006, ny = -dv * 0.006, len = Math.hypot(nx, ny, 1);
        const i = (y * N + x) * 4;
        img.data[i] = (nx / len * 0.5 + 0.5) * 255;
        img.data[i + 1] = (ny / len * 0.5 + 0.5) * 255;
        img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, false);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const windowTexture = (lit, repeat) => {
  const tex = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = lit ? "#000" : "#f3ecdc";
    g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? "#ffd27a" : "#5a5243";
    for (let x = 6; x < w; x += 16) {
      g.fillRect(x, 14, 8, 11);
      g.fillRect(x, 38, 8, 11);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(repeat, 1);
  return tex;
};

const portholeTexture = lit => {
  // Extruded side walls map v = 1 - height, so rows sit at 0.5, 0.75 and 0.95 of the hull height.
  // The day version is white with grey dots so the hull colour (paint job) tints it.
  const tex = canvasTexture(32, 128, (g, w, h) => {
    g.fillStyle = lit ? "#000" : "#fff";
    g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? "#ffcf6e" : "#8d8571";
    for (const v of [0.5, 0.25, 0.06]) {
      g.beginPath();
      g.arc(w / 2, h * (1 - v), 3.4, 0, Math.PI * 2);
      g.fill();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(1 / 0.28, 1);
  return tex;
};

const softDot = canvasTexture(64, 64, (g, w) => {
  const grad = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, w);
});

const foamTexture = () => {
  const tex = canvasTexture(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const y = h / 2 + (Math.random() - 0.5) * h * 0.9 * Math.random();
      g.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.4})`;
      g.fillRect(Math.random() * w, y, 6 + Math.random() * 30, 1.5);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
};

const cloudTexture = () => canvasTexture(256, 128, (g, w, h) => {
  for (let i = 0; i < 16; i++) {
    const x = w * (0.2 + Math.random() * 0.6), y = h * (0.45 + Math.random() * 0.25), r = 20 + Math.random() * 38;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }
});

const auroraTexture = () => {
  const tex = canvasTexture(512, 128, (g, w, h) => {
    for (let x = 0; x < w; x += 2) {
      const a = 0.25 + 0.75 * Math.abs(Math.sin(x * 0.031) * Math.sin(x * 0.007 + 1));
      const grad = g.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, `rgba(80,255,170,${0.55 * a})`);
      grad.addColorStop(0.6, `rgba(60,200,180,${0.25 * a})`);
      grad.addColorStop(1, "rgba(120,80,220,0)");
      g.fillStyle = grad;
      g.fillRect(x, 0, 2, h);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
};

function textSprite(text, height, { color = "#2c2116", bg = "rgba(247,238,219,0.92)" } = {}) {
  const font = '60px "IM Fell English SC", Georgia, serif';
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = font;
  const w = Math.ceil(measure.measureText(text).width) + 60, h = 96;
  const tex = canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.strokeStyle = color;
    g.lineWidth = 4;
    g.fillRect(2, 2, w - 4, h - 4);
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = color;
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 4);
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false, transparent: true }));
  sprite.scale.set(height * w / h, height, 1);
  return sprite;
}

// ---------------------------------------------------------------- the land
function buildLand(scene) {
  const grass = new THREE.MeshStandardMaterial({ color: 0x7d9a58, roughness: 1, flatShading: true });
  const shore = new THREE.MeshStandardMaterial({ color: 0xc9b58c, roughness: 1 });
  const ice = new THREE.MeshStandardMaterial({ color: 0xeef2f2, roughness: 0.9 });
  for (const coast of TG.COASTS) {
    const shape = new THREE.Shape(coast.pts.map(p => { const v = project(p); return new THREE.Vector2(v.x, -v.z); }));
    const depth = 6, bevel = 4;
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: 3, bevelSegments: 2, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, LAND_TOP - depth - bevel, 0);   // the bevel slopes down from the top into the sea
    const mesh = new THREE.Mesh(geo, [coast.name === "Greenland" ? ice : grass, shore]);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // Rolling hills: dense around the ports, sparse everywhere else
  const spots = [];
  const tryHill = (x, z) => { if (onLand(x, z)) spots.push([x, z]); };
  for (const port of TG.route.ports) {
    const c = project(port.at);
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2, r = 25 + Math.random() ** 0.7 * 900;
      tryHill(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r);
    }
  }
  for (let i = 0; i < 2500; i++) {
    const v = project([-80 + Math.random() * 85, 35 + Math.random() * 26]);
    tryHill(v.x, v.z);
  }
  const cone = new THREE.ConeGeometry(1, 1, 7);
  cone.translate(0, 0.5, 0);
  const hills = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), spots.length);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  spots.forEach(([x, z], i) => {
    const r = 8 + Math.random() * 26;
    dummy.position.set(x, LAND_TOP - 0.5, z);
    dummy.scale.set(r, r * (0.25 + Math.random() * 0.35), r * (0.8 + Math.random() * 0.4));
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
    const lat = unproject(x, z)[1];
    hills.setColorAt(i, color.setHex(lat > 56 ? 0xdfe6e3 : [0x6f8d4c, 0x84a05e, 0x7a8f4a, 0x93a26b][i % 4]));
  });
  hills.receiveShadow = true;
  scene.add(hills);
}

function statueOfLiberty() {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xbdb3a0, roughness: 0.9 });
  const copper = new THREE.MeshStandardMaterial({ color: 0x6fae9a, roughness: 0.6, metalness: 0.2 });
  const add = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(6, 6.5, 2.5, 20), stone, 0, 1.25, 0);                // island
  add(new THREE.BoxGeometry(3.4, 4.5, 3.4), stone, 0, 4.75, 0);                        // pedestal
  add(new THREE.CylinderGeometry(0.9, 1.5, 6.5, 12), copper, 0, 10.25, 0);             // robes
  add(new THREE.SphereGeometry(0.7, 12, 10), copper, 0, 14, 0);                        // head
  for (let i = 0; i < 7; i++) {                                                        // crown rays
    const a = (i / 6 - 0.5) * Math.PI * 0.9;
    const ray = add(new THREE.ConeGeometry(0.1, 0.8, 5), copper, Math.sin(a) * 0.6, 14.6, Math.cos(a) * 0.6);
    ray.lookAt(Math.sin(a) * 3, 15.5, Math.cos(a) * 3);
    ray.rotateX(Math.PI / 2);
  }
  add(new THREE.CylinderGeometry(0.22, 0.28, 3.2, 8), copper, 0.7, 15.2, 0, -0.25);   // raised arm
  add(new THREE.CylinderGeometry(0.35, 0.2, 0.6, 10), copper, 1.1, 16.9, 0);          // torch
  const flame = add(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffb347, emissiveIntensity: 1.5 }), 1.1, 17.5, 0);
  add(new THREE.BoxGeometry(0.4, 0.9, 0.6), stone, -0.9, 11.8, 0.3);                   // tablet
  return { group: g, flame };
}

function buildPorts(scene) {
  const lamps = [], crowds = [], signs = [];
  const wall = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wall, 400);
  const roofGeo = new THREE.ConeGeometry(0.75, 1, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), 400);
  const dummy = new THREE.Object3D(), color = new THREE.Color();
  let n = 0, statue = null;

  // Keep buildings out of the shipping channel so the ship and camera have room
  const channel = [];
  for (let nm = 0; nm <= TG.route.total; nm += 1) channel.push(project(TG.route.pointAt(nm).at));
  const clearOfChannel = (x, z) => channel.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > 28 ** 2);

  for (const port of TG.route.ports) {
    const c = project(port.at);
    // Nearest land in any direction: that's the shore the town and lighthouse stand on
    let shore = null;
    for (let r = 4; r < 120 && !shore; r += 3) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        if (onLand(x, z)) { shore = new THREE.Vector3(x, 0, z); break; }
      }
    }
    if (!shore) continue;
    const inland = shore.clone().sub(c).setY(0).normalize();

    // Lighthouse on the shore
    const tower = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.7 });
    const red = new THREE.MeshStandardMaterial({ color: 0xa3352a, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 14, 14), white);
    body.position.y = 7;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 2.4, 14), red);
    band.position.y = 8;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffd36b, emissiveIntensity: 1 }));
    lamp.position.y = 15;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.6, 14), red);
    cap.position.y = 16.6;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: 0xffd36b, transparent: true, depthWrite: false, opacity: 0 }));
    glow.position.y = 15;
    glow.scale.setScalar(16);
    tower.add(body, band, lamp, cap, glow);
    tower.scale.setScalar(0.5);
    tower.position.copy(shore).setY(LAND_TOP - 0.5).addScaledVector(inland, 3);
    tower.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(tower);
    lamps.push({ lamp, glow, phase: Math.random() * 6 });

    // A town just inland
    for (let i = 0; i < 70 && n < 400; i++) {
      const a = Math.atan2(inland.z, inland.x) + (Math.random() - 0.5) * 2.2;
      const r = 10 + Math.random() * 70;
      const x = shore.x + Math.cos(a) * r, z = shore.z + Math.sin(a) * r;
      if (!onLand(x, z) || !clearOfChannel(x, z)) continue;
      const w = 1.6 + Math.random() * 1.6, h = 1.3 + Math.random() * 1.8, d = 1.6 + Math.random() * 1.6;
      dummy.position.set(x, LAND_TOP + h / 2 - 0.3, z);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      houses.setMatrixAt(n, dummy.matrix);
      houses.setColorAt(n, color.setHex([0xefe6d2, 0xd8c9a8, 0xe9dcc0, 0xc7b393][n % 4]));
      dummy.position.y = LAND_TOP + h - 0.3 + 0.5;
      dummy.scale.set(w * 0.95, 1, d * 0.95);
      dummy.updateMatrix();
      roofs.setMatrixAt(n, dummy.matrix);
      roofs.setColorAt(n, color.setHex([0x8f3b2b, 0x5a4a42, 0x7b2f24][n % 3]));
      n++;
    }

    // A crowd on the waterfront, waving when the ship is near
    const spots = [];
    for (let k = 0; k < 400 && spots.length < 36; k++) {
      const a = Math.atan2(inland.z, inland.x) + (Math.random() - 0.5) * 2.6;
      const r = 2 + Math.random() * 12;
      const x = shore.x + Math.cos(a) * r, z = shore.z + Math.sin(a) * r;
      if (onLand(x, z)) spots.push([x, z]);
    }
    crowds.push({ port, center: c, spots });

    // Name sign above the lighthouse
    const sign = textSprite(port.port, 3.5);
    sign.position.copy(tower.position).setY(17);
    scene.add(sign);
    signs.push(sign);

    // Lady Liberty greets ships arriving in New York
    if (port === TG.route.ports[TG.route.ports.length - 1]) {
      statue = statueOfLiberty();
      statue.group.scale.setScalar(0.55);   // about the true height next to the ship
      statue.group.position.copy(c).add(new THREE.Vector3(-26, -0.6, -18));
      scene.add(statue.group);
    }
  }
  houses.count = roofs.count = n;
  houses.castShadow = roofs.castShadow = true;
  scene.add(houses, roofs);

  // All the crowds share one instanced mesh of people (drawn 3x life size so they read from the water)
  const total = crowds.reduce((a, cr) => a + cr.spots.length, 0);
  const crowdMesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.11, 0.3, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), total);
  for (let k = 0; k < total; k++) crowdMesh.setColorAt(k, color.setHex([0x5c1f2e, 0x2d4c6c, 0x5b6a36, 0x6e4b2a, 0xe8e0d0][k % 5]));
  scene.add(crowdMesh);
  return { lamps, crowds, crowdMesh, statue, signs };
}

function buildCountryLabels(scene) {
  const labels = [];
  for (const l of TG.MAP_LABELS) {
    if (l.cls.includes("ocean")) continue;
    const s = textSprite(l.text, 70, { bg: "rgba(247,238,219,0.75)" });
    s.position.copy(project(l.at)).setY(120);
    s.material.opacity = 0;
    scene.add(s);
    labels.push(s);
  }
  return labels;
}

// ---------------------------------------------------------------- the ship
function hullShape(s = 1) {
  const b = 1.4 * s, shape = new THREE.Shape();
  shape.moveTo(-12.6 * s, -b);
  shape.lineTo(8.5 * s, -b);
  shape.quadraticCurveTo(12.4 * s, -b * 0.8, 13.45 * s, 0);   // sharp bow
  shape.quadraticCurveTo(12.4 * s, b * 0.8, 8.5 * s, b);
  shape.lineTo(-12.6 * s, b);
  shape.quadraticCurveTo(-13.5 * s, b, -13.5 * s, 0);          // rounded stern
  shape.quadraticCurveTo(-13.5 * s, -b, -12.6 * s, -b);
  return shape;
}

function slab(shape, y0, y1, material) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments: 24 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0, 0);
  return new THREE.Mesh(geo, material);
}

function buildShip() {
  const ship = new THREE.Group();
  const mats = {
    hull: new THREE.MeshStandardMaterial({ color: 0x1f1c1a, map: portholeTexture(false), emissive: 0xffffff, emissiveMap: portholeTexture(true), emissiveIntensity: 0, roughness: 0.55, metalness: 0.15 }),
    red: new THREE.MeshStandardMaterial({ color: 0x7e2c20, roughness: 0.8 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.4, metalness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: 0xb38b5d, roughness: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4ecd9, roughness: 0.7 }),
    funnel: new THREE.MeshStandardMaterial({ color: 0xc8963e, roughness: 0.6 }),
    funnelTop: new THREE.MeshStandardMaterial({ color: 0x1a1715, roughness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3a332c, roughness: 0.8 }),
  };
  const windowMats = [];
  const windows = len => {
    const m = new THREE.MeshStandardMaterial({ map: windowTexture(false, len / 2), emissive: 0xffffff, emissiveMap: windowTexture(true, len / 2), emissiveIntensity: 0, roughness: 0.7 });
    windowMats.push(m);
    return m;
  };
  const box = (len, h, w, x, base, material, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), material);
    mesh.position.set(x, base + h / 2, z);
    ship.add(mesh);
    return mesh;
  };

  // Hull: red bottom, painted topsides with portholes, a gold line, and the deck
  ship.add(slab(hullShape(), HULL_BOTTOM, 0.02, mats.red));
  ship.add(slab(hullShape(), 0, HULL_TOP, mats.hull));
  ship.add(slab(hullShape(1.003), 1.02, 1.06, mats.gold));
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(hullShape(0.985), 24), mats.wood);
  deck.geometry.rotateX(-Math.PI / 2);
  deck.position.y = HULL_TOP + 0.003;
  ship.add(deck);

  // Superstructure: windows on the long sides, deck planking on top (+x, -x, +y, -y, +z, -z)
  const aLen = 17.4, bLen = 15.2;
  box(aLen, A_DECK - HULL_TOP, 2.3, -0.5, HULL_TOP, [mats.white, mats.white, mats.white, mats.white, windows(aLen), windows(aLen)]);
  box(bLen, BOAT_DECK - A_DECK, 2.0, -0.4, A_DECK, [mats.white, mats.white, mats.wood, mats.white, windows(bLen), windows(bLen)]);
  box(0.8, 0.24, 1.3, 7.0, BOAT_DECK, [windows(0.8), mats.white, mats.white, mats.white, mats.white, mats.white]);  // wheelhouse
  box(0.28, 0.05, 2.75, 7.25, BOAT_DECK + 0.2, mats.white);                                                          // bridge wings
  box(1.1, 0.18, 1.1, -5.6, BOAT_DECK, mats.white);                                                                   // deckhouse aft

  // Hatches and cargo cranes on the well decks
  for (const x of [9.6, 11.0, -11.2]) box(0.55, 0.07, 0.6, x, HULL_TOP, mats.dark);
  for (const x of [9.0, 11.6, -10.6]) box(0.08, 0.5, 0.08, x, HULL_TOP, mats.dark);

  // Funnels, raked back, with black tops
  const funnelTops = [];
  for (const x of FUNNEL_X) {
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.37, 2.1, 28), mats.funnel);
    funnel.scale.z = 0.8;
    funnel.position.set(x, BOAT_DECK + 1.0, 0);
    funnel.rotation.z = 0.07;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.36, 28), mats.funnelTop);
    top.position.y = 0.88;
    funnel.add(top);
    ship.add(funnel);
    funnelTops.push(new THREE.Vector3(x - 0.08, BOAT_DECK + 2.1, 0));
  }

  // Masts, crow's nest, the Marconi wireless aerial and stays
  const mast = (x, h) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, h, 8), mats.dark);
    m.position.set(x, HULL_TOP + h / 2, 0);
    m.rotation.z = 0.04;
    ship.add(m);
  };
  mast(10.6, 4.5);
  mast(-10.2, 4.1);
  box(0.16, 0.12, 0.16, 10.55, HULL_TOP + 3.1, mats.dark);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x2b2620, transparent: true, opacity: 0.7 });
  const line = (...pts) => ship.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(p => new THREE.Vector3(...p))), lineMat));
  line([10.45, 5.65, 0], [-10.3, 5.25, 0]);
  line([10.45, 5.65, 0], [13.4, HULL_TOP, 0]);
  line([-10.3, 5.25, 0], [-13.5, HULL_TOP, 0]);

  // Lifeboats along the boat deck (the real ship carried only 20)
  const boatGeo = new THREE.CapsuleGeometry(0.075, 0.45, 4, 10);
  boatGeo.rotateZ(Math.PI / 2);
  for (const x of [3.9, 4.7, 6.2, -4.3, -5.0, -6.6, -7.3]) {
    for (const z of [-0.9, 0.9]) {
      const b = new THREE.Mesh(boatGeo, mats.white);
      b.scale.set(1, 0.9, 1.3);
      b.position.set(x, BOAT_DECK + 0.13, z);
      ship.add(b);
    }
  }

  ship.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { ship, funnelTops, mats, glowing: [mats.hull, ...windowMats] };
}

/** A small steamer: passing liners and harbour tugs. */
function smallShip({ length, hull, funnel, band, cabin = 0xf2ece0 }) {
  const g = new THREE.Group();
  const m = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  const shape = new THREE.Shape();
  const L = length / 2, B = length * 0.09;
  shape.moveTo(-L, -B); shape.lineTo(L * 0.6, -B); shape.quadraticCurveTo(L, -B * 0.6, L, 0);
  shape.quadraticCurveTo(L, B * 0.6, L * 0.6, B); shape.lineTo(-L, B); shape.lineTo(-L, -B);
  g.add(slab(shape, -0.4, length * 0.08, m(hull)));
  const house = new THREE.Mesh(new THREE.BoxGeometry(length * 0.35, length * 0.07, B * 1.6), m(cabin));
  house.position.set(-L * 0.1, length * 0.08 + length * 0.035, 0);
  g.add(house);
  const fun = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.45, B * 0.5, length * 0.16, 12), m(funnel));
  fun.position.set(0, length * 0.2, 0);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.46, B * 0.46, length * 0.04, 12), m(band));
  top.position.y = length * 0.07;
  fun.add(top);
  g.add(fun);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, funnelTop: new THREE.Vector3(0, length * 0.29, 0) };
}

// ---------------------------------------------------------------- people on deck
const ZONES = [
  { cls: "first", y: BOAT_DECK, x: [-7.4, 6.4], lanes: [-0.6, -0.35, 0.35, 0.6] },
  { cls: "second", y: HULL_TOP, x: [-8.6, 7.6], lanes: [-1.27, 1.27] },
  { cls: "third", y: HULL_TOP, x: [8.6, 12.0], z: [-0.85, 0.85] },
  { cls: "third", y: HULL_TOP, x: [-12.6, -9.6], z: [-0.85, 0.85] },
  { cls: "crew", y: BOAT_DECK + 0.25, x: [7.1, 7.35], lanes: [-1.2, 1.2] },
  { cls: "crew", y: HULL_TOP, x: [9.0, 12.4], z: [-0.6, 0.6] },
];
const CLOTHES = {
  first: [0x5c1f2e, 0x1f1d22, 0x3a2a4a, 0xe8e0d0],
  second: [0x2d4c6c, 0x3b3b3b, 0x6b5a40, 0x8a7d6a],
  third: [0x5b6a36, 0x6e4b2a, 0x4b4b40, 0x7b6e57, 0x8f3b2b],
  crew: [0xf0efe8, 0x1d2a3d],
};
const SKIN = [0xf1c9a5, 0xd9a47a, 0xa8714a, 0x6d4428, 0xe8b894];
const MAX_FIGURES = { first: 13, second: 12, third: 29, crew: 6 };

function buildPeople(ship) {
  const people = [];
  for (const [cls, n] of Object.entries(MAX_FIGURES)) {
    const zones = ZONES.filter(z => z.cls === cls);
    for (let i = 0; i < n; i++) {
      const zone = zones[i % zones.length];
      people.push({
        cls, zone, rank: i,
        x: zone.x[0] + Math.random() * (zone.x[1] - zone.x[0]),
        z: zone.lanes ? zone.lanes[i % zone.lanes.length] : zone.z[0] + Math.random() * (zone.z[1] - zone.z[0]),
        dir: Math.random() < 0.5 ? -1 : 1,
        speed: Math.random() < 0.3 ? 0 : 0.12 + Math.random() * 0.22,
        phase: Math.random() * 10,
      });
    }
  }
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.038, 0.1, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), people.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.033, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.7 }), people.length);
  const color = new THREE.Color();
  people.forEach((p, i) => {
    const palette = CLOTHES[p.cls];
    bodies.setColorAt(i, color.setHex(palette[i % palette.length]));
    heads.setColorAt(i, color.setHex(SKIN[(i * 7) % SKIN.length]));
  });
  bodies.castShadow = heads.castShadow = true;
  ship.add(bodies, heads);

  const dummy = new THREE.Object3D();
  return function update(s, dt) {
    const v = s.voyage;
    const panic = v.compartments.some(c => c.breached) ? 2.6 : 1;
    const visible = {};
    for (const cls of Object.keys(MAX_FIGURES)) {
      visible[cls] = v.status === "sunk" ? 0 : Math.ceil(v.aboard[cls] / (cls === "crew" ? 150 : PEOPLE_PER_FIGURE));
    }
    people.forEach((p, i) => {
      if (p.speed) {
        p.x += p.dir * p.speed * panic * dt;
        if (p.x < p.zone.x[0] || p.x > p.zone.x[1]) {
          p.dir *= -1;
          p.x = Math.min(p.zone.x[1], Math.max(p.zone.x[0], p.x));
        }
        p.phase += dt * 9 * panic;
      }
      const shown = p.rank < visible[p.cls];
      const step = p.speed ? Math.abs(Math.sin(p.phase)) * 0.012 : 0;
      dummy.position.set(p.x, p.zone.y + 0.088 + step, p.z);
      dummy.rotation.set(0, p.dir > 0 ? 0 : Math.PI, 0);
      dummy.scale.setScalar(shown ? 1 : 0);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      dummy.position.y += 0.1;
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
    });
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };
}

// ---------------------------------------------------------------- particles: smoke, spray, fireworks
function buildParticles(parent, size = 140) {
  const pool = [];
  for (let i = 0; i < size; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, transparent: true, depthWrite: false, opacity: 0 }));
    sprite.visible = false;
    parent.add(sprite);
    pool.push({ sprite, life: 0, max: 1, vel: new THREE.Vector3(), grow: 1, alpha: 1, gravity: 0 });
  }
  let next = 0;
  return {
    emit(pos, vel, { life = 4, size = 0.4, grow = 1.4, color = 0x6f675c, alpha = 0.55, gravity = 0, glow = false } = {}) {
      const p = pool[next];
      next = (next + 1) % pool.length;
      p.sprite.position.copy(pos);
      p.sprite.material.color.setHex(color);
      p.sprite.material.blending = glow ? THREE.AdditiveBlending : THREE.NormalBlending;
      p.sprite.material.fog = !glow;
      p.sprite.scale.setScalar(size);
      p.sprite.visible = true;
      p.vel.copy(vel);
      p.life = p.max = life;
      p.grow = grow;
      p.alpha = alpha;
      p.gravity = gravity;
    },
    update(dt) {
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) { p.sprite.visible = false; continue; }
        p.vel.y -= p.gravity * dt;
        p.sprite.position.addScaledVector(p.vel, dt);
        p.sprite.scale.multiplyScalar(1 + p.grow * dt * 0.25);
        p.sprite.material.opacity = p.alpha * (p.life / p.max);
      }
    },
  };
}

// ---------------------------------------------------------------- icebergs and sea life
function icebergGeometry(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Same jitter for the same point, so faces stay joined
    const n = Math.sin(v.x * 5.1 + seed) * Math.sin(v.y * 4.3 + seed * 2) * Math.sin(v.z * 3.7 + seed * 3);
    v.multiplyScalar(1 + 0.4 * n + (v.y > 0.6 ? 0.35 : 0));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  geo.scale(6, 4.2, 4.5);
  return geo;
}

function dolphin(mat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.45, 4, 8), mat);
  body.rotation.z = Math.PI / 2;
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 4), mat);
  fin.position.set(0, 0.11, 0);
  fin.rotation.z = -0.5;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.26), mat);
  tail.position.set(-0.33, 0, 0);
  g.add(body, fin, tail);
  return g;
}

function gull(mat) {
  const g = new THREE.Group();
  const wingGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.12, 0, 0), new THREE.Vector3(0.05, 0, 0.32)]);
  wingGeo.setIndex([0, 1, 2, 0, 2, 1]);
  wingGeo.computeVertexNormals();
  const left = new THREE.Mesh(wingGeo, mat), right = new THREE.Mesh(wingGeo, mat);
  right.scale.z = -1;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.12, 3, 6), mat);
  body.rotation.z = Math.PI / 2;
  g.add(left, right, body);
  return { group: g, left, right };
}

// ---------------------------------------------------------------- the scene
function create(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x7d9fba, 0.0016);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60000);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 5;
  controls.maxDistance = 2600;
  controls.maxPolarAngle = Math.PI * 0.47;   // stay above the water
  controls.autoRotateSpeed = 0.15;
  let idleUntil = performance.now() + 15000, userView = null;
  controls.addEventListener("start", () => { controls.autoRotate = false; idleUntil = performance.now() + 25000; move = null; });

  // Light
  const hemi = new THREE.HemisphereLight(0xdfe8f0, 0x1c2a33, 0.9);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 140 });
  const moon = new THREE.DirectionalLight(0x9fb6d8, 0.35);
  scene.add(hemi, sun, sun.target, moon, moon.target);

  // Sky, stars, aurora, clouds, ocean
  const sky = new Sky();
  sky.scale.setScalar(40000);
  const skyU = sky.material.uniforms;
  skyU.mieCoefficient.value = 0.003;
  skyU.mieDirectionalG.value = 0.85;
  scene.add(sky);

  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 1500; i++) {
    const theta = Math.random() * Math.PI * 2, phi = Math.acos(Math.random() * 0.95);
    starPos.push(15000 * Math.sin(phi) * Math.cos(theta), 15000 * Math.cos(phi), 15000 * Math.sin(phi) * Math.sin(theta));
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xf6f0dc, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
  scene.add(stars);

  // Northern lights: a curtain across the whole northern half of the sky
  const auroraMat = new THREE.MeshBasicMaterial({ map: auroraTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  auroraMat.map.repeat.set(3, 1);
  const aurora = new THREE.Mesh(new THREE.CylinderGeometry(7000, 7000, 2400, 48, 1, true, Math.PI - 1.75, 3.5), auroraMat);
  scene.add(aurora);

  const clouds = new THREE.Group();
  const cloudTex = cloudTexture();
  for (let i = 0; i < 40; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    const a = Math.random() * Math.PI * 2, r = 900 + Math.random() * 3600;
    sp.position.set(Math.cos(a) * r, 380 + Math.random() * 700, Math.sin(a) * r);
    sp.scale.set(900 + Math.random() * 1100, 380 + Math.random() * 300, 1);
    clouds.add(sp);
  }
  scene.add(clouds);

  const RAIN = 2500, rainPos = new Float32Array(RAIN * 6);
  for (let i = 0; i < RAIN; i++) {
    const x = (Math.random() - 0.5) * 140, y = Math.random() * 60, z = (Math.random() - 0.5) * 140;
    rainPos.set([x, y, z, x - 0.3, y - 1.4, z], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xb4c4d0, transparent: true, opacity: 0, fog: false }));
  scene.add(rain);

  const water = new Water(new THREE.PlaneGeometry(30000, 30000), {
    textureWidth: 512, textureHeight: 512, waterNormals: waterNormals(),
    sunDirection: new THREE.Vector3(), sunColor: 0xffffff, waterColor: 0x0d3f55, distortionScale: 1.6, fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 9;
  // The stock shader mirrors the pale horizon almost untouched; tint the mirrored sky toward deep Atlantic blue.
  water.material.fragmentShader = water.material.fragmentShader.replace(
    "reflectionSample * 0.9", "reflectionSample * 0.9 * vec3(0.42, 0.62, 0.78)");
  scene.add(water);

  // The world from the chart
  buildLand(scene);
  const ports = buildPorts(scene);
  const countryLabels = buildCountryLabels(scene);
  const worldFx = buildParticles(scene, 360);   // fireworks, whale spouts

  // The ship: shipRoot sails the route; the inner ship bobs, rolls and trims
  const shipRoot = new THREE.Group();
  shipRoot.rotation.order = "YXZ";
  scene.add(shipRoot);
  const { ship, funnelTops, mats, glowing } = buildShip();
  ship.rotation.order = "YXZ";
  shipRoot.add(ship);
  const updatePeople = buildPeople(ship);
  const particles = buildParticles(ship);
  const spray = buildParticles(ship);

  const foamMat = new THREE.MeshBasicMaterial({ map: foamTexture(), transparent: true, opacity: 0.2, depthWrite: false });
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(34, 3.4), foamMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(-30.5, 0.05, 0);
  const bowFoam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.2), foamMat);
  bowFoam.rotation.x = -Math.PI / 2;
  bowFoam.position.set(13.2, 0.06, 0);
  shipRoot.add(wake, bowFoam);

  // Harbour tugs (shown near ports) and a passing steamer (open sea)
  const tugs = [0, 1].map(i => {
    const t = smallShip({ length: 3.2, hull: 0x2b2a28, funnel: 0x1d1b19, band: 0xb8452e, cabin: 0x7a2a20 });
    t.group.position.set(i ? -15.6 : 16.4, 0, i ? -2.6 : 2.6);
    t.group.rotation.y = i ? 0.2 : -0.2;
    t.group.visible = false;
    shipRoot.add(t.group);
    return t;
  });
  const tugSmoke = buildParticles(shipRoot, 60);
  let steamer = null;

  // Sea life
  const dolphinMat = new THREE.MeshStandardMaterial({ color: 0x55606a, roughness: 0.4 });
  const pod = [0, 1, 2].map(() => { const d = dolphin(dolphinMat); d.visible = false; shipRoot.add(d); return d; });
  let podTime = -1, podSide = 1;
  const whaleMat = new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.6 });
  const whale = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), whaleMat);
  whale.scale.set(2.6, 0.6, 0.9);
  whale.visible = false;
  scene.add(whale);
  let whaleTime = -1;
  const gullMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.8, side: THREE.DoubleSide });
  const gulls = Array.from({ length: 9 }, (_, i) => ({ ...gull(gullMat), r: 12 + Math.random() * 18, h: 7 + Math.random() * 7, a: Math.random() * 6, speed: (0.25 + Math.random() * 0.2) * (i % 2 ? 1 : -1) }));
  gulls.forEach(g => shipRoot.add(g.group));

  // Lifeboats on the water, shown as they are launched during The Night
  const boatMat = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.7 });
  const rowerMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.8 });
  const boatGeo = new THREE.CapsuleGeometry(0.13, 0.6, 4, 10);
  boatGeo.rotateZ(Math.PI / 2);
  const waterBoats = Array.from({ length: 40 }, (_, i) => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(boatGeo, boatMat);
    hull.scale.set(1, 0.6, 1.4);
    g.add(hull);
    for (let k = -1; k <= 1; k++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), rowerMat);
      p.position.set(k * 0.2, 0.1, 0);
      g.add(p);
    }
    const side = i % 2 ? 1 : -1, row = Math.floor(i / 2);
    g.position.set(9 - (row % 10) * 2.1, 0.05, side * (3.8 + Math.floor(row / 10) * 2.6));
    g.rotation.y = (Math.random() - 0.5) * 0.6;
    g.visible = false;
    shipRoot.add(g);
    return g;
  });
  let rocketTimer = 2;

  const bergs = new Map(), tempBergs = [];
  const bergMat = new THREE.MeshStandardMaterial({ color: 0xeef4f6, roughness: 0.35, flatShading: true, emissive: 0x9fb8c8, emissiveIntensity: 0 });

  // Where the ship is drawn: it glides toward the voyage distance instead of jumping each minute
  let shownNm = TG.state ? TG.state().voyage.distance : 0;
  let heading = routePoint(shownNm).heading;
  const placeShip = () => {
    const p = routePoint(shownNm);
    shipRoot.position.copy(p.pos);
    return p;
  };
  placeShip();
  shipRoot.rotation.y = heading;
  shipRoot.updateMatrixWorld();

  const local = (v) => shipRoot.localToWorld(new THREE.Vector3(...v));
  const startView = VIEWS[location.hash.slice(1)] || VIEWS.overview;
  camera.position.copy(local(startView.pos));
  controls.target.copy(local(startView.target));

  // Camera moves between preset views (which are relative to the moving ship)
  let move = null, cinemaIndex = 0, nextCut = performance.now() + 30000;
  function view(name, seconds = 1.6, byUser = true) {
    const v = VIEWS[name];
    if (!v) return;
    controls.autoRotate = false;
    if (byUser) { userView = name; idleUntil = performance.now() + 25000; }
    move = { t: 0, seconds, fromPos: camera.position.clone(), fromTarget: controls.target.clone(), toPos: v.pos, toTarget: v.target };
  }

  // Cutscene titles with cinema letterbox bars
  const cut = document.createElement("div");
  cut.className = "cutscene";
  cut.innerHTML = `<div class="bar top"></div><div class="bar bottom"></div><div class="cut-text"><div class="cut-title"></div><div class="cut-sub"></div></div>`;
  container.parentElement.appendChild(cut);
  let cutTimer = 0, cutUntil = 0;
  function cutscene(title, sub, ms, shot) {
    cut.querySelector(".cut-title").textContent = title;
    cut.querySelector(".cut-sub").textContent = sub || "";
    cut.classList.add("on");
    clearTimeout(cutTimer);
    cutTimer = setTimeout(() => cut.classList.remove("on"), ms);
    cutUntil = performance.now() + ms;
    nextCut = performance.now() + ms + 8000;
    if (shot) view(shot, 2.5, false);
  }

  // Story moments from the game rules
  let slowmo = 0, dodge = 0, shake = 0, fireworks = 0;
  const spawnTempBerg = (localPos) => {
    const mesh = new THREE.Mesh(icebergGeometry(Math.random() * 10), bergMat);
    mesh.position.copy(local(localPos));
    scene.add(mesh);
    tempBergs.push({ mesh, life: 12 });
  };
  TG.on("depart", e => cutscene("Bon voyage!", `Leaving ${e.port.port} for ${e.next.port}`, 6500, "beam"));
  TG.on("arrive", e => {
    const s = TG.state();
    const lost = Object.values(s.voyage.lost).reduce((a, b) => a + b, 0);
    cutscene(e.port.port, e.final ? (lost ? "Journey's end" : "Every soul delivered safely!") : "Coal and stores restocked", 7500, "quarter");
    if (e.final) fireworks = lost ? 4 : 10;
  });
  TG.on("iceberg", e => {
    slowmo = 3;
    if (e.hit) {
      shake = 2;
      spawnTempBerg([12, 0.6, 3.5]);
      cutscene("Iceberg, right ahead!", `Compartment${e.compartments.length > 1 ? "s" : ""} ${e.compartments.join(", ")} breached`, 5000, "bow");
    } else {
      dodge = 3;
      spawnTempBerg([20, 0.6, -9]);
      cutscene("Hard a-starboard!", "Iceberg cleared with yards to spare", 4500, "bow");
    }
  });
  TG.on("chapter", n => { if (n <= 3) cutscene(`Chapter ${n}`, TG.CHAPTERS[n].title, 5500, n === 1 ? null : "high"); });
  TG.on("fate", e => {
    slowmo = 3.5;
    if (e.outcome === "avoided") {
      dodge = 3;
      spawnTempBerg([18, 0.6, -8]);
      cutscene("She swings clear!", "11:40 PM, Sunday 14 April. History has changed.", 6500, "bow");
    } else {
      shake = e.outcome === "struck" ? 2.5 : 1.6;
      spawnTempBerg([12, 0.6, 3.5]);
      cutscene("Iceberg, right ahead!", "11:40 PM, Sunday 14 April", 6000, "bow");
    }
  });
  TG.on("night", () => setTimeout(() => cutscene("Chapter 4: The Night", "Get the boats away", 6000, "high"), 6500));
  TG.on("ending", id => cutscene(TG.ENDINGS[id].title, "", 6500, id === "safe" ? "quarter" : "high"));

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const clock = new THREE.Clock();
  const sunDir = new THREE.Vector3(), lastShipPos = shipRoot.position.clone(), delta = new THREE.Vector3(), tmp = new THREE.Vector3();
  const fogDay = new THREE.Color(0x7d9fba), fogNight = new THREE.Color(0x09121c), fogMist = new THREE.Color(0xc4ced3), fogStorm = new THREE.Color(0x3d4952);
  const waterDay = new THREE.Color(0x1a6688), waterNight = new THREE.Color(0x02080e), waterStorm = new THREE.Color(0x203a46);
  const glintDay = new THREE.Color(0xffffff), glintNight = new THREE.Color(0x1a2433);
  const cloudWhite = new THREE.Color(0xffffff), cloudGrey = new THREE.Color(0x5d666d), dummy = new THREE.Object3D();
  const wx = { ...WEATHER.clear };
  let t = 0, smokeTimer = 0, sprayTimer = 0, lastBreached = -1, trim = 0, sink = 0, lastVoyage = null;
  let flash = 0, nextLightning = 5, nearLand = false, landCheck = 0, steamerTimer = 90, podTimer = 25, whaleTimer = 120, fwTimer = 0;
  let livery = "";

  function frame() {
    requestAnimationFrame(frame);
    const realDt = Math.min(clock.getDelta(), 0.1);
    const s = TG.state && TG.state();
    if (!s || !container.clientWidth) return;
    if (slowmo > 0) slowmo -= realDt;
    const dt = realDt * (slowmo > 0 ? 0.35 : 1);   // slow motion for iceberg moments
    t += dt;
    const v = s.voyage;
    const sailing = !!s.session;

    // ---- sail along the route
    const lag = v.distance - shownNm;
    const jumped = v.number !== lastVoyage || Math.abs(lag) > 150;
    if (jumped) {
      shownNm = v.distance;   // new voyage or a big skip: jump straight there
    } else {
      // Cruise at the real study pace; catch up faster only if far behind
      const cruise = TG.stat(s, "nmPerMin") / 60 * s.clock.speed;
      const step = Math.max(cruise, Math.abs(lag) > 12 ? Math.abs(lag) * 0.6 : 0) * dt;
      shownNm += Math.max(-step, Math.min(step, lag));
    }
    lastVoyage = v.number;
    const here = placeShip();
    let turn = here.heading - heading;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    heading += jumped ? turn : turn * Math.min(1, dt * 0.8);
    if (dodge > 0) dodge -= dt;
    shipRoot.rotation.y = heading + (dodge > 0 ? Math.sin((1 - dodge / 3) * Math.PI) * 0.35 : 0);   // hard a-starboard and back
    const moving = Math.abs(lag) > 0.01;

    // The camera rides along with the ship
    delta.subVectors(shipRoot.position, lastShipPos);
    lastShipPos.copy(shipRoot.position);
    if (jumped) delta.set(0, 0, 0);
    camera.position.add(delta);
    controls.target.add(delta);
    if (move) { move.fromPos.add(delta); move.fromTarget.add(delta); }
    shipRoot.updateMatrixWorld();

    // ---- weather drifts toward what this stretch of sea has today
    const weather = WEATHER[weatherFor(s, shownNm)];
    for (const k in wx) wx[k] = jumped ? weather[k] : wx[k] + (weather[k] - wx[k]) * Math.min(1, realDt * 0.3);   // starts as it is, then drifts

    // ---- sun follows the ship's clock: up at 06:00, highest at noon, down at 18:00
    const now = new Date(s.clock.gameMs);
    const nightOfFate = (v.night && !v.night.done) || (v.fate && s.clock.gameMs - v.fate.atMs < 30 * 60000);
    const hour = nightOfFate ? 23.67 : now.getHours() + now.getMinutes() / 60;   // the story's night is always 11:40 PM
    const elevation = 38 * Math.sin(2 * Math.PI * (hour - 6) / 24);   // a North Atlantic spring sun stays lowish
    const day = THREE.MathUtils.smoothstep(elevation, -8, 12);
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(180 + (hour - 12) * 15));
    skyU.sunPosition.value.copy(sunDir);
    skyU.turbidity.value = 2 + wx.dark * 12;
    skyU.rayleigh.value = 3 - wx.dark * 2.4;
    water.material.uniforms.sunDirection.value.copy(sunDir).normalize();
    water.material.uniforms.distortionScale.value = wx.waves;
    sun.target.position.copy(shipRoot.position);
    sun.position.copy(shipRoot.position).addScaledVector(sunDir, 70);
    moon.target.position.copy(shipRoot.position);
    moon.position.copy(shipRoot.position).add(tmp.set(-30, 40, -20));

    // Lightning in storms
    if (wx.rain > 0.85 && wx.dark > 0.6) {
      nextLightning -= realDt;
      if (nextLightning <= 0) {
        flash = 1;
        nextLightning = 6 + Math.random() * 10;
        if (TG.audio) TG.audio.play("thunder");
      }
    }
    flash = Math.max(0, flash - realDt * 3);
    const flicker = flash * (Math.random() < 0.5 ? 1 : 0.4);

    const light = 1 - wx.dark * 0.7;
    sun.intensity = 2.4 * day * light;
    hemi.intensity = (0.25 + 0.75 * day) * (1 - wx.dark * 0.4) + flicker * 3;
    moon.intensity = 0.45 * (1 - day) * (1 - wx.clouds * 0.6);
    stars.material.opacity = (1 - day) * (1 - wx.clouds * 0.85);
    renderer.toneMappingExposure = (0.3 + 0.22 * day) * (1 - wx.dark * 0.35) + flicker * 0.5;
    scene.fog.color.copy(fogNight).lerp(fogDay, day).lerp(fogMist, wx.mist * 0.8 * (0.3 + 0.7 * day)).lerp(fogStorm, wx.dark * 0.5 * day);
    water.material.uniforms.waterColor.value.copy(waterNight).lerp(waterDay, day).lerp(waterStorm, wx.dark * 0.6 * day);
    water.material.uniforms.sunColor.value.copy(glintNight).lerp(glintDay, day * light);   // no sun glint after dark
    for (const m of glowing) m.emissiveIntensity = (1 - day) * 1.3;
    bergMat.emissiveIntensity = 0.35 + (1 - day) * 0.15;   // ice stays bright even on its shaded side
    for (const l of ports.lamps) {
      const blink = Math.max(1 - day, wx.mist) * (Math.sin(t * 2 + l.phase) > 0.2 ? 1 : 0.15);
      l.lamp.material.emissiveIntensity = 0.3 + blink * 2;
      l.glow.material.opacity = blink * 0.9;
    }
    if (ports.statue) ports.statue.flame.material.emissiveIntensity = 1 + (1 - day) * 2;

    // Sky things stay centred on the camera; zooming out thins the haze so land shows
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    water.position.set(shipRoot.position.x, 0, shipRoot.position.z);
    const camDist = camera.position.distanceTo(controls.target);
    scene.fog.density = 0.0016 * wx.fog * Math.min(1, 45 / camDist);
    const labelFade = THREE.MathUtils.smoothstep(camDist, 250, 700);
    for (const l of countryLabels) l.material.opacity = labelFade;
    for (const sg of ports.signs) sg.material.opacity = THREE.MathUtils.smoothstep(camera.position.distanceTo(sg.position), 25, 70);   // no giant sign in your face

    // Clouds: more of them show as cover grows, greyer as the weather darkens
    clouds.position.set(camera.position.x, 0, camera.position.z);
    clouds.children.forEach((c, i) => {
      c.position.x += realDt * 6;
      if (c.position.x > 4500) c.position.x -= 9000;
      c.material.opacity = Math.min(1, wx.clouds * 0.9) * (i < 40 * wx.clouds + 6 ? 1 : 0.25);
      c.material.color.copy(cloudWhite).lerp(cloudGrey, wx.dark).multiplyScalar(0.25 + 0.75 * day + flicker);
    });

    // Northern lights on clear nights in the north
    const lat = unproject(shipRoot.position.x, shipRoot.position.z)[1];
    auroraMat.opacity = (1 - day) * (1 - wx.clouds * 0.9) * THREE.MathUtils.smoothstep(lat, 44, 50) * (0.55 + 0.25 * Math.sin(t * 0.4));
    aurora.visible = auroraMat.opacity > 0.01;
    if (aurora.visible) {
      aurora.position.set(camera.position.x, 1500, camera.position.z);
      auroraMat.map.offset.x += realDt * 0.004;
    }

    // Rain falls around the camera
    rain.material.opacity = wx.rain * 0.55 * (0.4 + 0.6 * day + flicker);
    rain.visible = wx.rain > 0.02;
    if (rain.visible) {
      rain.position.copy(camera.position).setY(camera.position.y - 30);
      const p = rainGeo.attributes.position.array;
      for (let i = 0; i < RAIN; i++) {
        const o = i * 6;
        p[o + 1] -= 45 * realDt;
        p[o + 4] -= 45 * realDt;
        if (p[o + 1] < 0) { p[o + 1] += 60; p[o + 4] += 60; }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Land nearby? (gulls, quieter sea life)
    landCheck -= realDt;
    if (landCheck <= 0) {
      landCheck = 1;
      nearLand = false;
      for (let a = 0; a < Math.PI * 2 && !nearLand; a += Math.PI / 6) {
        nearLand = onLand(shipRoot.position.x + Math.cos(a) * 160, shipRoot.position.z + Math.sin(a) * 160);
      }
    }
    if (TG.audio) TG.audio.setEnv({ sailing: moving, storm: Math.max(0, wx.dark - 0.4) * 1.6 * wx.rain, rain: wx.rain, nearLand, night: day < 0.3 });

    // ---- ocean motion, wake
    water.material.uniforms.time.value += dt * (moving ? 0.9 : 0.5) * (0.7 + wx.waves * 0.2);
    foamMat.map.offset.x -= dt * (moving ? 0.25 : 0.02);
    foamMat.opacity += ((moving ? 0.75 : 0.1) - foamMat.opacity) * Math.min(1, dt * 2);

    // ---- flooding drags the bow down; a sunk ship slips under; rough weather rolls her
    const flood = v.compartments.reduce((a, c) => a + c.water, 0);
    const nightProgress = v.night && !v.night.done ? 1 - v.night.minutesLeft / TG.NIGHT_MINUTES : 0;   // she settles by the head
    const targetTrim = v.status === "sunk" ? 0.32 : Math.max(Math.min(0.14, flood * 0.02), nightProgress * 0.24);
    const targetSink = v.status === "sunk" ? -2.6 : -Math.max(Math.min(0.5, flood * 0.08), nightProgress * 1.6);
    trim += (targetTrim - trim) * Math.min(1, dt * 0.6);
    sink += (targetSink - sink) * Math.min(1, dt * 0.6);
    ship.position.y = sink + Math.sin(t * 0.8) * 0.04 * Math.sqrt(wx.roll);
    ship.rotation.z = -trim + Math.sin(t * 0.45) * 0.006 * wx.roll;
    ship.rotation.x = Math.sin(t * 0.6) * 0.012 * wx.roll;

    // ---- paint job
    const lv = `${s.career.livery.hull}/${s.career.livery.funnel}`;
    if (lv !== livery) {
      livery = lv;
      const hull = TG.LIVERIES.hull.find(x => x.id === s.career.livery.hull) || TG.LIVERIES.hull[0];
      const funnel = TG.LIVERIES.funnel.find(x => x.id === s.career.livery.funnel) || TG.LIVERIES.funnel[0];
      mats.hull.color.setHex(hull.color);
      mats.funnel.color.setHex(funnel.color);
      mats.funnelTop.color.setHex(funnel.top);
    }

    // ---- smoke: thick while studying, a wisp in port
    smokeTimer -= dt;
    if (smokeTimer <= 0 && v.status !== "sunk") {
      smokeTimer = sailing ? 0.09 : 0.6;
      const top = funnelTops[Math.floor(Math.random() * 3)];   // the 4th funnel never smoked
      particles.emit(top, tmp.set(-(sailing ? 1.6 : 0.4) - Math.random() * 0.4, 0.55 + Math.random() * 0.2, (Math.random() - 0.5) * 0.2),
        { life: sailing ? 4.5 : 3, size: 0.8, grow: 1.6, color: day > 0.5 ? 0x5f574d : 0x2f2b28, alpha: sailing ? 0.6 : 0.3 });
    }
    particles.update(dt);

    // ---- pumps throw water over the side while compartments are breached
    const breached = v.compartments.filter(c => c.breached).length;
    if (lastBreached >= 0 && breached > lastBreached) shake = Math.max(shake, 1.6);
    lastBreached = breached;
    sprayTimer -= dt;
    if (breached && sprayTimer <= 0) {
      sprayTimer = 0.05;
      const side = Math.random() < 0.5 ? -1 : 1;
      spray.emit(tmp.set(8 + Math.random() * 3, 0.55, side * 1.42), new THREE.Vector3(0, 0.8, side * 1.6),
        { life: 1.1, size: 0.18, grow: 1, color: 0xdcecf5, alpha: 0.85 });
    }
    spray.update(dt);

    updatePeople(s, dt);

    // ---- harbour tugs stay with her near a port
    const portNms = TG.route.ports.map(p => p.nm);
    const nearPort = portNms.some(n => Math.abs(shownNm - n) < 2.5) && v.status === "sailing";
    tugs.forEach((tug, i) => {
      tug.group.visible = nearPort;
      if (!nearPort) return;
      tug.group.position.y = Math.sin(t * 1.3 + i) * 0.05;
      if (Math.random() < dt * 4) tugSmoke.emit(tmp.copy(tug.funnelTop).applyMatrix4(tug.group.matrix), new THREE.Vector3(-0.6, 0.5, 0), { life: 2.5, size: 0.35, grow: 1.4, color: 0x3a3632, alpha: 0.5 });
    });
    tugSmoke.update(dt);

    // ---- crowds wave from the waterfront when she's close
    let k = 0;
    for (const cr of ports.crowds) {
      const close = shipRoot.position.distanceTo(cr.center) < 90 && v.status !== "sunk";
      cr.spots.forEach(([x, z], j) => {
        const hop = close ? Math.abs(Math.sin(t * 6 + j * 1.7)) * 0.15 : 0;
        dummy.position.set(x, LAND_TOP + 0.25 + hop, z);
        dummy.scale.setScalar(close || shipRoot.position.distanceTo(cr.center) < 400 ? 1 : 0);
        dummy.updateMatrix();
        ports.crowdMesh.setMatrixAt(k++, dummy.matrix);
      });
    }
    ports.crowdMesh.instanceMatrix.needsUpdate = true;

    // ---- open sea life: dolphins at the bow, a whale now and then, passing steamers
    const openSea = !nearLand && v.status === "sailing";
    podTimer -= dt;
    if (podTime < 0 && podTimer <= 0 && openSea && moving) { podTime = 0; podSide = Math.random() < 0.5 ? -1 : 1; }
    if (podTime >= 0) {
      podTime += dt;
      pod.forEach((d, i) => {
        const ph = podTime * 2.4 + i * 1.3;
        d.visible = podTime < 11;
        d.position.set(17 - podTime * 0.5 + i * 1.4, Math.max(-0.4, Math.sin(ph) * 0.7) - 0.05, podSide * (2.4 + i * 0.7));
        d.rotation.z = Math.cos(ph) * 0.9;
      });
      if (podTime > 11) { podTime = -1; podTimer = 40 + Math.random() * 60; pod.forEach(d => { d.visible = false; }); }
    }

    whaleTimer -= dt;
    if (whaleTime < 0 && whaleTimer <= 0 && openSea) {
      whaleTime = 0;
      whale.position.copy(local([40 + Math.random() * 40, 0, (Math.random() < 0.5 ? -1 : 1) * (35 + Math.random() * 30)]));
      whale.rotation.y = heading + Math.PI * (0.8 + Math.random() * 0.4);
    }
    if (whaleTime >= 0) {
      whaleTime += dt;
      whale.visible = true;
      const rise = whaleTime < 3 ? whaleTime / 3 : whaleTime < 9 ? 1 : Math.max(0, 1 - (whaleTime - 9) / 3);
      whale.position.y = -1.2 + rise * 1.25;
      if (whaleTime > 4 && whaleTime < 6.5 && Math.random() < dt * 25) {
        worldFx.emit(tmp.copy(whale.position).setY(whale.position.y + 0.5), new THREE.Vector3((Math.random() - 0.5) * 0.6, 3 + Math.random(), (Math.random() - 0.5) * 0.6),
          { life: 1.6, size: 0.5, grow: 1.5, color: 0xe8f0f4, alpha: 0.7, gravity: 2 });
      }
      if (whaleTime > 12) { whaleTime = -1; whaleTimer = 120 + Math.random() * 150; whale.visible = false; }
    }

    steamerTimer -= dt;
    if (!steamer && steamerTimer <= 0 && openSea) {
      const palette = [[0x2d2a28, 0xb8452e, 0x1a1715], [0x2a3446, 0xe0c04a, 0x1a1715], [0x3b3330, 0xf2eee4, 0xa3352a]][Math.floor(Math.random() * 3)];
      const sm = smallShip({ length: 14, hull: palette[0], funnel: palette[1], band: palette[2] });
      const side = Math.random() < 0.5 ? -1 : 1;
      sm.group.position.copy(local([300, 0, side * 38]));
      sm.group.rotation.y = heading + Math.PI;
      scene.add(sm.group);
      steamer = { ...sm, smoke: buildParticles(sm.group, 50), honked: false, life: 0 };
    }
    if (steamer) {
      steamer.life += dt;
      steamer.group.translateX(7 * dt);
      steamer.group.position.y = Math.sin(t * 0.9) * 0.05;
      if (Math.random() < dt * 6) steamer.smoke.emit(steamer.funnelTop, new THREE.Vector3(-1.2, 0.6, 0), { life: 4, size: 0.9, grow: 1.5, color: 0x3d3833, alpha: 0.5 });
      steamer.smoke.update(dt);
      const rel = shipRoot.worldToLocal(tmp.copy(steamer.group.position));
      if (!steamer.honked && rel.x < 20) { steamer.honked = true; if (TG.audio) TG.audio.play("horn"); }
      if (rel.x < -260 || steamer.life > 150) { scene.remove(steamer.group); steamer = null; steamerTimer = 150 + Math.random() * 200; }
    }

    gulls.forEach(g => {
      g.group.visible = nearLand && wx.dark < 0.6;
      if (!g.group.visible) return;
      g.a += g.speed * dt;
      g.group.position.set(Math.cos(g.a) * g.r, g.h + Math.sin(t + g.r) * 0.6, Math.sin(g.a) * g.r);
      g.group.rotation.y = -g.a + (g.speed > 0 ? 0 : Math.PI);
      const flap = Math.sin(t * 9 + g.r) * 0.6;
      g.left.rotation.x = flap;
      g.right.rotation.x = -flap;
      g.group.scale.setScalar(2.5);
    });

    // ---- fireworks over New York
    if (fireworks > 0) {
      fwTimer -= realDt;
      if (fwTimer <= 0) {
        fireworks--;
        fwTimer = 0.7 + Math.random() * 0.6;
        const center = (ports.statue ? ports.statue.group.position : shipRoot.position).clone().add(tmp.set((Math.random() - 0.5) * 40, 30 + Math.random() * 25, (Math.random() - 0.5) * 40));
        const color = [0xff5a4f, 0xffd166, 0x7bdff2, 0xc77dff, 0xf7f7f7][Math.floor(Math.random() * 5)];
        for (let i = 0; i < 34; i++) {
          const dir = new THREE.Vector3().randomDirection().multiplyScalar(8 + Math.random() * 4);
          worldFx.emit(center, dir, { life: 1.8, size: 1.1, grow: 0.2, color, alpha: 1, gravity: 4, glow: true });
        }
        if (TG.audio) TG.audio.play("pop");
      }
    }
    worldFx.update(dt);

    // ---- The Night: lifeboats on the water, distress rockets in the sky
    const launched = v.night ? v.night.boats : 0;
    waterBoats.forEach((b, i) => {
      b.visible = i < launched;
      if (b.visible) b.position.y = 0.05 + Math.sin(t * 1.2 + i) * 0.04;
    });
    if (v.night && !v.night.done) {
      rocketTimer -= realDt;
      if (rocketTimer <= 0) {
        rocketTimer = 7 + Math.random() * 6;
        const from = local([6, 2, 0]);
        for (let i = 0; i < 14; i++) {
          worldFx.emit(from, new THREE.Vector3((Math.random() - 0.5) * 3, 16 + Math.random() * 3, (Math.random() - 0.5) * 3),
            { life: 2.4, size: i ? 0.35 : 0.6, grow: 0.2, color: 0xfff6e0, alpha: 1, gravity: 7, glow: true });
        }
        if (TG.audio) TG.audio.play("pop");
      }
    }

    // ---- icebergs sit on the route ahead, just off the ship's track
    const ahead = new Set();
    const fateBerg = !v.fate && TG.route.fateNm - shownNm > 0 && TG.route.fateNm - shownNm <= 90 ? [{ id: "fate", at: TG.route.fateNm }] : [];
    for (const b of [...v.icebergs, ...fateBerg]) {
      const nm = b.at - shownNm;
      if (nm <= 0 || nm > 90) continue;
      ahead.add(b.id);
      const seed = typeof b.id === "number" ? b.id : 7;   // "fate" is the historical iceberg
      if (!bergs.has(b.id)) {
        const mesh = new THREE.Mesh(icebergGeometry(seed * 1.7), bergMat);
        mesh.castShadow = true;
        if (b.id === "fate") mesh.scale.setScalar(1.7);
        const p = routePoint(b.at);
        const side = seed % 2 ? 1 : -1;
        mesh.position.copy(p.pos).add(tmp.set(Math.sin(p.heading) * 9 * side, 0.6, Math.cos(p.heading) * 9 * side));
        scene.add(mesh);
        bergs.set(b.id, mesh);
      }
      const mesh = bergs.get(b.id);
      mesh.position.y = 0.6 + Math.sin(t * 0.5 + seed) * 0.08;
    }
    for (const [id, mesh] of bergs) {
      if (!ahead.has(id)) { scene.remove(mesh); mesh.geometry.dispose(); bergs.delete(id); }
    }
    for (let i = tempBergs.length - 1; i >= 0; i--) {
      const tb = tempBergs[i];
      tb.life -= realDt;
      if (tb.life <= 0) { scene.remove(tb.mesh); tb.mesh.geometry.dispose(); tempBergs.splice(i, 1); }
    }

    // ---- camera: preset moves, cinematic cuts while idle, iceberg-strike shake
    const nowMs = performance.now();
    if (move) {
      move.t = Math.min(1, move.t + realDt / move.seconds);
      const k2 = THREE.MathUtils.smootherstep(move.t, 0, 1);
      camera.position.lerpVectors(move.fromPos, local(move.toPos), k2);
      controls.target.lerpVectors(move.fromTarget, local(move.toTarget), k2);
      if (move.t >= 1) move = null;
    }
    const idle = nowMs > idleUntil && !move;
    if (idle && userView !== "sky" && nowMs > nextCut && nowMs > cutUntil) {
      cinemaIndex = (cinemaIndex + 1) % CINEMA.length;
      view(CINEMA[cinemaIndex], 5, false);
      nextCut = nowMs + 18000;
    }
    controls.autoRotate = idle && camDist < 200;
    controls.update();
    const saved = camera.position.clone();
    if (shake > 0) {
      shake -= realDt;
      camera.position.add(tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.25 * shake));
    }
    renderer.render(scene, camera);
    camera.position.copy(saved);
  }
  frame();
  return { view, cutscene };
}

const container = document.getElementById("scene3d");
try {
  TG.scene3d = create(container);
} catch (error) {
  container.innerHTML = `<p class="scene-error">The 3D view couldn't start on this computer (${error.message}). The rest of the game still works.</p>`;
  console.error(error);
}
