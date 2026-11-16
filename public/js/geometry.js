// geometry.js — exact figure construction engine.
//
// The AI declares a figure SEMANTICALLY (sides, angles, radius…) and this engine
// computes the true drawing: a right angle is drawn at exactly 90°, sides are
// drawn to scale against each other, angle arcs follow the real vertex angles.
// Classic compass-and-straightedge solving (circle intersection, ray
// intersection, law of cosines) in math coordinates, then scaled to fit the canvas.
//
// Output: the same element list renderElementsSVG() draws
// (polygon / line / ray / circle / rect / angle / label / point).
(function () {
  'use strict';

  const DEG = Math.PI / 180;
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
  const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const mul = (p, k) => [p[0] * k, p[1] * k];
  const vlen = (p) => Math.hypot(p[0], p[1]);
  const unit = (p) => { const l = vlen(p) || 1; return [p[0] / l, p[1] / l]; };
  const polar = (deg, r) => [r * Math.cos(deg * DEG), r * Math.sin(deg * DEG)];

  // angle at vertex V between rays to P and Q (degrees, 0..180)
  function angleAt(v, p, q) {
    const a = Math.acos(Math.max(-1, Math.min(1, (unit(sub(p, v))[0] * unit(sub(q, v))[0] + unit(sub(p, v))[1] * unit(sub(q, v))[1]))));
    return a / DEG;
  }

  // circle–circle intersection (compass): points at distance ra from A and rb from B
  function circles(A, ra, B, rb) {
    const c = vlen(sub(B, A));
    if (c < 1e-9) return null;
    const x = (ra * ra + c * c - rb * rb) / (2 * c);
    const y2 = ra * ra - x * x;
    if (y2 < -1e-9) return null; // constraints impossible — clamp instead of failing
    const y = Math.sqrt(Math.max(0, y2));
    const u = unit(sub(B, A));
    const n = [-u[1], u[0]];
    return add(add(A, mul(u, x)), mul(n, y)); // above the AB line
  }

  // ray from P towards angle deg, ray from Q towards angle deg — intersection
  function rays(P, aDeg, Q, bDeg) {
    const d1 = polar(aDeg, 1), d2 = polar(bDeg, 1);
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-9) return null;
    const t = ((Q[0] - P[0]) * d2[1] - (Q[1] - P[1]) * d2[0]) / den;
    return add(P, mul(d1, t));
  }

  // ---- triangle solver: exact vertices from whatever the spec gives ----
  function solveTriangle(spec) {
    const s = spec.sides || {};
    const an = spec.angles || {};
    const side = (k) => num(s[k] ?? s[k.split('').reverse().join('')]); // AB==BA, AC==CA…
    const AB = side('AB'), BC = side('BC'), CA = side('CA');
    const A = num(an.A), B = num(an.B), C = num(an.C);
    const right = spec.rightAngle || null;

    // right triangles first: place the right-angle vertex at the origin with its
    // two legs along the axes — a true 90° every time, hypotenuse solved by Pythagoras
    if (right) {
      const nbrs = { A: ['B', 'C'], B: ['A', 'C'], C: ['A', 'B'] }[right];
      const legOf = (v) => side(right + v);
      const hypKey = nbrs[0] + nbrs[1];
      let l1 = legOf(nbrs[0]), l2 = legOf(nbrs[1]), h = side(hypKey);
      // the AI sometimes mislabels which side is the hypotenuse — the longest is always it
      if (h != null && l1 != null && l2 == null && l1 >= h) { const t = l1; l1 = h; h = t; }
      if (h != null && l2 != null && l1 == null && l2 >= h) { const t = l2; l2 = h; h = t; }
      if (h != null && l1 != null && l2 == null) l2 = Math.sqrt(Math.max(h * h - l1 * l1, 0.04));
      else if (h != null && l1 == null && l2 != null) l1 = Math.sqrt(Math.max(h * h - l2 * l2, 0.04));
      if (l1 != null && l2 != null) {
        const R = [0, 0];
        const pos = { [right]: R, [nbrs[0]]: [l1, 0], [nbrs[1]]: [0, l2] };
        return pos;
      }
    }

    const rightDeg = (v) => (right === v ? 90 : null);

    let P;
    if (AB != null && CA != null && (A != null || right === 'A')) {
      // SAS at A (right angle included)
      const theta = A != null ? A : 90;
      P = { A: [0, 0], B: [AB, 0], C: polar(theta, CA) };
    } else if (AB != null && BC != null && (B != null || right === 'B')) {
      const theta = B != null ? B : 90;
      P = { A: [0, 0], B: [AB, 0], C: add([AB, 0], polar(180 - theta, BC)) };
    } else if (AB != null && BC != null && CA != null) {
      // SSS — compass intersection of the two side circles
      const c = circles([0, 0], CA, [AB, 0], BC);
      if (!c) return null;
      P = { A: [0, 0], B: [AB, 0], C: c };
    } else if (AB != null && (A != null || right === 'A') && (B != null || right === 'B')) {
      // ASA — two rays meet
      const aDeg = A != null ? A : 90;
      const bDeg = B != null ? B : 90;
      const c = rays([0, 0], aDeg, [AB, 0], 180 - bDeg);
      if (!c) return null;
      P = { A: [0, 0], B: [AB, 0], C: c };
    } else if (CA != null && BC != null && right === 'C') {
      // right angle at C with both legs given
      const L = Math.max(CA, BC), H = Math.min(CA, BC);
      P = { A: [0, 0], B: [L, 0], C: [L, H] }; // legs BC (bottom) and CA (side)
    } else if (AB != null && (CA != null || BC != null)) {
      // only one more side — draw an honest isosceles-ish best effort
      const h = (CA != null ? CA : BC);
      const half = AB / 2;
      const hh = Math.sqrt(Math.max(h * h - half * half, (0.15 * h) ** 2));
      P = { A: [0, 0], B: [AB, 0], C: [half, hh] };
    } else {
      // nothing constraining — equilateral default
      const side = 5;
      P = { A: [0, 0], B: [side, 0], C: polar(60, side) };
    }
    return P;
  }

  function num(v) {
    if (v == null || v === '?' || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  // angle marks from the true geometry: arc between the two adjacent edges
  function angleElement(V, P, Q, text, opts = {}) {
    return { t: 'angle', at: V, b1: P, b2: Q, text, ...(opts.square ? { square: true } : {}), ...(opts.color ? { color: opts.color } : {}) };
  }

  function centroidOf(pts) {
    return pts.reduce((s, p) => add(s, p), [0, 0]).map((c) => c / pts.length);
  }

  // label anchors stay on the geometry; the offset to the text is SCREEN pixels
  // (ldx/ldy in math orientation — transform flips y), so labels never hug the lines
  function sideLabelPts(P, Q, cen) {
    const mid = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
    const n = unit(sub(mid, cen));
    return { anchor: mid, ldx: n[0] * 16, ldy: -n[1] * 16 };
  }

  function vertexLabelPt(pt, cen) {
    const dir = unit(sub(pt, cen));
    return { ldx: dir[0] * 15, ldy: -dir[1] * 15 };
  }

  // ---- figure builders (unit space, y up) — each returns { pts, elements } ----
  const builders = {

    triangle(spec) {
      const P = solveTriangle(spec) || { A: [0, 0], B: [5, 0], C: polar(60, 5) };
      const pts = [P.A, P.B, P.C];
      const cen = centroidOf(pts);
      const els = [{ t: 'polygon', pts, fill: true }];
      const names = { A: P.A, B: P.B, C: P.C };
      const pairs = { AB: [P.A, P.B], BC: [P.B, P.C], CA: [P.C, P.A] };

      // side labels (gold dashed when the label holds "?")
      const labels = spec.labels || {};
      for (const k of Object.keys(pairs)) {
        const text = labels[k] ?? labels[k.split('').reverse().join('')];
        if (!text) continue;
        const [p1, p2] = pairs[k];
        const unknown = String(text).includes('?');
        const pos = sideLabelPts(p1, p2, cen);
        els.push({ t: 'label', x: pos.anchor[0], y: pos.anchor[1], ldx: pos.ldx, ldy: pos.ldy, text, color: unknown ? '#b8860b' : null });
        if (unknown) els.push({ t: 'line', from: p1, to: p2, dash: true, color: '#b8860b' });
      }

      // vertex letters outside the shape
      if (spec.vertexLabels !== false) {
        for (const v of Object.keys(names)) {
          const pos = vertexLabelPt(names[v], cen);
          els.push({ t: 'label', x: names[v][0], y: names[v][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#1c2e1c' });
        }
      }

      // angle marks — exact arcs (square marker at a true right angle)
      const right = spec.rightAngle;
      const angleLabels = spec.angleLabels || {};
      for (const v of Object.keys(names)) {
        const nbrs = Object.keys(pairs).filter((k) => k.includes(v))
          .map((k) => pairs[k][pairs[k][0] === names[v] ? 1 : 0]);
        if (nbrs.length < 2) continue;
        const isRight = right === v || Math.abs(angleAt(names[v], nbrs[0], nbrs[1]) - 90) < 0.5;
        const text = isRight ? (angleLabels[v] || '90°') : (angleLabels[v] || null);
        if (!text && !isRight) continue;
        els.push(angleElement(names[v], nbrs[0], nbrs[1], text, { square: isRight }));
      }
      return { pts, els };
    },

    rectangle(spec) {
      const w = num(spec.width) || 5, h = num(spec.height) || num(spec.width) || 3;
      const pts = [[0, 0], [w, 0], [w, h], [0, h]];
      const cen = centroidOf(pts);
      const els = [{ t: 'rect', from: pts[0], to: pts[2], fill: true }];
      const midPairs = [
        [pts[0], pts[1], spec.labels?.width], [pts[1], pts[2], spec.labels?.height],
        [pts[2], pts[3], spec.labels?.width], [pts[3], pts[0], spec.labels?.height],
      ];
      for (const [p1, p2, text] of midPairs) {
        if (!text) continue;
        const pos = sideLabelPts(p1, p2, cen);
        els.push({ t: 'label', x: pos.anchor[0], y: pos.anchor[1], ldx: pos.ldx, ldy: pos.ldy, text, color: String(text).includes('?') ? '#b8860b' : null });
      }
      if (spec.vertexLabels !== false) {
        ['D', 'C', 'B', 'A'].forEach((v, i) => {
          const pos = vertexLabelPt(pts[i], cen);
          els.push({ t: 'label', x: pts[i][0], y: pts[i][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#1c2e1c' });
        });
      }
      return { pts, els };
    },

    circle(spec) {
      const r = num(spec.radius) || 5;
      const O = [0, 0];
      const els = [{ t: 'circle', c: O, r, fill: true }, { t: 'point', at: O, label: spec.centerLabel || 'O', dy: -12 }];
      const hasChord = spec.chord != null;
      // radius drawn on the side away from the chord so the two never collide
      const a = hasChord ? -25 : 25;
      const edge = polar(a, r);
      els.push({ t: 'line', from: O, to: edge, color: '#17255c' });
      if (spec.labels?.radius) {
        const mid = mul(edge, 0.55);
        const n = [-Math.sin(a * DEG), Math.cos(a * DEG)];
        els.push({ t: 'label', x: mid[0], y: mid[1], ldx: n[0] * 14, ldy: n[1] * 14, text: spec.labels.radius, color: String(spec.labels.radius).includes('?') ? '#b8860b' : null });
      }
      if (hasChord) {
        // chord length c → half-angle β at the center; the chord sits left of O at
        // distance r·cos(β) — the classic "distance from center to chord" figure
        const cLen = num(spec.chord) || 1.6 * r;
        const beta = Math.asin(Math.min(1, cLen / (2 * r)));
        const c1 = polar(180 - beta / DEG, r), c2 = polar(180 + beta / DEG, r);
        els.push({ t: 'line', from: c1, to: c2, dash: true });
        if (spec.labels?.chord) {
          els.push({ t: 'label', x: mul(add(c1, c2), 0.5)[0], y: mul(add(c1, c2), 0.5)[1], ldx: -34, ldy: 0, text: spec.labels.chord, color: String(spec.labels.chord).includes('?') ? '#b8860b' : null });
        }
        if (spec.distanceMark) {
          const mid = mul(add(c1, c2), 0.5);
          els.push({ t: 'line', from: O, to: mid, dash: true, color: '#b8860b' });
          els.push({ t: 'label', x: mid[0], y: mid[1], ldx: 26, ldy: 10, text: spec.labels?.distance || '?', color: '#b8860b' });
        }
      }
      if (spec.diameter) {
        const d1 = polar(25, -r), d2 = polar(25, r);
        els.push({ t: 'line', from: d1, to: d2, dash: true });
        if (spec.labels?.diameter) els.push({ t: 'label', x: 0, y: 0, ldx: 0, ldy: 22, text: spec.labels.diameter });
      }
      return { pts: [[-r, -r], [r, r]], els };
    },

    forces(spec) {
      const bw = num(spec.block?.[0]) || 2.4, bh = num(spec.block?.[1]) || 1.4;
      const els = [{ t: 'rect', from: [-bw / 2, -bh / 2], to: [bw / 2, bh / 2], fill: true }];
      const forces = Array.isArray(spec.forces) && spec.forces.length ? spec.forces : [];
      const maxSize = Math.max(...forces.map((f) => num(f.size) || 1), 1);
      const arm = Math.max(bw, bh) * 0.9 + 0.8;
      const pts = [[-bw / 2 - arm, -bh / 2 - 0.6], [bw / 2 + arm, bh / 2 + 0.8]];
      for (const f of forces) {
        const L = arm * ((num(f.size) || 1) / maxSize);
        const dirDeg = num(f.angle) || 0;
        const tip = polar(dirDeg, L);
        const u = polar(dirDeg, 1);
        els.push({ t: 'ray', from: [0, 0], to: tip, arrow: 'end', color: f.color || '#17255c' });
        // label just past the arrowhead along the force direction, in screen px
        els.push({ t: 'label', x: tip[0], y: tip[1], ldx: u[0] * 20 + (Math.abs(u[0]) < 0.3 ? 0 : 6), ldy: -u[1] * 20 - 8, text: f.label || '', color: f.color || null });
      }
      return { pts, els };
    },

    angle(spec) {
      const theta = num(spec.angle) || 60;
      const L = 1;
      const V = [0, 0];
      const p1 = polar(0, L), p2 = polar(theta, L);
      const els = [
        { t: 'ray', from: V, to: p1, arrow: 'end' },
        { t: 'ray', from: V, to: p2, arrow: 'end' },
        angleElement(V, p1, p2, spec.label || (theta + '°'), { square: Math.abs(theta - 90) < 0.5 }),
      ];
      const bis = polar(theta / 2, L * 0.62);
      els.push({ t: 'label', x: bis[0], y: bis[1], ldx: 14, ldy: -6, text: spec.label || (theta + '°'), color: '#e8a020' });
      if (spec.vertexLabel) els.push({ t: 'point', at: V, label: spec.vertexLabel, dx: -14, dy: -8 });
      return { pts: [[-0.2, -0.2], [L + 0.3, L + 0.3]], els };
    },

    axes(spec) {
      const xr = spec.xRange || [-4, 6];
      const yr = spec.yRange || [-2, 10];
      const els = [
        { t: 'ray', from: [xr[0] - 0.4, 0], to: [xr[1] + 0.4, 0], arrow: 'end' },
        { t: 'ray', from: [0, yr[0] - 0.4], to: [0, yr[1] + 0.4], arrow: 'end' },
        { t: 'label', x: xr[1] + 0.4, y: 0, ldx: 14, ldy: 6, text: 'x' },
        { t: 'label', x: 0, y: yr[1] + 0.4, ldx: 14, ldy: 0, text: 'y' },
      ];
      // ticks every step units
      const step = num(spec.step) || 1;
      for (let x = Math.ceil(xr[0] / step) * step; x <= xr[1]; x += step) {
        if (Math.abs(x) < 1e-9) continue;
        els.push({ t: 'line', from: [x, -0.12], to: [x, 0.12] });
      }
      for (let y = Math.ceil(yr[0] / step) * step; y <= yr[1]; y += step) {
        if (Math.abs(y) < 1e-9) continue;
        els.push({ t: 'line', from: [-0.12, y], to: [0.12, y] });
      }
      if (spec.line) {
        const m = num(spec.line.slope) ?? 1, b = num(spec.line.intercept) || 0;
        els.push({ t: 'line', from: [xr[0], m * xr[0] + b], to: [xr[1], m * xr[1] + b], color: '#3d8b40' });
      }
      for (const pt of (Array.isArray(spec.points) ? spec.points : [])) {
        els.push({ t: 'point', at: [num(pt[0]) || 0, num(pt[1]) || 0], label: pt[2] || `(${pt[0]}, ${pt[1]})`, dy: 0.18 });
      }
      return { pts: [[xr[0], yr[0]], [xr[1], yr[1]]], els };
    },

    polygon(spec) {
      const n = Math.max(3, Math.min(12, Math.round(num(spec.sides) || 5)));
      const side = num(spec.side) || 4;
      const R = side / (2 * Math.sin(Math.PI / n));
      const pts = [];
      for (let i = 0; i < n; i++) pts.push(polar(90 + (360 / n) * i, R));
      const cen = centroidOf(pts);
      const els = [{ t: 'polygon', pts, fill: true }];
      if (spec.labels?.side) {
        const pos = sideLabelPts(pts[0], pts[1], cen);
        els.push({ t: 'label', x: pos.anchor[0], y: pos.anchor[1], ldx: pos.ldx, ldy: pos.ldy, text: spec.labels.side });
      }
      return { pts, els };
    },

    segment(spec) {
      const L = num(spec.length) || 8;
      const els = [
        { t: 'line', from: [0, 0], to: [L, 0], color: '#17255c' },
        { t: 'point', at: [0, 0] }, { t: 'point', at: [L, 0] },
      ];
      if (spec.label) els.push({ t: 'label', x: L / 2, y: 0, ldx: 0, ldy: 18, text: spec.label, color: String(spec.label).includes('?') ? '#b8860b' : null });
      if (spec.from) els.push({ t: 'label', x: 0, y: 0, ldx: -14, ldy: -12, text: spec.from });
      if (spec.to) els.push({ t: 'label', x: L, y: 0, ldx: 14, ldy: -12, text: spec.to });
      return { pts: [[-0.3, -0.4], [L + 0.3, 0.4]], els };
    },
  };

  // map unit-space → screen space (y flips) and fit the canvas
  function transform(pts, els, W, H) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    // expand the box so labels sitting just outside the shape still fit
    const m = 0.14 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1);
    const minX = Math.min(...xs) - m, maxX = Math.max(...xs) + m;
    const minY = Math.min(...ys) - m, maxY = Math.max(...ys) + m;
    const w = Math.max(maxX - minX, 1e-6), h = Math.max(maxY - minY, 1e-6);
    const pad = 24;
    const scale = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h);
    // x maps left→right; y flips (math y-up → screen y-down) — center on the box midpoint
    const ox = W / 2 - ((minX + maxX) / 2) * scale;
    const oy = H / 2 + ((minY + maxY) / 2) * scale;
    const map = (p) => [ox + p[0] * scale, oy - p[1] * scale]; // y up → y down

    const out = els.map((el) => {
      const e = { ...el };
      for (const k of ['pts', 'from', 'to', 'c', 'at', 'b1', 'b2']) {
        if (e[k] != null) e[k] = Array.isArray(e[k][0]) ? e[k].map(map) : map(e[k]);
      }
      // labels: map the anchor, then add the fixed screen-px offset (ldy already flipped)
      if (e.t === 'label') {
        e.x = Math.round((ox + e.x * scale + (e.ldx || 0)) * 10) / 10;
        e.y = Math.round((oy - e.y * scale + (e.ldy || 0)) * 10) / 10;
        delete e.ldx;
        delete e.ldy;
      } else {
        for (const k of ['x', 'y']) if (e[k] != null) e[k] = Math.round((k === 'x' ? ox + e.x * scale : oy - e.y * scale) * 10) / 10;
      }
      if (e.r != null) e.r = Math.round(e.r * scale * 10) / 10;
      return e;
    });
    return out;
  }

  // public entry: spec → element list in canvas coordinates
  function build(spec, W = 260, H = 200) {
    if (!spec || !spec.figure) return null;
    const builder = builders[spec.figure];
    if (!builder) return null;
    let built;
    try {
      built = builder(spec);
    } catch {
      return null;
    }
    if (!built || !built.els || !built.els.length) return null;
    const allPts = (built.pts || []).filter((p) => Array.isArray(p) && p.length === 2);
    return transform(allPts, built.els, W, H);
  }

  (typeof window !== 'undefined' ? window : globalThis).Geometry = { build, FIGURES: Object.keys(builders) };
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.Geometry;
})();
