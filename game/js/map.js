/* The sea chart: a 1912-style North Atlantic map with the route, ports, icebergs and the ship. */
(function () {
  const W = 1000, H = 560, LON0 = -80, LON1 = 5, LAT0 = 35, LAT1 = 61;
  const NS = "http://www.w3.org/2000/svg";

  const px = ([lon, lat]) => [(lon - LON0) / (LON1 - LON0) * W, (LAT1 - lat) / (LAT1 - LAT0) * H];
  const pts = list => list.map(p => px(p).map(n => n.toFixed(1)).join(",")).join(" ");

  function el(tag, attrs = {}, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function compassRose(g, cx, cy, r) {
    el("circle", { cx, cy, r: r + 6, class: "rose-ring" }, g);
    el("circle", { cx, cy, r: r * 0.55, class: "rose-ring thin" }, g);
    for (let i = 0; i < 16; i++) {
      const a = (i * 22.5 - 90) * Math.PI / 180;
      const len = i % 4 === 0 ? r : i % 2 === 0 ? r * 0.7 : r * 0.45;
      const w = i % 4 === 0 ? 7 : 4;
      const tip = [cx + Math.cos(a) * len, cy + Math.sin(a) * len];
      const l = [cx + Math.cos(a - Math.PI / 2) * w, cy + Math.sin(a - Math.PI / 2) * w];
      const rr = [cx + Math.cos(a + Math.PI / 2) * w, cy + Math.sin(a + Math.PI / 2) * w];
      el("polygon", { points: `${tip} ${l} ${cx},${cy}`, class: "rose-dark" }, g);
      el("polygon", { points: `${tip} ${rr} ${cx},${cy}`, class: "rose-light" }, g);
    }
    ["N", "E", "S", "W"].forEach((t, i) => {
      const a = (i * 90 - 90) * Math.PI / 180;
      const text = el("text", { x: cx + Math.cos(a) * (r + 16), y: cy + Math.sin(a) * (r + 16) + 4, class: "rose-label" }, g);
      text.textContent = t;
    });
  }

  function shipGlyph(parent) {
    // Tiny side profile pointing +x; mirrored when sailing west.
    const g = el("g", { class: "chart-ship-body" }, parent);
    el("path", { d: "M-16,0 L15,-1 L12,4 L-14,4 Z", class: "glyph-hull" }, g);
    el("rect", { x: -9, y: -4, width: 18, height: 3, class: "glyph-super" }, g);
    [-6, -1, 4, 9].forEach(x => el("rect", { x: x - 1.5, y: -9, width: 3, height: 5, class: "glyph-funnel" }, g));
    return g;
  }

  TG.createMap = function (container) {
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": "Sea chart of the voyage" });
    container.appendChild(svg);

    const defs = el("defs", {}, svg);
    const grad = el("radialGradient", { id: "sea-grad", cx: "55%", cy: "50%", r: "75%" }, defs);
    el("stop", { offset: "0%", "stop-color": "var(--sea-light)" }, grad);
    el("stop", { offset: "100%", "stop-color": "var(--sea-dark)" }, grad);

    el("rect", { x: 0, y: 0, width: W, height: H, fill: "url(#sea-grad)" }, svg);

    // Graticule every 5 degrees
    const grid = el("g", { class: "graticule" }, svg);
    for (let lon = -75; lon <= 0; lon += 5) {
      const [x] = px([lon, 0]);
      el("line", { x1: x, y1: 0, x2: x, y2: H }, grid);
      const t = el("text", { x: x + 3, y: H - 6 }, grid);
      t.textContent = `${Math.abs(lon)}°${lon < 0 ? "W" : ""}`;
    }
    for (let lat = 40; lat <= 60; lat += 5) {
      const [, y] = px([0, lat]);
      el("line", { x1: 0, y1: y, x2: W, y2: y }, grid);
      const t = el("text", { x: 4, y: y - 3 }, grid);
      t.textContent = `${lat}°N`;
    }

    // Coasts: two soft rings of shallow water, then the land itself
    const land = el("g", { class: "land" }, svg);
    for (const c of TG.COASTS) el("polygon", { points: pts(c.pts), class: "shoal-outer" }, land);
    for (const c of TG.COASTS) el("polygon", { points: pts(c.pts), class: "shoal" }, land);
    for (const c of TG.COASTS) el("polygon", { points: pts(c.pts), class: "coast" }, land);

    const deco = el("g", { class: "deco" }, svg);
    for (const w of TG.WAVES) {
      const [x, y] = px(w);
      el("path", { d: `M${x - 9},${y} q4.5,-4 9,0 t9,0`, class: "wave-mark" }, deco);
    }
    const [ix, iy] = px([-49, 43.8]);
    el("ellipse", { cx: ix, cy: iy, rx: 52, ry: 30, class: "ice-field" }, deco);
    const iceText = el("text", { x: ix, y: iy + 46, class: "ice-field-label" }, deco);
    iceText.textContent = "Ice reported, April 1912";

    for (const l of TG.MAP_LABELS) {
      const [x, y] = px(l.at);
      const t = el("text", { x, y, class: `map-label ${l.cls}`, transform: l.rot ? `rotate(${l.rot} ${x} ${y})` : "" }, deco);
      t.textContent = l.text;
    }

    compassRose(deco, ...px([-24, 39.2]), 34);

    // Scale bar (500 nm at 45°N)
    const nmPerPx = (60 * Math.cos(45 * Math.PI / 180)) / (W / (LON1 - LON0));
    const barLen = 500 / nmPerPx;
    const [bx, by] = px([-45, 36.3]);
    const bar = el("g", { class: "scale-bar" }, deco);
    for (let i = 0; i < 5; i++) {
      el("rect", { x: bx + i * barLen / 5, y: by, width: barLen / 5, height: 5, class: i % 2 ? "light" : "dark" }, bar);
    }
    const st = el("text", { x: bx + barLen / 2, y: by - 5 }, bar);
    st.textContent = "500 nautical miles";

    // Title cartouche
    const [cx, cy] = px([-22, 59.3]);
    const cart = el("g", { class: "cartouche" }, deco);
    el("rect", { x: cx - 170, y: cy - 30, width: 340, height: 62, class: "outer" }, cart);
    el("rect", { x: cx - 165, y: cy - 25, width: 330, height: 52, class: "inner" }, cart);
    const t1 = el("text", { x: cx, y: cy - 2, class: "title" }, cart);
    t1.textContent = "Chart of the North Atlantic";
    const t2 = el("text", { x: cx, y: cy + 18, class: "subtitle" }, cart);
    t2.textContent = "Maiden voyage of the R.M.S. Titanic · April 1912";

    // Route: planned (dashed) and sailed (solid)
    el("polyline", { points: pts(TG.ROUTE.map(p => p.at)), class: "route-planned" }, svg);
    const sailed = el("polyline", { class: "route-sailed" }, svg);

    const ports = el("g", { class: "ports" }, svg);
    const portNodes = TG.route.ports.map((p, i) => {
      const [x, y] = px(p.at);
      const g = el("g", { class: "port" }, ports);
      el("circle", { cx: x, cy: y, r: 5.5 }, g);
      el("circle", { cx: x, cy: y, r: 2, class: "dot" }, g);
      const offsets = [[-6, -10, "end"], [-8, 16, "end"], [-8, -10, "end"], [0, 20, "middle"]];
      const [dx, dy, anchor] = offsets[i] || [8, -8, "start"];
      const t = el("text", { x: x + dx, y: y + dy, "text-anchor": anchor }, g);
      t.textContent = p.port;
      return g;
    });

    const bergs = el("g", { class: "bergs" }, svg);
    const ship = el("g", { class: "chart-ship" }, svg);
    el("circle", { r: 14, class: "ship-pulse" }, ship);
    const shipBody = el("g", {}, ship);
    shipGlyph(shipBody);

    return {
      render(s) {
        const v = s.voyage;
        const here = TG.route.pointAt(v.distance);
        const path = TG.ROUTE.slice(0, here.seg + 1).map(p => p.at).concat([here.at]);
        sailed.setAttribute("points", pts(path));

        portNodes.forEach((g, i) => g.classList.toggle("reached", i <= v.legPort));

        bergs.replaceChildren();
        for (const b of v.icebergs) {
          const [x, y] = px(TG.route.pointAt(b.at).at);
          el("polygon", { points: `${x - 6},${y + 3} ${x - 2},${y - 6} ${x + 1},${y - 2} ${x + 4},${y - 8} ${x + 7},${y + 3}`, class: "berg" }, bergs);
        }

        const [x, y] = px(here.at);
        const seg = Math.min(here.seg, TG.ROUTE.length - 2);
        const [ax, ay] = px(TG.ROUTE[seg].at), [bx2, by2] = px(TG.ROUTE[seg + 1].at);
        const angle = Math.atan2(by2 - ay, bx2 - ax) * 180 / Math.PI;
        ship.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
        shipBody.setAttribute("transform", bx2 < ax ? `rotate(${angle - 180}) scale(-1,1)` : `rotate(${angle})`);
        ship.classList.toggle("sailing", !!s.session);
        ship.classList.toggle("sunk", v.status === "sunk");
      },
    };
  };
})();
