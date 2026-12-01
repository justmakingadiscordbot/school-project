// Semantic figure engine for the explainer PDF (PDFKit vector drawing).
//
// The AI never sends pixel coordinates: it declares a figure the way the
// browser geometry engine does — {"figure":"triangle", sides:{AB:8,AC:6}} — and
// this module draws it exactly (true right angles, sides to scale, labelled
// axes, real logic-gate symbols). Anything unsupported is skipped silently, so
// a creative answer from the model can never break a lesson PDF.

const INK = '#191510';
const ACCENT = '#1d50a2';
const MUTED = '#6b6350';
const WASH = '#f6f3ea';
const RULE_COLOR = '#b9b29c';

const rad = (deg) => (deg * Math.PI) / 180;

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// local coordinate system: origin bottom-left, y up, scaled to fit the box.
// `padPx` keeps room for labels OUTSIDE the drawing, so a side length or a
// vertex letter never sits on the figure itself.
function makeFrame(doc, box, naturalW, naturalH, padPx = 0) {
  const w = Math.max(0.5, naturalW);
  const h = Math.max(0.5, naturalH);
  const availW = Math.max(20, box.w - padPx * 2);
  const availH = Math.max(20, box.h - padPx * 2);
  const scale = Math.min(availW / w, availH / h, 60);
  const ox = box.x + (box.w - w * scale) / 2;
  const oy = box.y + (box.h - h * scale) / 2;
  return {
    s: scale,
    w,
    h,
    x: (px) => ox + px * scale,
    y: (py) => oy + (h - py) * scale,
  };
}

function line(doc, f, x1, y1, x2, y2, { color = INK, width = 1.2, dash = null } = {}) {
  doc.save().strokeColor(color).lineWidth(width).lineCap('round').lineJoin('round');
  if (dash) doc.dash(dash[0], { space: dash[1] });
  doc.moveTo(f.x(x1), f.y(y1)).lineTo(f.x(x2), f.y(y2)).stroke();
  if (dash) doc.undash();
  doc.restore();
}

// Fonts are set by the PDF book so the figures use the same embedded faces.
let FONT_SANS = 'Helvetica';
let FONT_SANS_BOLD = 'Helvetica-Bold';
function setFigureFonts({ sans, sansBold } = {}) {
  if (sans) FONT_SANS = sans;
  if (sansBold) FONT_SANS_BOLD = sansBold;
}

// ---- label placement --------------------------------------------------------
// Every label claims a box on the page; a new label tries a small ring of
// offsets and takes the first spot that touches nothing already placed. That is
// what stops a side length from landing on a vertex letter, or a force name
// from landing on another arrow.
let AVOID = null;

function beginFigure() { AVOID = []; }
function endFigure() { AVOID = null; }

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// ox / oy are SCREEN-point offsets from the anchor — they never scale with the
// figure, so moving a label 12pt away works the same on every drawing.
function label(doc, f, px, py, text, { color = INK, size = 8.5, align = 'center', ox = 0, oy = 0, bold = false } = {}) {
  const t = String(text ?? '').trim();
  if (!t) return;
  const fontName = bold ? FONT_SANS_BOLD : FONT_SANS;
  doc.font(fontName).fontSize(size);
  const w = doc.widthOfString(t) + 6;
  const h = size * 1.5;
  const cx = f.x(px) + ox;
  const cy = f.y(py) - size * 0.35 + oy;
  const make = (dx, dyy) => {
    const left = align === 'left' ? cx + dx : align === 'right' ? cx + dx - w : cx + dx - w / 2;
    return { x: left, y: cy + dyy - size * 0.45, w, h };
  };
  const step = size * 1.25;
  const ring = [
    [0, 0], [0, -step], [0, step], [-step, 0], [step, 0],
    [-step, -step], [step, -step], [-step, step], [step, step],
    [0, -step * 2], [0, step * 2], [-step * 2, 0], [step * 2, 0],
  ];
  let best = make(0, 0);
  let bestScore = Infinity;
  for (const [dx, dyy] of ring) {
    const box = make(dx, dyy);
    let score = 0;
    if (AVOID) for (const other of AVOID) score += overlapArea(box, other);
    if (score === 0) { best = box; bestScore = 0; break; }
    if (score < bestScore) { bestScore = score; best = box; }
  }
  if (AVOID) AVOID.push(best);
  // a solid white plate cuts the line behind the label instead of crossing it
  doc.save().fillColor('#ffffff').rect(best.x - 1, best.y - 0.5, best.w + 2, best.h + 1).fill().restore();
  doc.font(fontName).fontSize(size).fillColor(color)
    .text(t, best.x, best.y + size * 0.1, { width: best.w, align: 'center', lineBreak: false });
}

function rightAngle(doc, f, corner, dir1, dir2, size = 12) {
  const p1 = { x: corner.x + dir1.x * size, y: corner.y + dir1.y * size };
  const p2 = { x: corner.x + dir2.x * size, y: corner.y + dir2.y * size };
  const pc = { x: corner.x + dir1.x * size + dir2.x * size, y: corner.y + dir1.y * size + dir2.y * size };
  doc.save().strokeColor(INK).lineWidth(0.9);
  doc.moveTo(f.x(p1.x), f.y(p1.y)).lineTo(f.x(pc.x), f.y(pc.y)).lineTo(f.x(p2.x), f.y(p2.y)).stroke();
  doc.restore();
}

// ---------- logic gates ----------
const GATE_W = 58;
const GATE_H = 42;

function gateShape(doc, f, x, y, type) {
  const w = GATE_W;
  const h = GATE_H;
  const t = String(type || 'AND').toUpperCase();
  doc.save().strokeColor(INK).lineWidth(1.6).lineJoin('round').fillColor('#ffffff');
  const andPath = () => {
    doc.moveTo(f.x(x), f.y(y + h / 2))
      .lineTo(f.x(x + w * 0.42), f.y(y + h / 2))
      .bezierCurveTo(f.x(x + w * 1.02), f.y(y + h / 2), f.x(x + w * 1.02), f.y(y - h / 2), f.x(x + w * 0.42), f.y(y - h / 2))
      .lineTo(f.x(x), f.y(y - h / 2))
      .closePath();
  };
  const orPath = () => {
    doc.moveTo(f.x(x), f.y(y + h / 2))
      .bezierCurveTo(f.x(x + w * 0.45), f.y(y + h / 2), f.x(x + w * 0.78), f.y(y + h * 0.28), f.x(x + w), f.y(y))
      .bezierCurveTo(f.x(x + w * 0.78), f.y(y - h * 0.28), f.x(x + w * 0.45), f.y(y - h / 2), f.x(x), f.y(y - h / 2))
      .bezierCurveTo(f.x(x + w * 0.22), f.y(y - h * 0.2), f.x(x + w * 0.22), f.y(y + h * 0.2), f.x(x), f.y(y + h / 2))
      .closePath();
  };
  if (t === 'AND' || t === 'NAND') {
    andPath();
    doc.fillAndStroke();
    gateBubble(doc, f, x + w * 1.02 + 4, y, t === 'NAND');
  } else if (t === 'OR' || t === 'NOR') {
    orPath();
    doc.fillAndStroke();
    gateBubble(doc, f, x + w + 4, y, t === 'NOR');
  } else if (t === 'XOR' || t === 'XNOR') {
    orPath();
    doc.fillAndStroke();
    // extra arc behind the body marks the exclusive gate
    doc.save().strokeColor(INK).lineWidth(1.6);
    doc.moveTo(f.x(x - 7), f.y(y + h / 2))
      .bezierCurveTo(f.x(x + 15), f.y(y + h * 0.3), f.x(x + 15), f.y(y - h * 0.3), f.x(x - 7), f.y(y - h / 2))
      .stroke().restore();
    gateBubble(doc, f, x + w + 4, y, t === 'XNOR');
  } else if (t === 'NOT') {
    doc.moveTo(f.x(x), f.y(y + h / 2)).lineTo(f.x(x + w * 0.8), f.y(y)).lineTo(f.x(x), f.y(y - h / 2)).closePath();
    doc.fillAndStroke();
    gateBubble(doc, f, x + w * 0.8 + 4, y, true);
  } else {
    // unknown gate → plain box, still readable
    doc.rect(f.x(x), f.y(y + h / 2), w * f.s, h * f.s).fillAndStroke();
    label(doc, f, x + w / 2, y, t, { size: 8, bold: true });
  }
  doc.restore();
}

function gateBubble(doc, f, cx, cy, show) {
  if (!show) return;
  doc.save().fillColor('#ffffff').strokeColor(INK).lineWidth(1.4);
  doc.circle(f.x(cx), f.y(cy), 4.5 * f.s).fillAndStroke();
  doc.restore();
}

function drawLogic(doc, fig, box) {
  const gate = String(fig.gate || 'AND').toUpperCase();
  const inputs = Array.isArray(fig.inputs) ? fig.inputs.slice(0, 2) : ['A', 'B'];
  const output = fig.output || 'Y';
  const isNot = gate === 'NOT';
  // a wide, shallow stage so the symbol fills the slot instead of floating in it
  const naturalW = 150;
  const naturalH = 70;
  const f = makeFrame(doc, box, naturalW, naturalH, 8);
  const gx = 44;
  const gy = naturalH / 2;
  const lead = 20;

  const inY = isNot ? [gy] : [gy + GATE_H * 0.24, gy - GATE_H * 0.24];
  inY.forEach((py, i) => {
    line(doc, f, gx - lead, py, gx, py);
    label(doc, f, gx - lead, py, inputs[i] || (i ? 'B' : 'A'), { size: 9, align: 'right', bold: true, ox: -6 });
  });
  gateShape(doc, f, gx, gy, gate);
  const outX = gate === 'NOT' ? gx + GATE_W * 0.8 + 9 : gx + GATE_W * 1.02 + 9;
  line(doc, f, outX, gy, outX + lead, gy);
  label(doc, f, outX + lead, gy, output, { size: 9, align: 'left', bold: true, ox: 7 });
  return naturalH * f.s;
}

function drawCircuit(doc, fig, box) {
  const gates = Array.isArray(fig.gates) ? fig.gates.filter((g) => g && g.gate).slice(0, 5) : [];
  if (!gates.length) return drawLogic(doc, fig, box);
  const naturalH = 92;
  const gy = naturalH / 2;
  const colGap = 158;
  const gx0 = 48;
  const naturalW = gx0 + (gates.length - 1) * colGap + GATE_W + 64;
  const f = makeFrame(doc, box, naturalW, naturalH, 6);
  const placed = new Map();
  gates.forEach((g, i) => {
    const types = String(g.gate).toUpperCase();
    const isNot = types === 'NOT';
    const hasBubble = /^(NAND|NOR|XNOR)$/.test(types);
    const gx = gx0 + i * colGap;
    const channel = gx - 54;
    const ins = Array.isArray(g.inputs) ? g.inputs.slice(0, 2) : ['A', 'B'];
    const inY = isNot ? [gy] : [gy + 12, gy - 12];
    inY.forEach((py, k) => {
      const name = String(ins[k] ?? (k ? 'B' : 'A'));
      const src = placed.get(name);
      if (src) {
        // neat orthogonal routing: forward along the old wire, then a riser in
        // the gap between the columns, then straight into the gate
        line(doc, f, src.x, src.y, channel, src.y);
        line(doc, f, channel, src.y, channel, py);
        line(doc, f, channel, py, gx, py);
      } else {
        line(doc, f, gx - 24, py, gx, py);
        label(doc, f, gx - 24, py, name, { size: 8.5, align: 'right', bold: true, ox: -6 });
      }
    });
    gateShape(doc, f, gx, gy, types);
    const outX = isNot
      ? gx + GATE_W * 0.8 + 9
      : hasBubble ? gx + GATE_W * 1.02 + 9 : gx + GATE_W * 1.02 + 1;
    placed.set(String(g.out || `Y${i + 1}`), { x: outX, y: gy });
    if (i === gates.length - 1) {
      line(doc, f, outX, gy, outX + 24, gy);
      label(doc, f, outX + 24, gy, String(g.out || 'Y'), { size: 9, align: 'left', bold: true, ox: 7 });
    }
  });
  return naturalH * f.s;
}

function drawTruthTable(doc, fig, box) {
  const headers = Array.isArray(fig.headers) ? fig.headers.map(String) : [];
  const rows = Array.isArray(fig.rows) ? fig.rows : [];
  if (!headers.length || !rows.length) return 0;
  const cellW = 34;
  const cellH = 15;
  const w = headers.length * cellW;
  const h = (rows.length + 1) * cellH;
  const x = box.x + (box.w - w) / 2;
  const y = box.y;
  doc.save().strokeColor(RULE_COLOR).lineWidth(0.7);
  doc.rect(x, y, w, h).stroke();
  for (let r = 0; r <= rows.length; r++) {
    doc.moveTo(x, y + (r + 1) * cellH).lineTo(x + w, y + (r + 1) * cellH).stroke();
  }
  for (let c = 1; c < headers.length; c++) {
    doc.moveTo(x + c * cellW, y).lineTo(x + c * cellW, y + h).stroke();
  }
  doc.restore();
  headers.forEach((hd, c) => {
    doc.font(FONT_SANS_BOLD).fontSize(7.5).fillColor(INK)
      .text(hd, x + c * cellW, y + 4, { width: cellW, align: 'center', lineBreak: false });
  });
  rows.slice(0, 16).forEach((row, r) => {
    (row || []).slice(0, headers.length).forEach((val, c) => {
      doc.font(FONT_SANS).fontSize(7.5).fillColor(INK)
        .text(String(val), x + c * cellW, y + (r + 1) * cellH + 4, { width: cellW, align: 'center', lineBreak: false });
    });
  });
  return h;
}

// ---------- geometry ----------
function trianglePoints(fig) {
  const sides = fig.sides || {};
  const AB = num(sides.AB, 0);
  const AC = num(sides.AC, 0);
  const BC = num(sides.BC, 0);
  const angleA = num(fig.angleA, 0);
  const rightAt = String(fig.rightAngle || fig.right || '').toUpperCase();
  // A declared right angle is a fact: build the triangle from its two legs so
  // the square marker really sits on 90° (never on a guessed 60° corner).
  if (rightAt === 'A' && AB > 0 && AC > 0) {
    return { A: { x: 0, y: 0 }, B: { x: AB, y: 0 }, C: { x: 0, y: AC }, a: AB, b: AC, c: Math.hypot(AB, AC), right: 'A' };
  }
  if (rightAt === 'B' && AB > 0 && BC > 0) {
    return { A: { x: 0, y: 0 }, B: { x: AB, y: 0 }, C: { x: AB, y: BC }, a: AB, b: BC, c: Math.hypot(AB, BC), right: 'B' };
  }
  if (rightAt === 'C' && AC > 0 && BC > 0) {
    return { A: { x: AC, y: 0 }, B: { x: 0, y: BC }, C: { x: 0, y: 0 }, a: BC, b: AC, c: Math.hypot(AC, BC), right: 'C' };
  }
  let a = 6;
  let b = 5;
  if (AB > 0 && AC > 0) {
    a = AB;
    b = AC;
    if (angleA > 0) {
      const c = Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(rad(angleA)));
      return { A: { x: 0, y: 0 }, B: { x: a, y: 0 }, C: { x: b * Math.cos(rad(angleA)), y: b * Math.sin(rad(angleA)) }, a, b, c, angleA };
    }
    // use the third side when we have it, otherwise a comfortable 60°
    const c = BC > 0 ? BC : Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(rad(60)));
    const cosA = Math.max(-1, Math.min(1, (a * a + b * b - c * c) / (2 * a * b)));
    const ang = Math.acos(cosA);
    return { A: { x: 0, y: 0 }, B: { x: a, y: 0 }, C: { x: b * Math.cos(ang), y: b * Math.sin(ang) }, a, b, c, angleA: (ang * 180) / Math.PI };
  }
  if (AB > 0 && BC > 0) return { A: { x: 0, y: 0 }, B: { x: AB, y: 0 }, C: { x: AB, y: BC }, a: AB, b: BC, c: Math.hypot(AB, BC), right: 'B' };
  return { A: { x: 0, y: 0 }, B: { x: 8, y: 0 }, C: { x: 4, y: 6.9 }, a: 8, b: 6.9, c: 8, angleA: 60 };
}

function drawTriangle(doc, fig, box) {
  const t = trianglePoints(fig);
  const pts = [t.A, t.B, t.C];
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const spanX = Math.max(0.5, maxX - minX);
  const spanY = Math.max(0.5, maxY - minY);
  // size the drawing to the slot (in points) and keep 30pt of air for labels
  const f = makeFrame(doc, box, spanX, spanY, 30);
  const P = (p) => ({ x: p.x - minX, y: p.y - minY });
  const A = P(t.A);
  const B = P(t.B);
  const C = P(t.C);
  doc.save().strokeColor(INK).lineWidth(1.5).lineJoin('round');
  doc.moveTo(f.x(A.x), f.y(A.y)).lineTo(f.x(B.x), f.y(B.y)).lineTo(f.x(C.x), f.y(C.y)).closePath().stroke();
  doc.restore();

  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const centre = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 };
  const labels = fig.labels || {};
  // side labels sit OUTSIDE the triangle (away from its centre), never on it
  const L = (p, q, text, extra = {}) => {
    const m = mid(p, q);
    const out = norm(centre, m);
    label(doc, f, m.x, m.y, text, { ...extra, ox: out.x * 13, oy: -out.y * 13 });
  };
  L(A, B, labels.AB || (t.a ? `${round(t.a)} cm` : ''));
  L(B, C, labels.BC || (t.c ? `${round(t.c)} cm` : ''));
  L(C, A, labels.AC || (t.b ? `${round(t.b)} cm` : ''));

  const rightAt = String(fig.rightAngle || t.right || '').toUpperCase();
  const corner = rightAt === 'B' ? B : rightAt === 'C' ? C : rightAt === 'A' ? A : null;
  if (corner) {
    const others = [A, B, C].filter((p) => p !== corner);
    const u = norm(corner, others[0]);
    const v = norm(corner, others[1]);
    rightAngle(doc, f, corner, u, v, 13 / f.s);
  }
  ['A', 'B', 'C'].forEach((name, i) => {
    const p = [A, B, C][i];
    const d = norm(centre, p);
    label(doc, f, p.x, p.y, name, { size: 9, bold: true, color: ACCENT, ox: d.x * 12, oy: -d.y * 12 });
    const ang = (fig.angleLabels || {})[name];
    if (ang) label(doc, f, p.x, p.y, ang, { size: 8, color: MUTED, ox: d.x * 32, oy: -d.y * 32 });
  });
  return Math.max(30, spanY * f.s);
}

const round = (v) => Math.round(v * 10) / 10;
function norm(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function drawRect(doc, fig, box, square = false) {
  const w = num(fig.width, num(fig.side, 8));
  const h = square ? w : num(fig.height, 5);
  const f = makeFrame(doc, box, w, h, 26);
  doc.save().strokeColor(INK).lineWidth(1.5);
  doc.rect(f.x(0), f.y(h), w * f.s, h * f.s).stroke();
  doc.restore();
  const labels = fig.labels || {};
  label(doc, f, w / 2, 0, labels.width || `${round(w)} cm`, { size: 8.5, oy: 14 });
  label(doc, f, 0, h / 2, labels.height || `${round(h)} cm`, { size: 8.5, align: 'right', ox: -12 });
  if (!square && labels.top) label(doc, f, w / 2, h, labels.top, { size: 8, color: MUTED, oy: -12 });
  return Math.max(30, h * f.s);
}

function drawCircle(doc, fig, box) {
  const r = num(fig.radius, 5);
  const f = makeFrame(doc, box, r * 2, r * 2, 30);
  const cx = r;
  const cy = r;
  doc.save().strokeColor(INK).lineWidth(1.5).circle(f.x(cx), f.y(cy), r * f.s).stroke();
  doc.restore();
  const labels = fig.labels || {};
  if (fig.diameter) {
    line(doc, f, cx - r, cy, cx + r, cy, { dash: [3, 3] });
    label(doc, f, cx, cy, labels.diameter || `d = ${round(r * 2)} cm`, { size: 8, oy: -9 });
  } else {
    line(doc, f, cx, cy, cx + r, cy);
    label(doc, f, cx + r / 2, cy, labels.radius || `r = ${round(r)} cm`, { size: 8, oy: -9 });
    doc.save().fillColor(INK).circle(f.x(cx), f.y(cy), 2.2 * f.s).fill().restore();
  }
  if (fig.chord) {
    const ang = num(fig.chordAngle, 35);
    const p1 = { x: cx - r * Math.cos(rad(ang)), y: cy + r * Math.sin(rad(ang)) };
    const p2 = { x: cx - r * Math.cos(rad(ang)), y: cy - r * Math.sin(rad(ang)) };
    line(doc, f, p1.x, p1.y, p2.x, p2.y, { color: ACCENT });
    label(doc, f, p1.x, cy, labels.chord || `${round(2 * r * Math.sin(rad(ang)))} cm`, { size: 8, color: ACCENT, align: 'right', ox: -10 });
  }
  return Math.max(30, r * 2 * f.s);
}

function drawAngle(doc, fig, box) {
  const deg = num(fig.angle, 60);
  const len = 100;
  const f = makeFrame(doc, box, len, len * 0.72, 26);
  const cx = 0;
  const cy = 0;
  const p2 = { x: cx + len * Math.cos(rad(deg)), y: cy + len * Math.sin(rad(deg)) };
  line(doc, f, cx, cy, cx + len, cy);
  line(doc, f, cx, cy, p2.x, p2.y);
  doc.save().strokeColor(ACCENT).lineWidth(1.2);
  doc.moveTo(f.x(cx + 26), f.y(cy)).arc(f.x(cx), f.y(cy), 26 * f.s, 0, -deg, true).stroke();
  doc.restore();
  label(doc, f, cx + 36 * Math.cos(rad(deg / 2)), cy + 36 * Math.sin(rad(deg / 2)), fig.label || `${deg}°`, { size: 9, color: ACCENT, bold: true });
  return Math.max(30, len * 0.72 * f.s);
}

function drawPolygon(doc, fig, box) {
  const n = Math.max(3, Math.min(12, num(fig.sides, 5)));
  const side = num(fig.side, 4);
  const R = side / (2 * Math.sin(Math.PI / n));
  const f = makeFrame(doc, box, R * 2, R * 2, 26);
  const cx = R;
  const cy = R;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) };
  });
  doc.save().strokeColor(INK).lineWidth(1.5);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n];
    if (i === 0) doc.moveTo(f.x(p.x), f.y(p.y));
    doc.lineTo(f.x(q.x), f.y(q.y));
  });
  doc.closePath().stroke().restore();
  // the side length belongs on a SIDE (midpoint of the first one), pushed outwards
  const s1 = pts[0];
  const s2 = pts[1];
  const sm = { x: (s1.x + s2.x) / 2, y: (s1.y + s2.y) / 2 };
  const out = norm({ x: cx, y: cy }, sm);
  label(doc, f, sm.x, sm.y, (fig.labels || {}).side || `${round(side)} cm`, { size: 8.5, ox: out.x * 15, oy: -out.y * 15 });
  return Math.max(30, R * 2 * f.s);
}

function drawTrapezium(doc, fig, box) {
  const bottom = num(fig.bottom, 8);
  const top = num(fig.top, 4);
  const height = num(fig.height, 3);
  const f = makeFrame(doc, box, bottom, height, 30);
  const x0 = 0;
  const y0 = 0;
  const shift = (bottom - top) / 2;
  const pts = [
    { x: x0, y: y0 },
    { x: x0 + bottom, y: y0 },
    { x: x0 + shift + top, y: y0 + height },
    { x: x0 + shift, y: y0 + height },
  ];
  doc.save().strokeColor(INK).lineWidth(1.5);
  pts.forEach((p, i) => (i === 0 ? doc.moveTo(f.x(p.x), f.y(p.y)) : doc.lineTo(f.x(p.x), f.y(p.y))));
  doc.closePath().stroke().restore();
  const labels = fig.labels || {};
  label(doc, f, x0 + bottom / 2, y0, labels.bottom || `${round(bottom)} cm`, { size: 8.5, oy: 14 });
  label(doc, f, x0 + shift + top / 2, y0 + height, labels.top || `${round(top)} cm`, { size: 8.5, oy: -13 });
  if (fig.heightLine) {
    line(doc, f, x0 + shift, y0, x0 + shift, y0 + height, { dash: [3, 3] });
    label(doc, f, x0 + shift, y0 + height / 2, labels.height || `h = ${round(height)} cm`, { size: 8, align: 'right', ox: -10 });
  }
  return Math.max(30, height * f.s);
}

function drawParallelogram(doc, fig, box) {
  const base = num(fig.base, 6);
  const side = num(fig.side, num(fig.base, 6));
  const angle = num(fig.angle, 60);
  const dx = side * Math.cos(rad(angle));
  const dy = Math.abs(side * Math.sin(rad(angle)));
  const xMin = Math.min(0, dx);
  const xMax = Math.max(base, base + dx);
  const f = makeFrame(doc, box, xMax - xMin, Math.max(0.5, dy), 30);
  const x0 = -xMin;
  const y0 = 0;
  const pts = [
    { x: x0, y: y0 },
    { x: x0 + base, y: y0 },
    { x: x0 + base + dx, y: y0 + dy },
    { x: x0 + dx, y: y0 + dy },
  ];
  doc.save().strokeColor(INK).lineWidth(1.5);
  pts.forEach((p, i) => (i === 0 ? doc.moveTo(f.x(p.x), f.y(p.y)) : doc.lineTo(f.x(p.x), f.y(p.y))));
  doc.closePath().stroke().restore();
  if (fig.diagonal) {
    line(doc, f, pts[0].x, pts[0].y, pts[2].x, pts[2].y, { color: ACCENT, dash: [3, 3] });
    label(doc, f, (pts[0].x + pts[2].x) / 2, (pts[0].y + pts[2].y) / 2, (fig.labels || {}).diagonal || '?', { size: 8, color: ACCENT, ox: 16 });
  }
  const labels = fig.labels || {};
  label(doc, f, x0 + base / 2, y0, labels.base || `${round(base)} cm`, { size: 8.5, oy: 14 });
  label(doc, f, (pts[3].x + pts[0].x) / 2, (pts[3].y + pts[0].y) / 2, labels.side || `${round(side)} cm`, { size: 8.5, align: 'right', ox: -12 });
  return Math.max(30, dy * f.s);
}

function drawKite(doc, fig, box) {
  const width = num(fig.width, 3);
  const top = num(fig.top, 3.5);
  const bottom = num(fig.bottom, 4.5);
  const f = makeFrame(doc, box, width, top + bottom, 30);
  const cx = width / 2;
  const yMid = bottom;
  const pts = [
    { x: cx, y: yMid + top },
    { x: cx + width / 2, y: yMid },
    { x: cx, y: yMid - bottom },
    { x: cx - width / 2, y: yMid },
  ];
  doc.save().strokeColor(INK).lineWidth(1.5);
  pts.forEach((p, i) => (i === 0 ? doc.moveTo(f.x(p.x), f.y(p.y)) : doc.lineTo(f.x(p.x), f.y(p.y))));
  doc.closePath().stroke();
  doc.moveTo(f.x(cx), f.y(yMid + top)).lineTo(f.x(cx), f.y(yMid - bottom)).stroke();
  doc.moveTo(f.x(cx - width / 2), f.y(yMid)).lineTo(f.x(cx + width / 2), f.y(yMid)).stroke();
  doc.restore();
  const labels = fig.labels || {};
  label(doc, f, cx, yMid + top, labels.top || `${round(top)} cm`, { size: 8, oy: -12 });
  label(doc, f, cx, yMid - bottom, labels.bottom || `${round(bottom)} cm`, { size: 8, oy: 14 });
  label(doc, f, cx + width / 2, yMid, labels.width || `${round(width)} cm`, { size: 8, align: 'left', ox: 12 });
  return Math.max(30, (top + bottom) * f.s);
}

function drawLShape(doc, fig, box) {
  const w = num(fig.width, 8);
  const h = num(fig.height, 6);
  const nw = num(fig.notchWidth, w / 2);
  const nh = num(fig.notchHeight, h / 2);
  const f = makeFrame(doc, box, w, h, 28);
  const x0 = 0;
  const y0 = 0;
  const pts = [
    { x: x0, y: y0 },
    { x: x0 + w, y: y0 },
    { x: x0 + w, y: y0 + nh },
    { x: x0 + nw, y: y0 + nh },
    { x: x0 + nw, y: y0 + h },
    { x: x0, y: y0 + h },
  ];
  doc.save().strokeColor(INK).lineWidth(1.5);
  pts.forEach((p, i) => (i === 0 ? doc.moveTo(f.x(p.x), f.y(p.y)) : doc.lineTo(f.x(p.x), f.y(p.y))));
  doc.closePath().stroke().restore();
  const labels = fig.labels || {};
  label(doc, f, x0 + w / 2, y0, labels.bottom || `${round(w)} cm`, { size: 8, oy: 14 });
  label(doc, f, x0, y0 + h / 2, labels.left || `${round(h)} cm`, { size: 8, align: 'right', ox: -12 });
  return Math.max(30, h * f.s);
}

function drawAxesFigure(doc, fig, box) {
  const xr = Array.isArray(fig.xRange) ? fig.xRange.map((v) => num(v)) : [-4, 4];
  const yr = Array.isArray(fig.yRange) ? fig.yRange.map((v) => num(v)) : [-4, 4];
  const xMin = Math.min(xr[0], xr[1]);
  const xMax = Math.max(xr[0], xr[1]);
  const yMin = Math.min(yr[0], yr[1]);
  const yMax = Math.max(yr[0], yr[1]);
  const spanX = Math.max(1, xMax - xMin);
  const spanY = Math.max(1, yMax - yMin);
  const aspect = Math.max(0.6, Math.min(1.7, spanX / spanY));
  const naturalW = 170;
  const naturalH = naturalW / aspect;
  const f = makeFrame(doc, box, naturalW + 30, naturalH + 30);
  const pad = 15;
  const X = (v) => pad + ((v - xMin) / spanX) * naturalW;
  const Y = (v) => pad + ((v - yMin) / spanY) * naturalH;
  // grid
  doc.save().strokeColor('#e6e1d4').lineWidth(0.5);
  for (let v = Math.ceil(xMin); v <= xMax; v++) doc.moveTo(f.x(X(v)), f.y(pad)).lineTo(f.x(X(v)), f.y(pad + naturalH)).stroke();
  for (let v = Math.ceil(yMin); v <= yMax; v++) doc.moveTo(f.x(pad), f.y(Y(v))).lineTo(f.x(pad + naturalW), f.y(Y(v))).stroke();
  doc.restore();
  // axes
  const ax = xMin <= 0 && xMax >= 0 ? X(0) : pad;
  const ay = yMin <= 0 && yMax >= 0 ? Y(0) : pad;
  doc.save().strokeColor(INK).lineWidth(1.1);
  doc.moveTo(f.x(pad), f.y(ay)).lineTo(f.x(pad + naturalW), f.y(ay)).stroke();
  doc.moveTo(f.x(ax), f.y(pad)).lineTo(f.x(ax), f.y(pad + naturalH)).stroke();
  doc.restore();
  label(doc, f, pad + naturalW, ay, 'x', { size: 8, bold: true, ox: 12 });
  label(doc, f, ax, pad + naturalH, 'y', { size: 8, bold: true, oy: -12 });
  // curves (clipped to the plot area so a steep function can never run over
  // the text above or the caption below)
  const funcs = Array.isArray(fig.functions) ? fig.functions : [];
  funcs.forEach((fn) => {
    const color = fn.color || ACCENT;
    doc.save();
    doc.rect(f.x(pad), f.y(pad + naturalH), naturalW * f.s, naturalH * f.s).clip();
    doc.strokeColor(color).lineWidth(1.6);
    let started = false;
    for (let i = 0; i <= 160; i++) {
      const x = xMin + (spanX * i) / 160;
      const y = evalFn(fn, x);
      if (!Number.isFinite(y)) { started = false; continue; }
      const px = f.x(X(x));
      const py = f.y(Y(y));
      if (!started) { doc.moveTo(px, py); started = true; } else doc.lineTo(px, py);
    }
    doc.stroke();
    doc.restore();
  });
  // a small legend in the quiet top-left corner of the plot
  funcs.forEach((fn, i) => {
    if (!fn.label) return;
    label(doc, f, pad + 3, pad + naturalH - 9 - i * 11, fn.label, { size: 7.5, color: fn.color || ACCENT, bold: true, align: 'left' });
  });
  (Array.isArray(fig.points) ? fig.points : []).forEach((p) => {
    const [px, py, text] = p;
    doc.save().fillColor('#191510').circle(f.x(X(num(px))), f.y(Y(num(py))), 2.6 * f.s).fill().restore();
    if (text) label(doc, f, X(num(px)), Y(num(py)), text, { size: 7.5, oy: -12 });
  });
  return (naturalH + 30) * f.s;
}

function evalFn(fn, x) {
  if (!fn) return NaN;
  if (fn.type === 'parabola') return num(fn.a, 1) * x * x + num(fn.b) * x + num(fn.c);
  if (fn.type === 'abs') return Math.abs(x - num(fn.b, 0)) + num(fn.c, 0);
  if (fn.type === 'sin') return Math.sin(x);
  if (fn.type === 'cos') return Math.cos(x);
  return num(fn.slope, 1) * x + num(fn.intercept, 0);
}

function drawForces(doc, fig, box) {
  const block = Array.isArray(fig.block) ? fig.block.map((v) => num(v)) : [2.4, 1.4];
  const forces = Array.isArray(fig.forces) ? fig.forces : [];
  const maxLen = 4.2;
  const bw = Math.max(16, block[0] * 14);
  const bh = Math.max(12, block[1] * 14);
  const lens = forces.map((force) => 16 + Math.min(maxLen, Math.max(0.8, num(force.size, 3))) * 12);
  // measure the arrows first: the frame must be big enough that no arrow and no
  // label is ever clipped or lands on the caption below the figure
  let halfW = bw / 2 + 12;
  let halfH = bh / 2 + 12;
  forces.forEach((force, i) => {
    const ang = rad(num(force.angle, 0));
    halfW = Math.max(halfW, Math.abs(Math.cos(ang)) * lens[i] + 52);
    halfH = Math.max(halfH, Math.abs(Math.sin(ang)) * lens[i] + 22);
  });
  const naturalW = Math.max(70, halfW * 2);
  const naturalH = Math.max(56, halfH * 2);
  const f = makeFrame(doc, box, naturalW, naturalH, 4);
  const cx = naturalW / 2;
  const cy = naturalH / 2;
  const bx = cx - bw / 2;
  const by = cy - bh / 2;
  doc.save().strokeColor(INK).lineWidth(1.4).fillColor(WASH);
  doc.rect(f.x(bx), f.y(by + bh), bw * f.s, bh * f.s).fillAndStroke();
  doc.restore();
  label(doc, f, bx + 2, by + 2, fig.blockLabel || 'm', { size: 7.5, bold: true, align: 'left', ox: 1 });
  forces.forEach((force, i) => {
    const ang = rad(num(force.angle, 0));
    const len = lens[i];
    const x2 = cx + Math.cos(ang) * len;
    const y2 = cy + Math.sin(ang) * len;
    arrow(doc, f, cx, cy, x2, y2, force.color || INK);
    if (force.label) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      label(doc, f, x2, y2, force.label, {
        size: 7.5,
        color: force.color || INK,
        align: c > 0.35 ? 'left' : c < -0.35 ? 'right' : 'center',
        ox: c * 10,
        oy: -s * 13,
      });
    }
  });
  return naturalH * f.s;
}

function arrow(doc, f, x1, y1, x2, y2, color = INK) {
  const head = 6;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  doc.save().strokeColor(color).fillColor(color).lineWidth(1.5);
  doc.moveTo(f.x(x1), f.y(y1)).lineTo(f.x(x2), f.y(y2)).stroke();
  const p1 = { x: x2 - head * Math.cos(ang - 0.4), y: y2 - head * Math.sin(ang - 0.4) };
  const p2 = { x: x2 - head * Math.cos(ang + 0.4), y: y2 - head * Math.sin(ang + 0.4) };
  doc.moveTo(f.x(x2), f.y(y2)).lineTo(f.x(p1.x), f.y(p1.y)).lineTo(f.x(p2.x), f.y(p2.y)).closePath().fill();
  doc.restore();
  return ang;
}

function drawIncline(doc, fig, box) {
  const deg = num(fig.angle, 30);
  const naturalW = 190;
  const naturalH = 110;
  const f = makeFrame(doc, box, naturalW, naturalH);
  const x0 = 22;
  const y0 = 26;
  const base = 140;
  const risePoint = { x: x0 + base * Math.cos(rad(deg)), y: y0 + base * Math.sin(rad(deg)) };
  line(doc, f, x0, y0, x0 + base, y0, { width: 1.6 });
  line(doc, f, x0 + base, y0, x0, y0, { width: 0 });
  line(doc, f, x0, y0, risePoint.x, risePoint.y, { width: 1.6 });
  line(doc, f, x0 + base, y0, risePoint.x, risePoint.y, { width: 1.2 });
  // block on the slope
  const mid = { x: (x0 + risePoint.x) / 2, y: (y0 + risePoint.y) / 2 };
  const bw = 26;
  const bh = 14;
  const spin = rad(deg);
  doc.save().strokeColor(INK).lineWidth(1.3).fillColor(WASH);
  doc.moveTo(f.x(mid.x), f.y(mid.y));
  doc.lineTo(f.x(mid.x + bw * Math.cos(spin)), f.y(mid.y + bw * Math.sin(spin)));
  doc.lineTo(f.x(mid.x + bw * Math.cos(spin) - bh * Math.sin(spin)), f.y(mid.y + bw * Math.sin(spin) + bh * Math.cos(spin)));
  doc.lineTo(f.x(mid.x - bh * Math.sin(spin)), f.y(mid.y + bh * Math.cos(spin)));
  doc.closePath().fillAndStroke().restore();
  arrow(doc, f, mid.x, mid.y + 8, mid.x, mid.y - 22, '#c62828');
  label(doc, f, mid.x, mid.y - 26, (fig.labels || {}).weight || 'W', { size: 8, color: '#c62828', ox: 12 });
  arrow(doc, f, mid.x, mid.y + 8, mid.x - 20 * Math.sin(spin), mid.y + 8 + 20 * Math.cos(spin), ACCENT);
  label(doc, f, mid.x - 20 * Math.sin(spin), mid.y + 8 + 20 * Math.cos(spin), (fig.labels || {}).normal || 'N', { size: 8, color: ACCENT, ox: -12 });
  label(doc, f, x0 + 34, y0 + 2, `${deg}°`, { size: 8, color: MUTED });
  return naturalH * f.s;
}

function drawBearing(doc, fig, box) {
  const rays = Array.isArray(fig.rays) ? fig.rays.slice(0, 4) : [{ bearing: 40, label: '40°' }];
  const size = 150;
  const f = makeFrame(doc, box, size, size);
  const cx = size / 2;
  const cy = size / 2;
  doc.save().strokeColor('#e6e1d4').lineWidth(0.6);
  doc.circle(f.x(cx), f.y(cy), 52 * f.s).stroke();
  doc.restore();
  doc.save().strokeColor(INK).lineWidth(1);
  doc.moveTo(f.x(cx), f.y(cy + 62)).lineTo(f.x(cx), f.y(cy - 62)).stroke();
  doc.moveTo(f.x(cx - 62), f.y(cy)).lineTo(f.x(cx + 62), f.y(cy)).stroke();
  doc.restore();
  label(doc, f, cx, cy + 64, 'N', { size: 8, bold: true, oy: -12 });
  rays.forEach((ray) => {
    const b = rad(num(ray.bearing, 0));
    const x2 = cx + Math.sin(b) * 54;
    const y2 = cy + Math.cos(b) * 54;
    arrow(doc, f, cx, cy, x2, y2, ray.color || ACCENT);
    label(doc, f, x2, y2, ray.label || `${round(num(ray.bearing))}°`, { size: 7.5, color: ray.color || ACCENT, ox: Math.sin(b) * 16, oy: -Math.cos(b) * 16 });
  });
  return size * f.s;
}

function drawSector(doc, fig, box) {
  const r = num(fig.radius, 5);
  const deg = num(fig.angle, 60);
  const size = r * 2 + 60;
  const f = makeFrame(doc, box, size, size);
  const cx = size / 2;
  const cy = size / 2;
  doc.save().fillColor(WASH).strokeColor(INK).lineWidth(1.4);
  doc.moveTo(f.x(cx), f.y(cy));
  doc.arc(f.x(cx), f.y(cy), r * f.s, 0, -deg, true);
  doc.closePath().fillAndStroke().restore();
  line(doc, f, cx, cy, cx + r, cy);
  label(doc, f, cx + r / 2, cy, (fig.labels || {}).radius || `r = ${round(r)} cm`, { size: 8, oy: -10 });
  label(doc, f, cx + (r * 0.55) * Math.cos(rad(deg / 2)), cy + (r * 0.55) * Math.sin(rad(deg / 2)), `${deg}°`, { size: 8, color: ACCENT });
  return size * f.s;
}

function drawElevation(doc, fig, box) {
  const deg = num(fig.angle, 30);
  const dist = num(fig.distance, 8);
  const height = Math.max(0.5, Math.tan(rad(deg)) * dist);
  const f = makeFrame(doc, box, dist, height, 30);
  const x0 = 0;
  const y0 = 0;
  const px = x0 + dist;
  line(doc, f, x0, y0, px, y0, { width: 1.6 });
  line(doc, f, px, y0, px, y0 + height, { width: 1.6, dash: [4, 3] });
  line(doc, f, x0, y0, px, y0 + height, { width: 1.4, color: ACCENT });
  doc.save().fillColor(INK).circle(f.x(x0), f.y(y0), 2.4 * f.s).fill().restore();
  const labels = fig.labels || {};
  label(doc, f, x0 + dist / 2, y0, labels.distance || `${round(dist)} m`, { size: 8, oy: 14 });
  label(doc, f, px, y0 + height / 2, labels.height || '?', { size: 8, align: 'left', ox: 10 });
  label(doc, f, x0, y0, `${deg}°`, { size: 8, color: ACCENT, ox: 22, oy: -12 });
  return Math.max(30, height * f.s);
}

// ---------- public API ----------
const DRAWERS = {
  logic: drawLogic,
  circuit: drawCircuit,
  truth: drawTruthTable,
  truthtable: drawTruthTable,
  triangle: drawTriangle,
  rectangle: (d, f, b) => drawRect(d, f, b, false),
  square: (d, f, b) => drawRect(d, f, b, true),
  circle: drawCircle,
  angle: drawAngle,
  polygon: drawPolygon,
  trapezium: drawTrapezium,
  trapezoid: drawTrapezium,
  parallelogram: drawParallelogram,
  rhombus: drawParallelogram,
  kite: drawKite,
  lshape: drawLShape,
  axes: drawAxesFigure,
  graph: drawAxesFigure,
  forces: drawForces,
  incline: drawIncline,
  bearing: drawBearing,
  sector: drawSector,
  elevation: drawElevation,
  depression: drawElevation,
};

const SUPPORTED = Object.keys(DRAWERS);

function isSupportedFigure(figure) {
  if (!figure || typeof figure !== 'object') return false;
  const key = String(figure.figure || figure.type || figure.shape || '').toLowerCase().replace(/[\s_-]/g, '');
  return Boolean(DRAWERS[key]);
}

// Draw one declared figure into `box`. Returns the height used, or 0 when the
// figure could not be drawn (never throws — a bad figure must not kill a book).
function drawFigure(doc, figure, box) {
  if (!figure || typeof figure !== 'object') return 0;
  const key = String(figure.figure || figure.type || figure.shape || '').toLowerCase().replace(/[\s_-]/g, '');
  const drawer = DRAWERS[key];
  if (!drawer) return 0;
  beginFigure();
  try {
    return drawer(doc, figure, box) || 0;
  } catch {
    return 0;
  } finally {
    endFigure();
  }
}

module.exports = { drawFigure, isSupportedFigure, SUPPORTED, setFigureFonts };
