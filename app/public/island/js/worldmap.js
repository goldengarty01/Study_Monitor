/* The world map: real coastlines (Natural Earth, public domain) in bold colours, with the whole
   50-level route around the world. Sailed legs are solid, the rest dashed; shipyards get an anchor.
   The minimap is the same map zoomed in on where you are. */
(function () {
  // The route circles the globe westward from the South Pacific to the Caribbean; centring on 65°E puts
  // the map's edge in the one stretch of ocean the route doesn't cross (the eastern Pacific).
  const CENTER_LON = 65;

  /** TopoJSON -> list of rings of [x, lat], x = longitude relative to the centre. */
  function decode(topo) {
    const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate;
    const arcs = topo.arcs.map(arc => {
      let x = 0, y = 0;
      return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; });
    });
    const ring = ids => {
      const pts = [];
      for (const i of ids) {
        const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i];
        pts.push(...(pts.length ? a.slice(1) : a));
      }
      return pts;
    };
    const rings = [];
    const add = g => {
      if (g.type === "Polygon") g.arcs.forEach(r => rings.push(ring(r)));
      if (g.type === "MultiPolygon") g.arcs.forEach(p => p.forEach(r => rings.push(ring(r))));
      if (g.type === "GeometryCollection") g.geometries.forEach(add);
    };
    add(topo.objects.land);
    // Unwrap longitudes so rings crossing the map edge stay continuous (they're drawn three times anyway)
    return rings.map(r => {
      let prev = null;
      const out = r.map(([lon, lat]) => {
        let x = lon - CENTER_LON;
        if (prev !== null) while (x - prev > 180) x -= 360;
        if (prev !== null) while (x - prev < -180) x += 360;
        prev = x;
        return [x, lat];
      });
      const shift = Math.round(out[0][0] / 360) * 360;
      return out.map(([x, lat]) => [x - shift, lat]);
    });
  }

  let rings = null;
  const ready = fetch("vendor/land-110m.json").then(r => r.json()).then(t => { rings = decode(t); }).catch(() => { rings = []; });

  /** Map position (0..1, 0..1) of a lon/lat. */
  const toUV = (lon, lat) => {
    let x = lon - CENTER_LON;
    while (x < -180) x += 360;
    while (x >= 180) x -= 360;
    return [(x + 180) / 360, (90 - lat) / 180];
  };

  // The route: every port in the order you reach it
  let ROUTE = null;
  function route() {
    if (ROUTE) return ROUTE;
    ROUTE = [{ id: CW.LEVELS[0].from, level: 0 }];
    CW.LEVELS.forEach((l, i) => { if (l.kind === "voyage" || l.kind === "dive") ROUTE.push({ id: l.to, level: i }); });
    ROUTE.forEach(r => { r.place = CW.PLACES[r.id]; r.uv = toUV(...r.place.at); r.yard = CW.LEVELS.some(l => (l.kind === "shipyard" || l.kind === "upgrade") && l.from === r.id); });
    return ROUTE;
  }

  /** Where you are: index into the route (fractional while sailing). */
  function routePos(s) {
    const R = route(), L = CW.missionOf(s);
    const idxOf = id => { for (let i = R.length - 1; i >= 0; i--) if (R[i].id === id && R[i].level <= s.mission) return i; return 0; };
    if (L.kind === "voyage" || L.kind === "dive") {
      const a = idxOf(L.from) , k = s.stage === "working" ? CW.missionProgress(s) : 1;
      return a + k;
    }
    return idxOf(L.from);
  }
  CW.routePos = routePos;

  CW.createWorldMap = function (canvas, { zoom = 1 } = {}) {
    const g = canvas.getContext("2d");
    let base = null;

    function drawBase(W, H) {
      base = document.createElement("canvas");
      base.width = W;
      base.height = H;
      const b = base.getContext("2d"), s = devicePixelRatio;
      const sea = b.createLinearGradient(0, 0, 0, H);
      sea.addColorStop(0, "#0d5ea8");
      sea.addColorStop(0.5, "#1b86d6");
      sea.addColorStop(1, "#0d5ea8");
      b.fillStyle = sea;
      b.fillRect(0, 0, W, H);
      b.strokeStyle = "rgba(255,255,255,0.12)";
      b.lineWidth = 1;
      for (let lon = -180; lon <= 180; lon += 30) { const x = (lon + 180) / 360 * W; b.beginPath(); b.moveTo(x, 0); b.lineTo(x, H); b.stroke(); }
      for (let lat = -60; lat <= 60; lat += 30) { const y = (90 - lat) / 180 * H; b.beginPath(); b.moveTo(0, y); b.lineTo(W, y); b.stroke(); }
      const outline = () => {
        for (const r of rings) {
          for (const off of [-360, 0, 360]) {
            b.beginPath();
            r.forEach(([x, lat], i) => {
              const px = (x + off + 180) / 360 * W, py = (90 - lat) / 180 * H;
              if (i) b.lineTo(px, py); else b.moveTo(px, py);
            });
            b.closePath();
            b.fill();
            b.stroke();
          }
        }
      };
      // A pale shallow-water halo, then bold land with a dark coastline
      b.fillStyle = "rgba(120,220,255,0.35)";
      b.strokeStyle = "rgba(120,220,255,0.35)";
      b.lineWidth = 5 * s * Math.sqrt(zoom);
      b.lineJoin = "round";
      outline();
      b.fillStyle = "#8fd35a";
      b.strokeStyle = "#2f6d22";
      b.lineWidth = 1.4 * s * Math.sqrt(zoom);
      outline();
    }

    function draw(state, t = 0) {
      const w = Math.round(canvas.clientWidth * devicePixelRatio) || 600, h = Math.round(w / 2);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (!rings) { ready.then(() => draw(state, t)); return; }
      const W = w * zoom, H = h * zoom;
      if (!base || base.width !== W) drawBase(W, H);

      const s = devicePixelRatio, R = route(), pos = routePos(state);
      const i0 = Math.floor(pos), k = pos - i0, here = R[i0], next = R[Math.min(i0 + 1, R.length - 1)];
      let du = next.uv[0] - here.uv[0];
      if (Math.abs(du) > 0.5) du -= Math.sign(du);   // this leg crosses the map's edge
      const meU = (((here.uv[0] + du * k) % 1) + 1) % 1, meV = here.uv[1] + (next.uv[1] - here.uv[1]) * k;
      // Zoomed: keep "you" in the middle (the map wraps left-right)
      let ox = 0, oy = 0;
      if (zoom > 1) {
        ox = meU * W - w / 2;
        oy = Math.max(0, Math.min(H - h, meV * H - h / 2));
        const ow = ((ox % W) + W) % W;
        g.drawImage(base, ow, oy, Math.min(w, W - ow), h, 0, 0, Math.min(w, W - ow), h);
        if (W - ow < w) g.drawImage(base, 0, oy, w - (W - ow), h, W - ow, 0, w - (W - ow), h);
      } else g.drawImage(base, 0, 0);
      const X = u => { let x = u * W - ox; if (zoom > 1) { while (x < -W / 2) x += W; while (x > W / 2 + w) x -= W; } return x; };
      const Y = v => v * H - oy;

      const seg = (a, b, style) => {
        let [x1, y1] = [X(a[0]), Y(a[1])], [x2, y2] = [X(b[0]), Y(b[1])];
        let wrap = 0;
        if (Math.abs(x2 - x1) > W / 2) { wrap = x2 > x1 ? -W : W; x2 += wrap; }   // wrap the short way round
        g.setLineDash(style.dash || []);
        g.strokeStyle = style.color;
        g.lineWidth = style.width * s;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        if (wrap) { g.moveTo(x1 - wrap, y1); g.lineTo(x2 - wrap, y2); }   // and its other half, at the far edge
        g.stroke();
        g.setLineDash([]);
      };
      g.lineCap = "round";
      // The planned route, then what you've sailed
      for (let i = 0; i < R.length - 1; i++) seg(R[i].uv, R[i + 1].uv, { color: "rgba(255,255,255,0.85)", width: 1.6, dash: [4 * s, 4 * s] });
      for (let i = 0; i < i0; i++) seg(R[i].uv, R[i + 1].uv, { color: "#ff7b54", width: 3 });
      if (k > 0) seg(here.uv, [meU, meV], { color: "#ff7b54", width: 3 });

      // Ports: sailed ones orange, the rest white; shipyards get an anchor
      R.forEach((r, i) => {
        const x = X(r.uv[0]), y = Y(r.uv[1]);
        if (x < -20 || x > w + 20) return;
        g.beginPath();
        g.arc(x, y, (r.yard ? 3.6 : 2.6) * s * Math.min(1.6, Math.sqrt(zoom)), 0, Math.PI * 2);
        g.fillStyle = i <= i0 ? "#ff7b54" : "#ffffff";
        g.fill();
        g.lineWidth = 1.2 * s;
        g.strokeStyle = "#16324f";
        g.stroke();
        if (r.yard && w > 500) {
          g.font = `${10 * s}px sans-serif`;
          g.textAlign = "center";
          g.fillText("⚓", x, y - 6 * s);
        }
      });

      // Labels: where you are and where you're heading (and, on the big map, the shipyard ports)
      const label = (text, x, y, bold) => {
        g.font = `${bold ? 600 : 500} ${(bold ? 12 : 10.5) * s}px Fredoka, sans-serif`;
        g.textAlign = x > w * 0.75 ? "right" : "left";
        const dx = x > w * 0.75 ? -9 * s : 9 * s;
        g.lineWidth = 3.5 * s;
        g.strokeStyle = "rgba(255,255,255,0.9)";
        g.strokeText(text, x + dx, y - 7 * s);
        g.fillStyle = "#16324f";
        g.fillText(text, x + dx, y - 7 * s);
      };
      if (zoom === 1 && w > 700) R.forEach((r, i) => { if (r.yard && i !== i0 && r !== next) label(r.place.name.split(",")[0], X(r.uv[0]), Y(r.uv[1]), false); });
      if (next !== here) label(`→ ${next.place.name.split(",")[0]}`, X(next.uv[0]), Y(next.uv[1]), false);

      // A pulsing "you are here"
      const px = X(meU), py = Y(meV), pulse = (t / 1000) % 1.6 / 1.6;
      g.beginPath();
      g.arc(px, py, (6 + pulse * 14) * s, 0, Math.PI * 2);
      g.lineWidth = 2 * s;
      g.strokeStyle = `rgba(255,210,63,${1 - pulse})`;
      g.stroke();
      g.beginPath();
      g.arc(px, py, 5.5 * s, 0, Math.PI * 2);
      g.fillStyle = "#ffd23f";
      g.fill();
      g.strokeStyle = "#16324f";
      g.stroke();
      const L = CW.missionOf(state);
      label((L.kind === "voyage" || L.kind === "dive") && state.stage === "working" ? (L.kind === "dive" ? "You (diving)" : "You (at sea)") : `You: ${here.place.name.split(",")[0]}`, px, py, true);
    }

    return { draw };
  };
})();
