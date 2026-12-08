/* The ship cutaway: decks, rooms, passengers, funnels and the 16 watertight compartments. */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const W = 1200, H = 420, SEA_Y = 300;
  const XL = 150, XR = 1070, COMP_W = (XR - XL) / 16;
  const PANEL_TOP = 180, BULKHEAD_TOP = 228, KEEL = 352;
  const HULL = "M90,160 L1110,146 C1102,230 1094,300 1084,350 Q1078,362 1060,362 L180,362 Q130,362 112,320 Q96,280 90,160 Z";

  // Compartment 0 is at the bow (right), 15 at the stern.
  const compX = i => XR - (i + 1) * COMP_W;

  const UPPER_ROOMS = [
    { from: 0, to: 2, name: "3rd Class", cls: "third" },
    { from: 3, to: 5, name: "1st Class Cabins", cls: "first" },
    { from: 6, to: 8, name: "Dining Saloon", cls: "first" },
    { from: 9, to: 11, name: "2nd Class", cls: "second" },
    { from: 12, to: 15, name: "3rd Class (aft)", cls: "third" },
  ];
  const LOWER_ROOMS = [
    { from: 0, to: 0, name: "Peak" },
    { from: 1, to: 2, name: "Cargo Hold" },
    { from: 3, to: 3, name: "Mail" },
    { from: 4, to: 9, name: "Boiler Rooms", crew: "stoker" },
    { from: 10, to: 11, name: "Engine Room", crew: "engineer" },
    { from: 12, to: 12, name: "Turbine" },
    { from: 13, to: 15, name: "Stores & Shaft" },
  ];
  const FUNNELS = [780, 660, 540, 420];   // No. 4 (aft) was a dummy for looks and ventilation

  function el(tag, attrs = {}, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  const roomX = r => compX(r.to);
  const roomW = r => (r.to - r.from + 1) * COMP_W;
  const sheerY = x => 160 - (x - 90) * 14 / 1020;   // top of the hull at x

  /** Floor positions for little people inside a room. */
  function slots(x, w, floors) {
    const out = [];
    for (const y of floors) for (let px = x + 9; px <= x + w - 9; px += 10) out.push([px, y]);
    return out;
  }

  function person(parent, x, y, cls, extra = "") {
    const g = el("g", { class: `person ${cls} ${extra}`, transform: `translate(${x},${y})` }, parent);
    el("circle", { cx: 0, cy: -11, r: 2.6 }, g);
    el("path", { d: "M-2.6,-8 h5.2 l0.8,8 h-6.8 Z" }, g);
    return g;
  }

  TG.createShip = function (container) {
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "cutaway", role: "img", "aria-label": "Cutaway of the ship" });
    container.appendChild(svg);
    const defs = el("defs", {}, svg);
    el("path", { d: HULL, id: "hull-shape" }, el("clipPath", { id: "hull-clip" }, defs));
    const skyGrad = el("linearGradient", { id: "sky-grad", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el("stop", { offset: "0%", class: "sky-top" }, skyGrad);
    el("stop", { offset: "100%", class: "sky-bottom" }, skyGrad);

    // Sky, stars, sun/moon
    el("rect", { x: 0, y: 0, width: W, height: SEA_Y + 2, fill: "url(#sky-grad)" }, svg);
    const stars = el("g", { class: "stars" }, svg);
    for (let i = 0; i < 60; i++) {
      el("circle", { cx: (i * 197) % W, cy: (i * 71) % 220 + 6, r: i % 5 === 0 ? 1.4 : 0.8 }, stars);
    }
    el("circle", { cx: 120, cy: 60, r: 22, class: "celestial" }, svg);

    // Sea behind the ship
    el("rect", { x: 0, y: SEA_Y, width: W, height: H - SEA_Y, class: "sea-back" }, svg);

    const ship = el("g", { class: "ship" }, svg);

    // Masts and the Marconi wireless aerial strung between them
    el("line", { x1: 225, y1: 166, x2: 225, y2: 26, class: "mast" }, ship);
    el("line", { x1: 1015, y1: 152, x2: 1015, y2: 20, class: "mast" }, ship);
    el("line", { x1: 225, y1: 28, x2: 1015, y2: 22, class: "aerial" }, ship);
    el("line", { x1: 1015, y1: 22, x2: 1108, y2: 148, class: "stay" }, ship);
    el("line", { x1: 225, y1: 28, x2: 96, y2: 160, class: "stay" }, ship);

    // Funnels (smoke drawn first so it sits behind)
    const smoke = el("g", { class: "smoke" }, ship);
    FUNNELS.slice(0, 3).forEach((x, f) => {
      for (let p = 0; p < 3; p++) {
        el("circle", { cx: x - 14, cy: 30, r: 9, class: "puff", style: `animation-delay:${(f * 0.5 + p * 1.1).toFixed(1)}s` }, smoke);
      }
    });
    FUNNELS.forEach(x => {
      el("polygon", { points: `${x - 22},116 ${x + 22},116 ${x + 8},34 ${x - 36},34`, class: "funnel" }, ship);
      el("polygon", { points: `${x + 5},50 ${x + 8},34 ${x - 36},34 ${x - 33},50`, class: "funnel-top" }, ship);
    });

    // Superstructure with its windows, lifeboats and the bridge
    el("rect", { x: 290, y: 112, width: 695, height: 50, class: "superstructure" }, ship);
    for (let x = 300; x < 975; x += 14) {
      el("rect", { x, y: 120, width: 6, height: 5, class: "window" }, ship);
      el("rect", { x, y: 134, width: 6, height: 5, class: "window" }, ship);
    }
    el("rect", { x: 935, y: 100, width: 50, height: 12, class: "superstructure" }, ship);
    const bridgeLabel = el("text", { x: 960, y: 95, class: "room-label above" }, ship);
    bridgeLabel.textContent = "Bridge";
    [300, 322, 344, 366, 830, 852, 874, 896].forEach(x => el("rect", { x, y: 104, width: 18, height: 7, rx: 3, class: "lifeboat" }, ship));
    const bridgeCrew = el("g", {}, ship);
    person(bridgeCrew, 950, 112, "crew");
    person(bridgeCrew, 968, 112, "crew");

    // Hull: black topsides, red below the waterline, gold sheer line
    const hull = el("g", { "clip-path": "url(#hull-clip)" }, ship);
    el("rect", { x: 80, y: 140, width: 1040, height: SEA_Y - 140, class: "hull-top" }, hull);
    el("rect", { x: 80, y: SEA_Y, width: 1040, height: 70, class: "hull-bottom" }, hull);
    el("line", { x1: 90, y1: 166, x2: 1110, y2: 152, class: "sheer-line" }, hull);
    for (let x = 160; x < 1090; x += 16) {
      const top = sheerY(x);
      el("circle", { cx: x, cy: top + (PANEL_TOP - top) / 2 + 2, r: 2, class: "porthole" }, hull);
    }

    // Cutaway panel showing the inside
    const inside = el("g", { "clip-path": "url(#hull-clip)" }, ship);
    el("rect", { x: XL - 4, y: PANEL_TOP, width: XR - XL + 8, height: KEEL - PANEL_TOP, class: "panel" }, inside);
    [204, 260, 290, 320].forEach(y => el("line", { x1: XL - 4, y1: y, x2: XR + 4, y2: y, class: "deck-line" }, inside));
    el("line", { x1: XL - 4, y1: BULKHEAD_TOP, x2: XR + 4, y2: BULKHEAD_TOP, class: "deck-line main" }, inside);

    for (const r of UPPER_ROOMS) {
      el("line", { x1: roomX(r), y1: PANEL_TOP, x2: roomX(r), y2: BULKHEAD_TOP, class: "wall" }, inside);
      const t = el("text", { x: roomX(r) + roomW(r) / 2, y: PANEL_TOP + 11, class: "room-label" }, inside);
      t.textContent = r.name;
    }
    for (const r of LOWER_ROOMS) {
      const t = el("text", { x: roomX(r) + roomW(r) / 2, y: BULKHEAD_TOP + 13, class: "room-label" }, inside);
      t.textContent = r.name;
      if (r.crew === "stoker") {
        for (let i = r.from; i <= r.to; i++) {
          el("rect", { x: compX(i) + 8, y: KEEL - 22, width: 16, height: 12, class: "furnace" }, inside);
        }
      }
      if (r.crew === "engineer") {
        const cx = roomX(r) + roomW(r) / 2, cy = KEEL - 40;
        const crank = el("g", { class: "crank", style: `transform-origin:${cx}px ${cy}px` }, inside);
        el("circle", { cx, cy, r: 16, class: "crank-wheel" }, crank);
        el("line", { x1: cx - 16, y1: cy, x2: cx + 16, y2: cy, class: "crank-spoke" }, crank);
        el("line", { x1: cx, y1: cy - 16, x2: cx, y2: cy + 16, class: "crank-spoke" }, crank);
      }
    }

    const people = el("g", {}, inside);

    // Watertight bulkheads: they stop at E deck, which is why water spills over
    const waters = [], cracks = [], drips = [];
    for (let i = 0; i < 16; i++) {
      const x = compX(i);
      waters.push(el("rect", { x, y: BULKHEAD_TOP, width: COMP_W, height: KEEL - BULKHEAD_TOP, class: "water" }, inside));
      const d = el("g", { class: "drips" }, inside);
      for (let k = 0; k < 3; k++) {
        el("circle", { cx: x + 14 + k * 14, cy: KEEL - 4, r: 2, style: `animation-delay:${k * 0.4}s` }, d);
      }
      drips.push(d);
      cracks.push(el("path", { d: `M${x + 8},${KEEL - 2} l6,-8 l5,7 l6,-9 l5,8 l6,-7 l5,9`, class: "crack" }, inside));
    }
    for (let i = 1; i < 16; i++) {
      el("line", { x1: compX(i - 1), y1: BULKHEAD_TOP, x2: compX(i - 1), y2: KEEL, class: "bulkhead" }, inside);
    }
    el("path", { d: HULL, class: "hull-outline" }, ship);

    const numbers = [];
    for (let i = 0; i < 16; i++) {
      const t = el("text", { x: compX(i) + COMP_W / 2, y: 380, class: "comp-number" }, ship);
      t.textContent = i + 1;
      numbers.push(t);
    }
    el("path", { d: "M1095,300 l26,-6 M1095,304 l30,2", class: "bow-wave" }, ship);

    // Sea in front: translucent so the hull below the waterline still shows
    const front = el("g", { class: "sea-front" }, svg);
    let wave = `M0,${SEA_Y}`;
    for (let x = 0; x < W + 240; x += 60) wave += ` q15,-5 30,0 q15,5 30,0`;
    el("path", { d: `${wave} V${H} H0 Z`, class: "wave-layer" }, front);

    const waterlineLabel = el("text", { x: 1150, y: SEA_Y - 6, class: "room-label waterline" }, svg);
    waterlineLabel.textContent = "waterline";

    let lastCounts = "";

    function placePeople(s) {
      const counts = Object.fromEntries(Object.entries(s.voyage.aboard).map(([k, n]) => [k, Math.ceil(n / 50)]));
      const key = JSON.stringify(counts);
      if (key === lastCounts) return;
      lastCounts = key;
      people.replaceChildren();
      const upperFloors = [203, BULKHEAD_TOP - 1];
      for (const cls of ["first", "second", "third"]) {
        const spots = UPPER_ROOMS.filter(r => r.cls === cls).flatMap(r => slots(roomX(r), roomW(r), upperFloors));
        // Spread people across the available spots instead of filling from one end
        const n = Math.min(counts[cls], spots.length);
        for (let k = 0; k < n; k++) {
          const [x, y] = spots[Math.floor((k + 0.5) * spots.length / n)];
          person(people, x, y, cls);
        }
      }
      const crewSpots = LOWER_ROOMS.filter(r => r.crew).flatMap(r =>
        slots(roomX(r), roomW(r), [KEEL - 1]).map(p => [...p, r.crew]));
      const crewN = Math.min(Math.max(0, counts.crew - 2), crewSpots.length);
      for (let k = 0; k < crewN; k++) {
        const [x, y, role] = crewSpots[Math.floor((k + 0.5) * crewSpots.length / crewN)];
        person(people, x, y, "crew", role);
      }
    }

    return {
      render(s, night) {
        const v = s.voyage;
        placePeople(s);
        v.compartments.forEach((c, i) => {
          waters[i].style.transform = `scaleY(${c.water.toFixed(3)})`;
          cracks[i].classList.toggle("show", c.breached);
          drips[i].classList.toggle("show", c.breached);
          numbers[i].classList.toggle("breached", c.breached);
          numbers[i].classList.toggle("flooded", c.water >= 1);
        });
        // Bow sinks lower as water comes in
        const water = v.compartments.reduce((a, c) => a + c.water, 0);
        const trim = v.status === "sunk" ? 9 : Math.min(8, water * 1.1);
        ship.style.transform = `rotate(${trim.toFixed(2)}deg)`;
        svg.classList.toggle("sailing", !!s.session);
        svg.classList.toggle("night", night);
        svg.classList.toggle("sunk", v.status === "sunk");
      },
    };
  };
})();
