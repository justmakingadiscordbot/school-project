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
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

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

  // signed numbers (graph slopes/intercepts can be negative — measurements can't)
  function numAny(v) {
    if (v == null || v === '?' || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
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
          els.push({ t: 'label', x: names[v][0], y: names[v][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#0d1321' });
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
      // internal construction line: altitude (perpendicular), median (midpoint) or
      // angle bisector — foot computed exactly, drawn dashed
      if (spec.cevian) {
        const from = spec.cevian.from || 'A';
        const oppPair = { A: ['B', 'C'], B: ['C', 'A'], C: ['A', 'B'] }[from];
        const V = names[from], Q1 = names[oppPair[0]], Q2 = names[oppPair[1]];
        let foot;
        if (spec.cevian.type === 'median') {
          foot = mul(add(Q1, Q2), 0.5);
        } else if (spec.cevian.type === 'bisector') {
          const t = dist(V, Q1) / (dist(V, Q1) + dist(V, Q2)); // angle-bisector theorem
          foot = add(Q1, mul(sub(Q2, Q1), t));
        } else { // altitude — perpendicular foot on the opposite side (or its extension)
          const u = unit(sub(Q2, Q1));
          foot = add(Q1, mul(u, (V[0] - Q1[0]) * u[0] + (V[1] - Q1[1]) * u[1]));
        }
        els.push({ t: 'line', from: V, to: foot, dash: true, color: '#b8860b' });
        // label sits on the dashed line's midpoint, nudged to the interior side so it
        // never collides with the side labels
        const dDir = unit(sub(foot, V));
        const midC = mul(add(V, foot), 0.5);
        let perp = [dDir[1], -dDir[0]];
        const toCen = unit(sub(cen, midC));
        if (perp[0] * toCen[0] + perp[1] * toCen[1] < 0) perp = [-perp[0], -perp[1]];
        els.push({ t: 'label', x: midC[0], y: midC[1], ldx: perp[0] * 13, ldy: perp[1] * 13, text: spec.cevian.label || 'H', color: '#b8860b' });
        if (spec.cevian.type !== 'bisector') {
          // altitude/median meeting the base: mark the right angle only for a true altitude
          if (spec.cevian.type === 'altitude') els.push(angleElement(foot, V, Q2, null, { square: true }));
        }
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
          els.push({ t: 'label', x: pts[i][0], y: pts[i][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#0d1321' });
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
      els.push({ t: 'line', from: O, to: edge, color: '#0d1321' });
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
        els.push({ t: 'ray', from: [0, 0], to: tip, arrow: 'end', color: f.color || '#0d1321' });
        // label just past the arrowhead along the force direction, in screen px —
        // pushed fully clear of the arrow line
        els.push({
          t: 'label', x: tip[0], y: tip[1],
          ldx: u[0] * 24 + (Math.abs(u[0]) < 0.3 ? 0 : 10),
          ldy: -u[1] * 24 - (Math.abs(u[1]) < 0.3 ? 12 : 8),
          text: f.label || '', color: f.color || null,
        });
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
      // the renderer already labels the arc at its bisector — no second label needed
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
        els.push({ t: 'line', from: [xr[0], m * xr[0] + b], to: [xr[1], m * xr[1] + b], color: '#4f46e5' });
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
        { t: 'line', from: [0, 0], to: [L, 0], color: '#0d1321' },
        { t: 'point', at: [0, 0] }, { t: 'point', at: [L, 0] },
      ];
      if (spec.label) els.push({ t: 'label', x: L / 2, y: 0, ldx: 0, ldy: 18, text: spec.label, color: String(spec.label).includes('?') ? '#b8860b' : null });
      if (spec.from) els.push({ t: 'label', x: 0, y: 0, ldx: -14, ldy: -12, text: spec.from });
      if (spec.to) els.push({ t: 'label', x: L, y: 0, ldx: 14, ldy: -12, text: spec.to });
      return { pts: [[-0.3, -0.4], [L + 0.3, 0.4]], els };
    },

    // isosceles trapezium: bottom base a, top base b (centred), height h,
    // optional dashed height line with the right-angle mark
    trapezium(spec) {
      const a = num(spec.bottom) || 8, b = num(spec.top) || 4, h = num(spec.height) || 3;
      const off = (a - b) / 2;
      const pts = [[0, 0], [a, 0], [off + b, h], [off, h]];
      const cen = centroidOf(pts);
      const els = [{ t: 'polygon', pts, fill: true }];
      const put = (p1, p2, text) => {
        if (!text) return;
        const pos = sideLabelPts(p1, p2, cen);
        els.push({ t: 'label', x: pos.anchor[0], y: pos.anchor[1], ldx: pos.ldx, ldy: pos.ldy, text, color: String(text).includes('?') ? '#b8860b' : null });
      };
      put(pts[0], pts[1], spec.labels?.bottom);
      put(pts[2], pts[3], spec.labels?.top);
      put(pts[1], pts[2], spec.labels?.right);
      put(pts[3], pts[0], spec.labels?.left);
      if (spec.heightLine) {
        const fx = off + b / 2;
        els.push({ t: 'line', from: [fx, 0], to: [fx, h], dash: true, color: '#b8860b' });
        els.push({ t: 'label', x: fx, y: 0, ldx: 14, ldy: -6, text: spec.labels?.height || 'h', color: '#b8860b' });
        els.push(angleElement([fx, 0], [fx, h], [fx + 1, 0], null, { square: true }));
      }
      if (spec.vertexLabels !== false) ['A', 'B', 'C', 'D'].forEach((v, i) => {
        const pos = vertexLabelPt(pts[i], cen);
        els.push({ t: 'label', x: pts[i][0], y: pts[i][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#0d1321' });
      });
      return { pts, els };
    },

    // parallelogram / rhombus: base a, side s, included angle θ at A
    parallelogram(spec) {
      const a = num(spec.base) || 6, s = num(spec.side) || 3, th = num(spec.angle) || 60;
      const D = polar(th, s);
      const pts = [[0, 0], [a, 0], [a + D[0], D[1]], [D[0], D[1]]];
      const cen = centroidOf(pts);
      const els = [{ t: 'polygon', pts, fill: true }];
      els.push(angleElement(pts[0], pts[1], pts[3], num(spec.angle) + '°'));
      const put = (p1, p2, text) => {
        if (!text) return;
        const pos = sideLabelPts(p1, p2, cen);
        els.push({ t: 'label', x: pos.anchor[0], y: pos.anchor[1], ldx: pos.ldx, ldy: pos.ldy, text, color: String(text).includes('?') ? '#b8860b' : null });
      };
      put(pts[0], pts[1], spec.labels?.base);
      put(pts[3], pts[2], spec.labels?.base ? String(spec.labels.base) : spec.labels?.top);
      put(pts[1], pts[2], spec.labels?.side);
      put(pts[0], pts[3], spec.labels?.side);
      if (spec.diagonal) {
        els.push({ t: 'line', from: pts[0], to: pts[2], dash: true, color: '#b8860b' });
        els.push({ t: 'label', x: (pts[0][0] + pts[2][0]) / 2, y: (pts[0][1] + pts[2][1]) / 2, ldx: 0, ldy: -12, text: spec.labels?.diagonal || '?', color: '#b8860b' });
      }
      if (spec.vertexLabels !== false) ['A', 'B', 'C', 'D'].forEach((v, i) => {
        const pos = vertexLabelPt(pts[i], cen);
        els.push({ t: 'label', x: pts[i][0], y: pts[i][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#0d1321' });
      });
      return { pts, els };
    },

    // kite: two pairs of adjacent equal sides — width w at the cross, heights up/down
    kite(spec) {
      const w = num(spec.width) || 3, up = num(spec.top) || 3.5, down = num(spec.bottom) || 4.5;
      const pts = [[0, up], [w, 0], [0, -down], [-w, 0]];
      const els = [{ t: 'polygon', pts, fill: true }];
      els.push({ t: 'line', from: pts[0], to: pts[2], dash: true, color: '#b8860b' });
      els.push({ t: 'line', from: pts[1], to: pts[3], dash: true, color: '#b8860b' });
      if (spec.labels?.top) els.push({ t: 'label', x: 0, y: up / 2, ldx: -16, ldy: 0, text: spec.labels.top });
      if (spec.labels?.bottom) els.push({ t: 'label', x: 0, y: -down / 2, ldx: -16, ldy: 0, text: spec.labels.bottom });
      if (spec.labels?.width) els.push({ t: 'label', x: w / 2, y: 0, ldx: 14, ldy: -10, text: spec.labels.width });
      if (spec.vertexLabels !== false) ['A', 'B', 'C', 'D'].forEach((v, i) => {
        const pos = vertexLabelPt(pts[i], [0, 0]);
        els.push({ t: 'label', x: pts[i][0], y: pts[i][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#0d1321' });
      });
      return { pts, els };
    },

    // L-shaped composite figure (area/perimeter problems): outer W×H with a notch w×h cut from the top-right
    lshape(spec) {
      const W = num(spec.width) || 8, H = num(spec.height) || 6;
      const w = num(spec.notchWidth) || 4, h = num(spec.notchHeight) || 3;
      const pts = [[0, 0], [W, 0], [W, H - h], [w, H - h], [w, H], [0, H]];
      const cen = centroidOf(pts);
      const els = [{ t: 'polygon', pts, fill: true }];
      const edges = [[pts[0], pts[1], spec.labels?.bottom], [pts[1], pts[2], spec.labels?.right], [pts[2], pts[3], spec.labels?.notchBottom], [pts[3], pts[4], spec.labels?.notchLeft], [pts[4], pts[5], spec.labels?.top], [pts[5], pts[0], spec.labels?.left]];
      for (const [p1, p2, text] of edges) {
        if (!text) continue;
        const pos = sideLabelPts(p1, p2, cen);
        els.push({ t: 'label', x: pos.anchor[0], y: pos.anchor[1], ldx: pos.ldx, ldy: pos.ldy, text, color: String(text).includes('?') ? '#b8860b' : null });
      }
      if (spec.vertexLabels !== false) ['A', 'B', 'C', 'D', 'E', 'F'].forEach((v, i) => {
        const pos = vertexLabelPt(pts[i], cen);
        els.push({ t: 'label', x: pts[i][0], y: pts[i][1], ldx: pos.ldx, ldy: pos.ldy, text: v, color: '#0d1321' });
      });
      return { pts, els };
    },

    // angle of elevation (or depression): observer O, dashed horizontal, line of
    // sight at θ, vertical object at the far end, right angle at the base
    elevation(spec) {
      const th = num(spec.angle) || 30, d = num(spec.distance) || 8, h = num(spec.height) != null ? num(spec.height) : d * Math.tan(th * DEG);
      const O = [0, 0], base = [d, 0], top = [d, h];
      const els = [
        { t: 'line', from: [-0.6, 0], to: [d + 0.6, 0], color: '#0d1321' }, // ground
        { t: 'line', from: O, to: base, dash: true }, // dashed horizontal reference
        { t: 'line', from: O, to: top, color: '#4f46e5' }, // line of sight
        { t: 'line', from: base, to: top, color: '#0d1321' }, // the object (tower/pole)
        { t: 'point', at: O, label: spec.observerLabel || 'O', dx: -14, dy: -8 },
        angleElement(O, base, top, spec.labels?.angle || (th + '°'), { color: '#d97706' }),
        angleElement(base, top, O, null, { square: true }),
      ];
      if (spec.labels?.distance) els.push({ t: 'label', x: d / 2, y: 0, ldx: 0, ldy: 16, text: spec.labels.distance });
      if (spec.labels?.height) els.push({ t: 'label', x: d, y: h / 2, ldx: 20, ldy: 0, text: spec.labels.height, color: String(spec.labels.height).includes('?') ? '#b8860b' : null });
      if (spec.labels?.sight) els.push({ t: 'label', x: O[0] + d * 0.5, y: O[1] + h * 0.62, ldx: -18, ldy: 0, text: spec.labels.sight, color: '#4f46e5' });
      return { pts: [[-0.8, -0.8], [d + 1, h + 0.8]], els };
    },

    // inclined plane: wedge with slope angle θ, block on the slope, weight/normal/friction arrows
    incline(spec) {
      const th = num(spec.angle) || 30, L = 5;
      const h = L * Math.tan(th * DEG);
      const wedge = [[0, 0], [L, 0], [0, h]];
      const els = [{ t: 'polygon', pts: wedge, fill: true }];
      els.push(angleElement([L, 0], [0, 0], [0, h], null));
      // block on the slope, rotated to match exactly
      const slopeDir = unit(sub([L, 0], [0, h])); // down-slope
      const n = [-slopeDir[1], slopeDir[0]]; // outward from the wedge (up away from the slope)
      const t = num(spec.blockPos) != null ? Math.min(Math.max(num(spec.blockPos), 0.15), 0.8) : 0.45;
      const bw = num(spec.blockSize) || 1.15, bh = bw * 0.62;
      const c = add(add([0, h], mul(sub([L, 0], [0, h]), t)), mul(n, bh / 2));
      const corners = [
        add(add(c, mul(slopeDir, bw / 2)), mul(n, bh / 2)),
        add(sub(c, mul(slopeDir, bw / 2)), mul(n, bh / 2)),
        sub(sub(c, mul(slopeDir, bw / 2)), mul(n, bh / 2)),
        add(add(c, mul(slopeDir, bw / 2)), mul(n, -bh / 2)),
      ];
      els.push({ t: 'polygon', pts: corners, fill: true });
      const arm = 1.35;
      els.push({ t: 'ray', from: c, to: sub(c, [0, arm]), arrow: 'end', color: '#6c7689' }); // weight: straight down
      els.push({ t: 'ray', from: c, to: add(c, mul(n, arm)), arrow: 'end', color: '#6366f1' }); // normal
      els.push({ t: 'ray', from: c, to: add(c, mul(slopeDir, -arm * 0.75)), arrow: 'end', color: '#b91c1c' }); // friction: UP-slope (opposes sliding)
      els.push({ t: 'label', x: sub(c, [0, arm])[0], y: sub(c, [0, arm])[1], ldx: 0, ldy: 17, text: spec.labels?.weight || 'W', color: '#6c7689' });
      els.push({ t: 'label', x: add(c, mul(n, arm))[0], y: add(c, mul(n, arm))[1], ldx: 17, ldy: -9, text: spec.labels?.normal || 'N', color: '#6366f1' });
      els.push({ t: 'label', x: add(c, mul(slopeDir, -arm * 0.75))[0], y: add(c, mul(slopeDir, -arm * 0.75))[1], ldx: -14, ldy: -11, text: spec.labels?.friction || 'f', color: '#b91c1c' });
      // angle text placed along the interior bisector of the slope corner, clear of the edges
      const bis = unit(add(unit(sub([0, 0], [L, 0])), unit(sub([0, h], [L, 0]))));
      els.push({ t: 'label', x: sub([L, 0], mul(bis, 1.1))[0], y: sub([L, 0], mul(bis, 1.1))[1], ldx: 6, ldy: -2, text: spec.labels?.angle || (num(spec.angle) + '°'), color: '#d97706' });
      els.push({ t: 'label', x: L * 0.35, y: 0, ldx: -18, ldy: 16, text: spec.labels?.base || '' });
      return { pts: [[-1.2, -arm - 0.9], [L + 0.8, h + 1.3]], els };
    },

    // function graph: axes + ticks + up to two curves (line / parabola / absolute value),
    // exact intersection points, optional shaded area between curve and x-axis
    graph(spec) {
      const evalFn = (f, x) => {
        if (f.type === 'parabola') {
          const a = numAny(f.a) != null ? numAny(f.a) : 1, b = numAny(f.b) || 0, c = numAny(f.c) || 0;
          return a * x * x + b * x + c;
        }
        if (f.type === 'abs') {
          const b = numAny(f.b) || 0, c = numAny(f.c) || 0;
          return Math.abs(x - b) + c;
        }
        return (numAny(f.slope) != null ? numAny(f.slope) : 1) * x + (numAny(f.intercept) || 0);
      };
      const fns = Array.isArray(spec.functions) && spec.functions.length ? spec.functions.slice(0, 2) : [{ slope: 1, intercept: 0 }];
      const xr = spec.xRange || [-4, 4];
      // sample first, then size y to the curves unless the caller fixed it
      const step = num(spec.step) || 0.25;
      const samples = fns.map(() => []);
      let yLo = Infinity, yHi = -Infinity;
      fns.forEach((f, i) => {
        for (let x = xr[0]; x <= xr[1] + 1e-9; x += step) {
          const y = evalFn(f, x);
          if (!Number.isFinite(y) || Math.abs(y) > 400) continue;
          samples[i].push([x, y]);
          yLo = Math.min(yLo, y); yHi = Math.max(yHi, y);
        }
      });
      const yr = spec.yRange || [Math.floor(Math.min(yLo, 0)) - 1, Math.ceil(Math.max(yHi, 0)) + 1];
      const els = [
        { t: 'ray', from: [xr[0] - 0.35, 0], to: [xr[1] + 0.35, 0], arrow: 'end' },
        { t: 'ray', from: [0, yr[0] - 0.35], to: [0, yr[1] + 0.35], arrow: 'end' },
        { t: 'label', x: xr[1] + 0.4, y: 0, ldx: 12, ldy: 12, text: 'x' },
        { t: 'label', x: 0, y: yr[1] + 0.4, ldx: 14, ldy: 0, text: 'y' },
      ];
      const tickStep = num(spec.step) || 1;
      for (let x = Math.ceil(xr[0] / tickStep) * tickStep; x <= xr[1]; x += tickStep) {
        if (Math.abs(x) > 1e-9) els.push({ t: 'line', from: [x, -0.1], to: [x, 0.1] });
      }
      for (let y = Math.ceil(yr[0] / tickStep) * tickStep; y <= yr[1]; y += tickStep) {
        if (Math.abs(y) > 1e-9) els.push({ t: 'line', from: [-0.1, y], to: [0.1, y] });
      }
      // shaded area between the first curve and the x-axis over [x1, x2]
      if (spec.shade) {
        const [x1, x2] = spec.shade;
        const band = [[x1, 0]];
        for (let x = x1; x <= x2 + 1e-9; x += step) band.push([x, evalFn(fns[0], x)]);
        band.push([x2, 0]);
        els.push({ t: 'polygon', pts: band, fill: true, color: spec.shadeColor || '#d97706' });
      }
      // curves as dense polylines (exact samples → exact slope/shape)
      fns.forEach((f, i) => {
        els.push({ t: 'polyline', pts: samples[i], color: f.color || (i ? '#6366f1' : '#4f46e5'), dash: f.dash || false });
        if (f.label) {
          const end = samples[i][samples[i].length - 1] || [xr[1], 0];
          els.push({ t: 'label', x: end[0], y: end[1], ldx: f.labelDx ?? 24, ldy: -8, text: f.label, color: f.color || (i ? '#6366f1' : '#4f46e5') });
        }
      });
      // exact intersections (line/line and line/parabola solved algebraically)
      if (spec.intersections && fns.length === 2) {
        const [f1, f2] = fns;
        const m1 = numAny(f1.slope) ?? 0, b1 = numAny(f1.intercept) || 0;
        const m2 = numAny(f2.slope) ?? 0, b2 = numAny(f2.intercept) || 0;
        if (f1.type !== 'parabola' && f2.type !== 'parabola' && Math.abs(m1 - m2) > 1e-9) {
          const x = (b2 - b1) / (m1 - m2);
          els.push({ t: 'point', at: [x, m1 * x + b1], label: `(${+x.toFixed(2)}, ${+(m1 * x + b1).toFixed(2)})`, dy: 16, dx: 0, color: '#b91c1c' });
        }
      }
      for (const pt of (Array.isArray(spec.points) ? spec.points : [])) {
        els.push({ t: 'point', at: [numAny(pt[0]) || 0, numAny(pt[1]) || 0], label: pt[2] || `(${pt[0]}, ${pt[1]})`, dy: pt[4] ?? 14, dx: pt[3] ?? 0 });
      }
      return { pts: [[xr[0] - 0.5, yr[0] - 0.5], [xr[1] + 0.5, yr[1] + 0.9]], els };
    },
    bearing(spec) {
      const L = 1;
      const O = [0, 0];
      const els = [
        { t: 'line', from: [0, -L], to: [0, L], dash: true },
        { t: 'line', from: [-L, 0], to: [L, 0], dash: true },
        { t: 'label', x: 0, y: L, ldx: 0, ldy: -10, text: 'N' },
        { t: 'label', x: L, y: 0, ldx: 12, ldy: 4, text: 'E' },
        { t: 'label', x: 0, y: -L, ldx: 0, ldy: 12, text: 'S' },
        { t: 'label', x: -L, y: 0, ldx: -12, ldy: 4, text: 'W' },
      ];
      for (const ray of (Array.isArray(spec.rays) ? spec.rays : [{ bearing: num(spec.bearing) || 45, label: spec.label || '' }])) {
        const b = num(ray.bearing) || 0;
        const tip = [Math.sin(b * DEG) * L * 1.25, Math.cos(b * DEG) * L * 1.25];
        els.push({ t: 'ray', from: O, to: tip, arrow: 'end', color: ray.color || '#4f46e5' });
        els.push({ t: 'label', x: tip[0], y: tip[1], ldx: 14, ldy: -4, text: ray.label || (b + '°'), color: ray.color || '#4f46e5' });
      }
      els.push({ t: 'point', at: O });
      return { pts: [[-L - 0.4, -L - 0.4], [L + 0.4, L + 0.4]], els };
    },

    // circle sector: filled arc slice with two radii and the central angle
    sector(spec) {
      const r = num(spec.radius) || 5;
      const th = num(spec.angle) || 60;
      const a1 = num(spec.rotation) != null ? num(spec.rotation) : -(th / 2) + 90; // centred on vertical by default
      const O = [0, 0];
      const steps = Math.max(8, Math.ceil(th / 6));
      const arc = [];
      for (let i = 0; i <= steps; i++) arc.push(polar(a1 + (th / steps) * i, r));
      const els = [
        { t: 'polygon', pts: [O, ...arc], fill: true },
        { t: 'point', at: O, label: 'O', dx: -12, dy: -8 },
        angleElement(O, arc[0], arc[steps], spec.labels?.angle || (th + '°')),
      ];
      if (spec.labels?.radius) {
        // radius labels sit just outside the arc ends of each radius line
        const l1 = polar(a1, r * 1.08), l2 = polar(a1 + th, r * 1.08);
        els.push({ t: 'label', x: l1[0], y: l1[1], ldx: -20, ldy: 4, text: spec.labels.radius });
        els.push({ t: 'label', x: l2[0], y: l2[1], ldx: 20, ldy: 4, text: spec.labels.radius });
      }
      if (spec.labels?.arc) {
        const mid = polar(a1 + th / 2, r);
        els.push({ t: 'label', x: mid[0], y: mid[1], ldx: 0, ldy: -14, text: spec.labels.arc, color: '#b8860b' });
      }
      return { pts: [[-r, -r], [r, r]], els };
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
