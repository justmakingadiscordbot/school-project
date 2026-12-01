// builds a printable study BOOK PDF (PDFKit).
//
// What makes it a book and not a worksheet:
//   - a cover page with the title, subtitle, subject and a drawn figure
//   - a contents page with real page numbers (two-pass layout)
//   - every chapter opens on its own page with a chapter number and a lead
//   - running heads (book title · chapter) and page numbers on every page
//   - drawn figures inside the chapters (shapes, graphs, logic gates…)
//   - workboxes, a worked example, a recap, "check yourself", answers,
//     a glossary and a colophon at the back
//
// Arabic support: lessons written in Arabic get proper RTL rendering —
// glyph shaping via arabic-persian-reshaper, a Tahoma font (full Arabic
// coverage), right-aligned wrapped lines drawn in reversed word order.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PDFDocument = require('pdfkit');
const { ArabicShaper } = require('arabic-persian-reshaper');
const { drawFigure, isSupportedFigure, setFigureFonts } = require('./figures');

const INK = '#171410';
const MUTED = '#6b6350';
const ACCENT = '#1d50a2';
const GOLD = '#a97c12';
const RULE = '#b9b29c';
const WASH = '#f6f3ea';
const PAPER = '#ffffff';

const MARGIN = 54;
const HEAD_Y = 30; // running head baseline
const TOP = 66; // first body line under the running head
const WATERMARK_PATH = path.resolve(__dirname, '../..', 'public/assets/logo-watermark.png');
const ARABIC_FONT_PATH = [
  path.resolve(__dirname, 'fonts/arabic.ttf'),
  'C:/Windows/Fonts/tahoma.ttf',
].find((p) => fs.existsSync(p));

// Book typography. When the system fonts are there they are embedded (subset)
// so the PDF looks identical in every reader and prints exactly; otherwise we
// fall back to PDFKit's built-in standard fonts, which every reader has.
const FONT_FILES = {
  serif: ['C:/Windows/Fonts/times.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'],
  serifBold: ['C:/Windows/Fonts/timesbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'],
  serifItalic: ['C:/Windows/Fonts/timesi.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf'],
  sans: ['C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
  sansBold: ['C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
};
const FALLBACK_FONT = {
  serif: 'Times-Roman',
  serifBold: 'Times-Bold',
  serifItalic: 'Times-Italic',
  sans: 'Helvetica',
  sansBold: 'Helvetica-Bold',
};
const FONTS = {};
for (const [alias, paths] of Object.entries(FONT_FILES)) {
  FONTS[alias] = paths.find((p) => fs.existsSync(p)) ? alias : FALLBACK_FONT[alias];
}

const hasArabic = (t) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(t ?? ''));

const shapeArabic = (t) => {
  const s = String(t ?? '');
  if (!hasArabic(s)) return s;
  try { return ArabicShaper.convertArabic(s); } catch { return s; }
};

// one-line helpers -----------------------------------------------------------
const asArray = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const present = (v) => String(v ?? '').replace(/\r/g, '').trim();

// the model likes markdown even when told not to; strip it before printing
const clean = (v, max = 3000) => present(v).replace(/[*_`#]+/g, '').replace(/[ \t]+/g, ' ').slice(0, max);

function parseFigure(raw) {
  if (!raw) return null;
  let fig = raw;
  if (typeof fig === 'string') {
    try { fig = JSON.parse(fig); } catch { return null; }
  }
  if (!fig || typeof fig !== 'object') return null;
  if (!fig.figure && !fig.type && !fig.shape) return null;
  return fig;
}

// A rule card only carries a drawing when the drawing is the rule itself
// (a gate, a shape with real numbers, a graph, a force diagram). A plain
// rectangle next to "plants need sunlight" is decoration, so it is dropped.
const DRAWABLE_TEXT = /\b(angle|triangle|circle|radius|diameter|side|sides|area|perimeter|graph|axis|axes|slope|gradient|force|forces|weight|vector|gate|gates|circuit|bearing|polygon|rectangle|square|parallelogram|trapezium|kite|sector|chord|incline|rate|diagram|figure|equation|truth table|logic)\b/i;

function ruleFigureWorthKeeping(fig, text) {
  if (!fig) return null;
  const labelled = (fig.labels && Object.keys(fig.labels).length)
    || (fig.angleLabels && Object.keys(fig.angleLabels).length)
    || fig.functions || fig.forces || fig.points || fig.gate || fig.gates
    || fig.headers || fig.rows || fig.diameter || fig.chord
    || fig.heightLine || fig.diagonal || fig.block;
  if (labelled) return fig;
  return DRAWABLE_TEXT.test(String(text || '')) ? fig : null;
}

function normalizeBook(input) {
  const meta = input?.meta || {};
  const sections = (Array.isArray(input?.sections) ? input.sections : [])
    .filter((s) => s && (s.heading || asArray(s.paragraphs).length))
    .slice(0, 14)
    .map((s) => ({
      heading: clean(s.heading, 160) || 'Section',
      lead: clean(s.lead, 400),
      paragraphs: asArray(s.paragraphs).map((p) => clean(p, 2000)).filter(Boolean).slice(0, 8),
      bullets: asArray(s.bullets).map((b) => clean(b, 400)).filter(Boolean).slice(0, 8),
      figure: parseFigure(s.figure),
      figureCaption: clean(s.figureCaption, 300),
      // every rule is its own little teaching unit: the rule itself, an
      // explanation of it, and (when it can be drawn) its own figure
      rules: asArray(s.rules).map((r) => {
        if (r && typeof r === 'object') {
          const rule = clean(r.rule || r.text || r.title, 400);
          // a drawing only earns its place when it IS the rule — never as
          // decoration next to a sentence about something else
          const figure = parseFigure(r.figure);
          return {
            rule,
            explain: clean(r.explain || r.explanation || r.why || r.detail, 900),
            figure: ruleFigureWorthKeeping(figure, rule) ? figure : null,
            figureCaption: clean(r.figureCaption, 220),
          };
        }
        return { rule: clean(r, 400), explain: '', figure: null, figureCaption: '' };
      }).filter((r) => r.rule).slice(0, 6),
      example: clean(s.example, 1200),
      recap: clean(s.recap, 600),
      checkYourself: asArray(s.checkYourself || s.questions).map((q) => clean(q, 400)).filter(Boolean).slice(0, 5),
    }));

  // the end-of-book question bank: {type, prompt, answer, options}
  const bankSource = Array.isArray(input?.questionBank) && input.questionBank.length
    ? input.questionBank
    : (Array.isArray(input?.practice) ? input.practice : []);
  const questionBank = bankSource
    .map((q) => {
      if (!q || typeof q !== 'object') return { type: 'short', prompt: clean(q, 700), answer: '', options: [] };
      const type = ['true_false', 'complete', 'multiple_choice', 'short', 'essay'].includes(q.type) ? q.type : 'short';
      return {
        type,
        prompt: clean(q.question || q.prompt, 900),
        answer: clean(q.answer, 700),
        options: asArray(q.options).map((o) => clean(o, 200)).filter(Boolean).slice(0, 6),
      };
    })
    .filter((q) => q.prompt)
    .slice(0, 40);

  const keyTerms = (Array.isArray(meta.keyTerms) ? meta.keyTerms : [])
    .filter((t) => t && (t.term || t.name))
    .map((t) => ({ term: clean(t.term || t.name, 120), definition: clean(t.definition || t.meaning, 700) }))
    .filter((t) => t.term)
    .slice(0, 20);

  return {
    title: clean(input?.title, 200) || 'Study book',
    subtitle: clean(input?.subtitle, 200),
    intro: clean(meta.intro, 900),
    howToUse: clean(meta.howToUse, 900),
    subject: clean(meta.subject, 120),
    course: clean(meta.course, 160),
    sections,
    practice: questionBank,
    keyTerms,
  };
}

// figure slot heights (pt) — fixed so pagination is predictable between passes
const FIG_SLOT = {
  logic: 140,
  circuit: 150,
  truth: 150,
  truthtable: 150,
  triangle: 190,
  rectangle: 150,
  square: 140,
  circle: 165,
  angle: 150,
  polygon: 165,
  trapezium: 160,
  parallelogram: 165,
  rhombus: 165,
  kite: 165,
  lshape: 160,
  axes: 195,
  graph: 195,
  forces: 170,
  incline: 165,
  bearing: 180,
  sector: 165,
  elevation: 165,
  depression: 165,
};

function figureKey(fig) {
  return String(fig?.figure || fig?.type || fig?.shape || '').toLowerCase().replace(/[\s_-]/g, '');
}

// Draws the book. Two passes: pass 1 (no file) measures where every chapter
// starts, pass 2 writes the same layout with the real contents page.
async function buildPdf(book, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = `explainer-${crypto.randomBytes(6).toString('hex')}.pdf`;
  const outPath = path.join(outDir, file);
  const model = normalizeBook(book);
  // figures use the same embedded faces as the book
  setFigureFonts({ sans: FONTS.sans, sansBold: FONTS.sansBold });

  const first = await renderBook(model, {});
  await renderBook(model, { outPath, toc: first.toc });
  return { file, outPath };
}

function renderBook(model, { outPath = null, toc = null } = {}) {
  const { title, subtitle, sections, practice, keyTerms, intro, howToUse, subject, course } = model;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGIN,
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title: title,
        Author: 'AL Anwar Portal',
        Subject: [subject, course].filter(Boolean).join(' — ') || 'Study book',
        Creator: 'AL Anwar Portal',
      },
    });

    let stream = null;
    if (outPath) {
      stream = fs.createWriteStream(outPath);
      doc.pipe(stream);
      stream.on('finish', () => resolve({ toc: collected, outPath }));
      stream.on('error', reject);
      doc.on('error', reject);
    }

    if (fs.existsSync(ARABIC_FONT_PATH)) doc.registerFont('Arabic', ARABIC_FONT_PATH);
    for (const [alias, paths] of Object.entries(FONT_FILES)) {
      if (FONTS[alias] !== alias) continue; // no system file → built-in font
      const file = paths.find((p) => fs.existsSync(p));
      if (file) doc.registerFont(alias, file);
    }

    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const contentW = pageW - MARGIN * 2;
    const bottomLimit = pageH - MARGIN - 14;

    let y = TOP;
    let activeChapter = '';
    const pageMeta = [];
    const collected = { chapters: [], practice: null, answers: null, keyTerms: null, colophon: null };

    // ---- page bookkeeping ---------------------------------------------------
    const pageIndex = () => doc.bufferedPageRange().count - 1;
    const setPage = (kind, chapter = '') => { pageMeta[pageIndex()] = { kind, chapter }; };
    setPage('cover');

    const newPage = (kind = 'body', chapter = activeChapter) => {
      doc.addPage();
      y = TOP;
      setPage(kind, chapter);
    };

    const ensure = (needed) => {
      if (y + needed > bottomLimit) {
        // keep whatever section this page belongs to (a chapter, the question
        // bank, the answer guide …) so the running head never lies
        const cur = pageMeta[pageIndex()];
        newPage('body', cur && cur.chapter ? cur.chapter : activeChapter);
      }
    };

    doc.on('pageAdded', () => { y = TOP; });

    // ---- text engine --------------------------------------------------------
    const rtl = (t) => hasArabic(t);

    function wrapLines(shaped, width, size, fontName) {
      doc.font(fontName).fontSize(size);
      const words = shaped.split(/\s+/).filter(Boolean);
      const lines = [];
      let cur = [];
      for (const w of words) {
        const test = [...cur, w].join(' ');
        if (cur.length && doc.widthOfString(test) > width) {
          lines.push(cur);
          cur = [w];
        } else {
          cur.push(w);
        }
      }
      if (cur.length) lines.push(cur);
      return lines;
    }

    function drawText(t, x, yy, { width, size = 11, fontName = 'Arabic', lineGap = 4, color = INK, align = 'right' } = {}) {
      const shaped = shapeArabic(t);
      if (!hasArabic(t)) {
        doc.fillColor(color).font(fontName).fontSize(size)
          .text(shaped, x, yy, { width, lineGap, ...(align === 'justify' ? { align: 'justify' } : {}) });
        return doc.y;
      }
      doc.fillColor(color).font('Arabic').fontSize(size);
      const lines = wrapLines(shaped, width, size, 'Arabic');
      let cy = yy;
      for (const line of lines) {
        doc.fillColor(color).font('Arabic').fontSize(size)
          .text([...line].reverse().join(' '), x, cy, { width, align: 'right', lineBreak: false });
        cy += size + lineGap;
      }
      return cy;
    }

    function textHeight(t, width, { size = 11, fontName = 'Arabic', lineGap = 4 } = {}) {
      const shaped = shapeArabic(t);
      if (!hasArabic(t)) {
        doc.font(fontName).fontSize(size);
        return doc.heightOfString(shaped, { width, lineGap });
      }
      return wrapLines(shaped, width, size, 'Arabic').length * (size + lineGap);
    }

    const label = (text, x, yy, { size = 7.5, color = GOLD, spacing = 2, font = FONTS.sansBold, align = 'left', width = 300 } = {}) => {
      doc.fillColor(color).font(font).fontSize(size)
        .text(text, x, yy, { characterSpacing: spacing, lineBreak: false, width, align });
    };

    const rule = (x1, yy, x2, { color = RULE, width = 0.75 } = {}) => {
      doc.moveTo(x1, yy).lineTo(x2, yy).lineWidth(width).strokeColor(color).stroke();
    };

    const isArabicDoc = hasArabic(title) || hasArabic(intro)
      || sections.some((s) => hasArabic(s.heading) || s.paragraphs.some((p) => hasArabic(p)));

    // ---- cover --------------------------------------------------------------
    function drawCover() {
      const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      doc.rect(24, 24, pageW - 48, pageH - 48).lineWidth(0.9).strokeColor(GOLD).stroke();
      doc.rect(30, 30, pageW - 60, pageH - 60).lineWidth(0.4).strokeColor(RULE).stroke();

      label('AL ANWAR PORTAL', MARGIN, 86, { size: 8, color: GOLD, spacing: 3.4, width: contentW, align: 'center' });
      label('SCHOOL STUDY BOOK', MARGIN, 102, { size: 6.8, color: MUTED, spacing: 2.6, width: contentW, align: 'center' });

      doc.moveTo(pageW / 2 - 34, 124).lineTo(pageW / 2 + 34, 124).lineWidth(1.4).strokeColor(GOLD).stroke();

      // title
      const titleFont = isArabicDoc ? 'Arabic' : FONTS.serifBold;
      const titleSize = title.length > 62 ? 24 : title.length > 34 ? 28 : 33;
      if (isArabicDoc) {
        doc.font('Arabic').fontSize(titleSize);
        const lines = wrapLines(shapeArabic(title), contentW - 60, titleSize, 'Arabic');
        let ty = 172;
        for (const line of lines) {
          doc.fillColor(INK).font('Arabic').fontSize(titleSize)
            .text([...line].reverse().join(' '), MARGIN + 30, ty, { width: contentW - 60, align: 'right', lineBreak: false });
          ty += titleSize + 6;
        }
        y = ty + 10;
      } else {
        doc.fillColor(INK).font(titleFont).fontSize(titleSize)
          .text(title, MARGIN + 30, 172, { width: contentW - 60, align: 'center', lineGap: 2 });
        y = doc.y + 12;
      }

      if (subtitle) {
        doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(12.5)
          .text(subtitle, MARGIN + 46, y, { width: contentW - 92, align: 'center', lineGap: 3 });
        y = doc.y + 10;
      }

      // subject / lesson block
      const bits = [subject ? `SUBJECT · ${subject}` : '', course && course !== title ? `LESSON · ${course}` : ''].filter(Boolean);
      if (bits.length) {
        y += 8;
        doc.fillColor(INK).font(FONTS.sansBold).fontSize(8)
          .text(bits.join('     ·     '), MARGIN, y, { width: contentW, align: 'center', characterSpacing: 0.8, lineBreak: false });
        y += 20;
      }

      // a drawn figure makes the cover feel like a real textbook
      const coverFig = sections.map((s) => s.figure).find((f) => f && isSupportedFigure(f));
      const artTop = Math.max(y + 18, 400);
      const artH = Math.min(220, pageH - artTop - 150);
      if (coverFig && artH > 90) {
        drawFigure(doc, coverFig, { x: MARGIN + 40, y: artTop, w: contentW - 80, h: artH });
        rule(MARGIN + 90, artTop + artH + 16, pageW - MARGIN - 90, { width: 0.5 });
      } else if (fs.existsSync(WATERMARK_PATH)) {
        const wm = 190;
        doc.save().opacity(0.5);
        doc.image(WATERMARK_PATH, (pageW - wm) / 2, artTop + 10, { width: wm });
        doc.restore();
      }

      const footY = pageH - 96;
      rule(MARGIN + 60, footY, pageW - MARGIN - 60, { width: 0.5 });
      label('PREPARED FOR CLASSROOM USE', MARGIN, footY + 14, { size: 6.8, color: MUTED, spacing: 2.4, width: contentW, align: 'center', font: FONTS.sans });
      doc.fillColor(INK).font(FONTS.sans).fontSize(8)
        .text(date, MARGIN, footY + 30, { width: contentW, align: 'center', lineBreak: false });

      newPage('contents');
    }

    // ---- contents -----------------------------------------------------------
    function tocEntry(numText, text, pageNo) {
      const titleW = contentW - 26 - 52;
      doc.font(isArabicDoc ? 'Arabic' : FONTS.serif).fontSize(11);
      const h = isArabicDoc ? 20 : doc.heightOfString(text, { width: titleW, lineGap: 2 });
      ensure(h + 14);
      const firstY = y;
      doc.fillColor(GOLD).font(FONTS.sansBold).fontSize(8.5)
        .text(numText, MARGIN, y + 2, { width: 20, lineBreak: false });
      if (isArabicDoc || hasArabic(text)) {
        drawText(text, MARGIN + 26, y, { width: titleW, size: 11, lineGap: 2.5, color: INK, align: 'right' });
      } else {
        doc.fillColor(INK).font(FONTS.serif).fontSize(11)
          .text(text, MARGIN + 26, y, { width: titleW, lineGap: 2 });
      }
      if (pageNo != null && String(pageNo) !== '') {
        if (h < 18) {
          // dotted leader between the title and the page number
          const tw = doc.widthOfString(text);
          const from = MARGIN + 26 + Math.min(tw + 6, titleW);
          const to = pageW - MARGIN - 34;
          if (to > from) {
            doc.save().dash(0.9, { space: 3 }).lineWidth(0.6).strokeColor(RULE)
              .moveTo(from, firstY + 12).lineTo(to, firstY + 12).stroke().undash().restore();
          }
        }
        doc.fillColor(INK).font(FONTS.sans).fontSize(9.5)
          .text(String(pageNo), pageW - MARGIN - 30, firstY + 2, { width: 30, align: 'right', lineBreak: false });
      }
      y = Math.max(doc.y, firstY + h) + 9;
    }

    function drawContents() {
      y = 96;
      doc.fillColor(INK).font(FONTS.serifBold).fontSize(25)
        .text('What is inside this book', MARGIN, y, { width: contentW });
      y = doc.y + 8;
      rule(MARGIN, y, pageW - MARGIN, { color: INK, width: 1.3 });
      y += 18;

      sections.forEach((s, i) => {
        const no = String(i + 1).padStart(2, '0');
        const page = toc ? toc.chapters[i] : '';
        tocEntry(no, s.heading, page);
      });
      if (practice.length) tocEntry('—', `Question bank: ${practice.length} questions`, toc ? toc.practice : '');
      if (practice.some((p) => p.answer)) tocEntry('—', 'Answer guide', toc ? toc.answers : '');
      if (keyTerms.length) tocEntry('—', 'Key terms to know', toc ? toc.keyTerms : '');
      tocEntry('—', 'About this book', toc ? toc.colophon : '');

      // how to study with it
      if (howToUse || intro) {
        const text = howToUse || intro;
        const boxH = textHeight(text, contentW - 40, { size: 10, lineGap: 3.5 }) + 56;
        ensure(boxH + 20);
        y += 6;
        doc.save();
        doc.rect(MARGIN, y, contentW, boxH).fill(WASH);
        doc.rect(MARGIN, y, contentW, boxH).lineWidth(0.8).strokeColor(RULE).stroke();
        doc.restore();
        label('HOW TO USE THIS BOOK', MARGIN + 18, y + 14, { size: 7, color: GOLD, spacing: 2.4 });
        if (hasArabic(text)) {
          drawText(text, MARGIN + 18, y + 30, { width: contentW - 36, size: 10, lineGap: 3.5, color: INK, align: 'right' });
        } else {
          doc.fillColor(INK).font(FONTS.serif).fontSize(10)
            .text(text, MARGIN + 18, y + 30, { width: contentW - 36, lineGap: 3.5 });
        }
        y += boxH + 16;
      }
    }

    // ---- chapters -----------------------------------------------------------
    function drawFigureBlock(sec, figNo) {
      const fig = sec.figure;
      if (!fig || !isSupportedFigure(fig)) return;
      const key = figureKey(fig);
      const slot = FIG_SLOT[key] || 150;
      const caption = sec.figureCaption || `Figure ${figNo}`;
      const capH = textHeight(caption, contentW - 80, { size: 8.5, lineGap: 2.5 }) + 12;
      // if the rest of the page is almost enough, shrink the drawing a little
      // rather than leaving a half-empty page and pushing the figure over
      const avail = bottomLimit - y - 10;
      let useSlot = Math.min(slot, avail - capH - 12);
      if (useSlot < 80) {
        ensure(slot + capH + 18);
        useSlot = slot;
      }
      y += 8;
      const box = { x: MARGIN + 6, y, w: contentW - 12, h: useSlot };
      const used = drawFigure(doc, fig, box);
      if (!used) return;
      y += useSlot + 2;
      if (hasArabic(caption)) {
        y = drawText(caption, MARGIN + 40, y, { width: contentW - 80, size: 8.5, lineGap: 2.5, color: MUTED, align: 'right' }) + 6;
      } else {
        doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(8.5)
          .text(caption, MARGIN + 40, y, { width: contentW - 80, align: 'center', lineGap: 2.5 });
        y = doc.y + 6;
      }
      y += 8;
    }

    function chapterHead(index) {
      label(`CHAPTER ${String(index).padStart(2, '0')}`, MARGIN, y, { size: 7.5, color: GOLD, spacing: 3 });
      y += 16;
      const sec = sections[index - 1];
      if (hasArabic(sec.heading)) {
        doc.fillColor(INK).font('Arabic').fontSize(18);
        const lines = wrapLines(shapeArabic(sec.heading), contentW - 60, 18, 'Arabic');
        for (const line of lines) {
          doc.fillColor(INK).font('Arabic').fontSize(18)
            .text([...line].reverse().join(' '), MARGIN, y, { width: contentW - 60, align: 'right', lineBreak: false });
          y += 24;
        }
      } else {
        doc.fillColor(INK).font(FONTS.serifBold).fontSize(21)
          .text(sec.heading, MARGIN, y, { width: contentW - 60, lineGap: 1.5 });
        y = doc.y + 6;
      }
      rule(MARGIN, y, MARGIN + 90, { color: GOLD, width: 1.6 });
      y += 14;
      if (sec.lead) {
        if (hasArabic(sec.lead)) {
          y = drawText(sec.lead, MARGIN, y, { width: contentW, size: 11, lineGap: 3.5, color: MUTED, align: 'right' }) + 10;
        } else {
          doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(11.5)
            .text(sec.lead, MARGIN, y, { width: contentW, lineGap: 3.5 });
          y = doc.y + 12;
        }
      }
    }

    // ---- rule cards ---------------------------------------------------------
    // A rule is not a bullet: it gets a card of its own, with its own drawing
    // (gate, shape, graph, force diagram) and its own explanation of why it
    // works. Add a new rule → you get a new card, automatically.
    function ruleCardHeight(item) {
      const textW = contentW - 40;
      const ruleH = textHeight(item.rule, textW, { size: 11.5, lineGap: 3.5 });
      const explH = item.explain ? textHeight(item.explain, textW, { size: 9.8, lineGap: 3.2 }) : 0;
      const fig = item.figure && isSupportedFigure(item.figure) ? item.figure : null;
      const figH = fig ? Math.min(FIG_SLOT[figureKey(fig)] || 150, 128) : 0;
      const capH = fig && item.figureCaption ? textHeight(item.figureCaption, contentW - 140, { size: 8, lineGap: 2.5 }) + 4 : 0;
      if (!fig && !explH) {
        const slimH = textHeight(item.rule, contentW - 92, { size: 11, lineGap: 3 });
        return Math.max(32, slimH + 20) + 10;
      }
      return 26 + ruleH + (figH ? figH + capH + 8 : 0) + (explH ? explH + 10 : 0) + 16;
    }

    function drawRuleBlock(item, number) {
      const ruleText = item.rule;
      const ar = hasArabic(ruleText);
      const textW = contentW - 40;
      const ruleH = textHeight(ruleText, textW, { size: 11.5, lineGap: 3.5 });
      const explH = item.explain ? textHeight(item.explain, textW, { size: 9.8, lineGap: 3.2 }) : 0;

      let fig = item.figure && isSupportedFigure(item.figure) ? item.figure : null;
      let cap = fig ? item.figureCaption : '';
      let figH = fig ? Math.min(FIG_SLOT[figureKey(fig)] || 150, 128) : 0;
      let capH = cap ? textHeight(cap, contentW - 140, { size: 8, lineGap: 2.5 }) + 4 : 0;

      // a rule with nothing but one sentence is a slim strip, not a tall card
      if (!fig && !item.explain) {
        const slimW = contentW - 92;
        const slimH = textHeight(ruleText, slimW, { size: 11, lineGap: 3 });
        const slim = Math.max(32, slimH + 20);
        ensure(slim + 10);
        const top2 = y;
        doc.save();
        doc.rect(MARGIN, top2, contentW, slim).fill(WASH);
        doc.rect(MARGIN, top2, contentW, slim).lineWidth(0.7).strokeColor(RULE).stroke();
        doc.rect(ar ? MARGIN + contentW - 3 : MARGIN, top2, 3, slim).fill(GOLD);
        doc.restore();
        label(`RULE ${number}`, MARGIN + 16, top2 + 12, { size: 6.8, color: GOLD, spacing: 2.2 });
        if (ar) {
          drawText(ruleText, MARGIN + 16, top2 + 10, { width: contentW - 100, size: 11, lineGap: 3, color: INK, align: 'right' });
        } else {
          doc.fillColor(INK).font(FONTS.serifBold).fontSize(11)
            .text(ruleText, MARGIN + 74, top2 + 10, { width: contentW - 92, lineGap: 3 });
        }
        y = top2 + slim + 10;
        return;
      }

      const outer = () => 26 + ruleH + (fig ? figH + capH + 8 : 0) + (explH ? explH + 10 : 0) + 16;

      // never let one card swallow a whole page: drop its drawing first,
      // then let it flow without the box if the text alone is still huge
      const room = bottomLimit - TOP;
      if (outer() > room - 16) { fig = null; cap = ''; figH = 0; capH = 0; }
      const boxed = outer() <= room - 16;
      const height = boxed ? outer() : Math.min(outer(), room - 16);

      ensure(height + 14);
      const top = y;
      if (boxed) {
        doc.save();
        doc.rect(MARGIN, top, contentW, height).fill(WASH);
        doc.rect(MARGIN, top, contentW, height).lineWidth(0.7).strokeColor(RULE).stroke();
        doc.rect(ar ? MARGIN + contentW - 3 : MARGIN, top, 3, height).fill(GOLD);
        doc.restore();
      }

      let cy = top + 12;
      label(`RULE ${number}`, MARGIN + 16, cy, { size: 6.8, color: GOLD, spacing: 2.2 });
      cy += 14;
      if (ar) {
        cy = drawText(ruleText, MARGIN + 16, cy, { width: textW, size: 11.5, lineGap: 3.5, color: INK, align: 'right' });
      } else {
        doc.fillColor(INK).font(FONTS.serifBold).fontSize(11.5)
          .text(ruleText, MARGIN + 16, cy, { width: textW, lineGap: 3.5 });
        cy = doc.y;
      }
      cy += 8;
      if (fig) {
        // a little air above the drawing: axis letters and arrow labels are
        // drawn just outside the figure box
        drawFigure(doc, fig, { x: MARGIN + 30, y: cy + 12, w: contentW - 60, h: figH });
        cy += figH + 16;
        if (cap) {
          doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(8)
            .text(cap, MARGIN + 40, cy, { width: contentW - 80, align: 'center', lineGap: 2.5 });
          cy = doc.y + 4;
        }
      }
      if (item.explain) {
        if (hasArabic(item.explain)) {
          cy = drawText(item.explain, MARGIN + 16, cy, { width: textW, size: 9.8, lineGap: 3.2, color: MUTED, align: 'right' });
        } else {
          doc.fillColor(MUTED).font(FONTS.serif).fontSize(9.8)
            .text(item.explain, MARGIN + 16, cy, { width: textW, lineGap: 3.2 });
          cy = doc.y;
        }
      }
      y = top + height + 10;
    }

    let chaptersStarted = 0;
    function drawSection(sec, index, figNo) {
      // A chapter opens on a fresh page when there is room for a proper
      // opening; a short chapter continues on the current page so the book
      // never grows near-empty pages.
      if (!chaptersStarted || y + 300 > bottomLimit) {
        newPage('body', sec.heading);
      } else {
        y += 34;
        const meta = pageMeta[pageIndex()];
        if (meta) meta.chapter = sec.heading;
      }
      chaptersStarted += 1;
      activeChapter = sec.heading;
      chapterHead(index);
      collected.chapters[index - 1] = pageIndex() + 1;

      for (const p of sec.paragraphs) {
        const h = textHeight(p, contentW, { size: 11, lineGap: 4.5 });
        ensure(h + 10);
        if (hasArabic(p)) {
          y = drawText(p, MARGIN, y, { width: contentW, size: 11, lineGap: 4.5, color: INK, align: 'right' }) + 9;
        } else {
          doc.fillColor(INK).font(FONTS.serif).fontSize(11)
            .text(p, MARGIN, y, { width: contentW, align: 'justify', lineGap: 4.5 });
          y = doc.y + 9;
        }
      }

      drawFigureBlock(sec, figNo);

      if (sec.bullets.length) {
        y += 2;
        for (const b of sec.bullets) {
          const h = textHeight(b, contentW - 26, { size: 10.5, lineGap: 3.5 });
          ensure(h + 8);
          if (hasArabic(b)) {
            // right-to-left: the marker sits after the text, not before it
            doc.save().fillColor(GOLD).rect(pageW - MARGIN - 6.4, y + 4, 3.4, 3.4).fill().restore();
            y = drawText(b, MARGIN, y, { width: contentW - 18, size: 10.5, lineGap: 3.5, color: INK, align: 'right' }) + 5;
          } else {
            doc.save().fillColor(GOLD).rect(MARGIN + 3, y + 3.5, 3.4, 3.4).fill().restore();
            doc.fillColor(INK).font(FONTS.serif).fontSize(10.5)
              .text(b, MARGIN + 16, y, { width: contentW - 22, lineGap: 3.5 });
            y = doc.y + 5;
          }
        }
        y += 4;
      }

      // every rule gets its own card: the rule, its own drawing when the rule
      // can be drawn, and the explanation of why it works
      if (sec.rules.length) {
        y += 8;
        // the "THE RULES" heading must not be left alone at the bottom of a
        // page while every card moves to the next one
        ensure(45 + Math.min(ruleCardHeight(sec.rules[0]), bottomLimit - TOP - 60) + 12);
        label('THE RULES', MARGIN, y, { size: 7, color: GOLD, spacing: 2.4 });
        y += 15;
        rule(MARGIN, y, MARGIN + 60, { color: GOLD, width: 1.1 });
        y += 12;
        sec.rules.forEach((r, i) => drawRuleBlock(r, i + 1));
        y += 2;
      }

      if (sec.example) {
        const exH = textHeight(sec.example, contentW - 40, { size: 10, lineGap: 3.5 });
        const boxH = exH + 54;
        ensure(boxH + 18);
        y += 6;
        const top = y;
        doc.save();
        doc.rect(MARGIN, top, contentW, boxH).fill(WASH);
        doc.rect(MARGIN, top, 3, boxH).fill(GOLD);
        doc.rect(MARGIN, top, contentW, boxH).lineWidth(0.7).strokeColor(RULE).stroke();
        doc.restore();
        label('EXAMPLE', MARGIN + 18, top + 14, { size: 7, color: GOLD, spacing: 2.4 });
        if (hasArabic(sec.example)) {
          drawText(sec.example, MARGIN + 18, top + 30, { width: contentW - 36, size: 10, lineGap: 3.5, color: INK, align: 'right' });
        } else {
          doc.fillColor(INK).font(FONTS.serif).fontSize(10)
            .text(sec.example, MARGIN + 18, top + 30, { width: contentW - 36, lineGap: 3.5 });
        }
        y = top + boxH + 16;
      }

      if (sec.recap) {
        const rcH = textHeight(sec.recap, contentW - 34, { size: 10, lineGap: 3.5 });
        ensure(rcH + 40);
        y += 2;
        doc.save().rect(MARGIN + 1, y, 2.6, rcH + 18).fill(GOLD).restore();
        label('KEY RULE TO REMEMBER', MARGIN + 16, y + 2, { size: 6.8, color: MUTED, spacing: 2 });
        if (hasArabic(sec.recap)) {
          y = drawText(sec.recap, MARGIN + 16, y + 14, { width: contentW - 30, size: 10, lineGap: 3.5, color: INK, align: 'right' }) + 10;
        } else {
          doc.fillColor(INK).font(FONTS.serifItalic).fontSize(10)
            .text(sec.recap, MARGIN + 16, y + 14, { width: contentW - 30, lineGap: 3.5 });
          y = doc.y + 12;
        }
      }

      if (sec.checkYourself.length) {
        ensure(56);
        y += 8;
        label('QUESTIONS ON THIS SECTION', MARGIN, y, { size: 7, color: GOLD, spacing: 2.4 });
        y += 16;
        sec.checkYourself.forEach((q, i) => {
          const h = textHeight(q, contentW - 26, { size: 10, lineGap: 3.5 });
          ensure(h + 34);
          const ar = hasArabic(q);
          if (ar) {
            doc.fillColor(ACCENT).font(FONTS.sansBold).fontSize(9)
              .text(`${i + 1}.`, pageW - MARGIN - 14, y, { width: 14, align: 'right', lineBreak: false });
            y = drawText(q, MARGIN, y, { width: contentW - 22, size: 10, lineGap: 3.5, color: INK, align: 'right' });
          } else {
            doc.fillColor(ACCENT).font(FONTS.sansBold).fontSize(9)
              .text(`${i + 1}.`, MARGIN, y, { width: 18, lineBreak: false });
            doc.fillColor(INK).font(FONTS.serif).fontSize(10)
              .text(q, MARGIN + 22, y, { width: contentW - 24, lineGap: 3.5 });
            y = doc.y;
          }
          y += 8;
          doc.save().dash(1, { space: 3.2 }).lineWidth(0.6).strokeColor(RULE)
            .moveTo(ar ? MARGIN : MARGIN + 22, y).lineTo(pageW - MARGIN, y).stroke().undash().restore();
          y += 14;
        });
      }
      y += 6;
    }

    // ---- back matter --------------------------------------------------------
    // The question bank is ordered like a real exam paper: true/false first,
    // then fill in the blank, then choose the answer, then written answers —
    // followed by a full answer guide.
    const BANK_GROUPS = [
      { type: 'true_false', label: 'TRUE OR FALSE', hint: 'Write True or False next to each number.', lines: 1 },
      { type: 'complete', label: 'FILL IN THE BLANK', hint: 'Complete each sentence with the missing word or words.', lines: 1 },
      { type: 'multiple_choice', label: 'CHOOSE THE RIGHT ANSWER', hint: 'Write the letter (a, b, c or d) of the correct answer.', lines: 0 },
      { type: 'short', label: 'SHORT ANSWER', hint: 'Answer in one or two sentences.', lines: 2 },
      { type: 'essay', label: 'LONG ANSWER', hint: 'Write a full answer in your notebook.', lines: 3 },
    ];

    function bankNumber(item) {
      return practice.indexOf(item) + 1;
    }

    function questionBankPage() {
      if (!practice.length) return;
      newPage('body', 'Question bank');
      collected.practice = pageIndex() + 1;
      label('QUESTION BANK', MARGIN, y, { size: 7.5, color: GOLD, spacing: 3 });
      doc.fillColor(INK).font(FONTS.serifBold).fontSize(21)
        .text('Test yourself on the whole lesson', MARGIN, y + 14, { width: contentW });
      y = doc.y + 6;
      rule(MARGIN, y, MARGIN + 90, { color: GOLD, width: 1.6 });
      y += 16;
      doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(10)
        .text(`There are ${practice.length} questions here. Answer them without looking back, then mark yourself with the answer guide at the end of the book.`, MARGIN, y, { width: contentW, lineGap: 3 });
      y = doc.y + 18;

      for (const group of BANK_GROUPS) {
        const items = practice.filter((q) => q.type === group.type);
        if (!items.length) continue;
        ensure(56);
        y += 4;
        label(group.label, MARGIN, y, { size: 7.2, color: ACCENT, spacing: 2.2 });
        y += 12;
        if (group.hint) {
          doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(8.5)
            .text(group.hint, MARGIN, y, { width: contentW, lineGap: 2 });
          y = doc.y + 4;
        }
        rule(MARGIN, y, pageW - MARGIN, { width: 0.5 });
        y += 10;

        for (const item of items) {
          const n = bankNumber(item);
          const qW = contentW - 28;
          let prompt = item.prompt;
          if (item.type === 'complete' && !/_{2,}|…|\.\.\./.test(prompt)) prompt += ' ______';
          if (item.type === 'true_false') prompt = `${prompt}`;
          const h = textHeight(prompt, qW, { size: 10.5, lineGap: 3.5 });
          const optionH = item.type === 'multiple_choice' && item.options.length
            ? textHeight(item.options.map((o, i) => `(${String.fromCharCode(97 + i)}) ${o}`).join('    '), qW, { size: 10, lineGap: 3 }) + 6
            : 0;
          ensure(h + optionH + 14 + group.lines * 16);
          const ar = hasArabic(prompt);
          if (ar) {
            doc.fillColor(ACCENT).font(FONTS.sansBold).fontSize(9.5)
              .text(`${n}.`, pageW - MARGIN - 14, y, { width: 14, align: 'right', lineBreak: false });
            y = drawText(prompt, MARGIN, y, { width: contentW - 22, size: 10.5, lineGap: 3.5, color: INK, align: 'right' });
          } else {
            doc.fillColor(ACCENT).font(FONTS.sansBold).fontSize(9.5)
              .text(`${n}.`, MARGIN, y, { width: 22, lineBreak: false });
            doc.fillColor(INK).font(FONTS.serif).fontSize(10.5)
              .text(prompt, MARGIN + 24, y, { width: qW, lineGap: 3.5 });
            y = doc.y;
          }
          if (optionH) {
            const opts = item.options.map((o, i) => `(${String.fromCharCode(97 + i)}) ${o}`).join('    ');
            doc.fillColor(INK).font(FONTS.serif).fontSize(10)
              .text(opts, ar ? MARGIN : MARGIN + 24, y + 3, { width: ar ? contentW - 22 : qW, align: ar ? 'right' : 'left', lineGap: 3 });
            y = doc.y + 4;
          }
          y += 6;
          for (let l = 0; l < group.lines; l++) {
            doc.save().dash(1, { space: 3.2 }).lineWidth(0.6).strokeColor(RULE)
              .moveTo(ar ? MARGIN : MARGIN + 24, y).lineTo(pageW - MARGIN, y).stroke().undash().restore();
            y += 16;
          }
          y += 8;
        }
        y += 6;
      }
    }

    function answerGuidePage() {
      if (!practice.some((p) => p.answer)) return;
      newPage('body', 'Answer guide');
      collected.answers = pageIndex() + 1;
      label('ANSWER GUIDE', MARGIN, y, { size: 7.5, color: GOLD, spacing: 3 });
      doc.fillColor(INK).font(FONTS.serifBold).fontSize(21)
        .text('Answers and marking notes', MARGIN, y + 14, { width: contentW });
      y = doc.y + 6;
      rule(MARGIN, y, MARGIN + 90, { color: GOLD, width: 1.6 });
      y += 16;
      doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(10)
        .text('Mark one point per correct answer. Written answers do not need the exact wording — the key idea is what counts.', MARGIN, y, { width: contentW, lineGap: 3 });
      y = doc.y + 18;

      for (const group of BANK_GROUPS) {
        const items = practice.filter((q) => q.type === group.type && q.answer);
        if (!items.length) continue;
        ensure(50);
        y += 2;
        label(group.label, MARGIN, y, { size: 7, color: ACCENT, spacing: 2.2 });
        y += 14;
        for (const item of items) {
          const n = bankNumber(item);
          const aW = contentW - 28;
          let answer = item.answer;
          if (item.type === 'multiple_choice' && item.options.length) {
            const idx = item.options.findIndex((o) => o.toLowerCase() === answer.toLowerCase());
            if (idx >= 0) answer = `(${String.fromCharCode(97 + idx)}) ${item.options[idx]}`;
          }
          const h = textHeight(answer, aW, { size: 10, lineGap: 3 });
          ensure(h + 12);
          const ar = hasArabic(answer);
          if (ar) {
            doc.fillColor(ACCENT).font(FONTS.sansBold).fontSize(8.8)
              .text(`${n}.`, pageW - MARGIN - 14, y, { width: 14, align: 'right', lineBreak: false });
            y = drawText(answer, MARGIN, y, { width: contentW - 22, size: 10, lineGap: 3, color: INK, align: 'right' }) + 5;
          } else {
            doc.fillColor(ACCENT).font(FONTS.sansBold).fontSize(8.8)
              .text(`${n}.`, MARGIN, y, { width: 22, lineBreak: false });
            doc.fillColor(INK).font(FONTS.serif).fontSize(10)
              .text(answer, MARGIN + 24, y, { width: aW, lineGap: 3 });
            y = doc.y + 5;
          }
        }
        y += 8;
      }
    }

    function keyTermsPage() {
      if (!keyTerms.length) return;
      newPage('body', 'Key terms');
      collected.keyTerms = pageIndex() + 1;
      label('GLOSSARY', MARGIN, y, { size: 7.5, color: GOLD, spacing: 3 });
      doc.fillColor(INK).font(FONTS.serifBold).fontSize(21)
        .text('Key terms to know', MARGIN, y + 14, { width: contentW });
      y = doc.y + 6;
      rule(MARGIN, y, MARGIN + 90, { color: GOLD, width: 1.6 });
      y += 18;

      keyTerms.forEach((t) => {
        const dh = textHeight(t.definition, contentW - 14, { size: 10, lineGap: 3 });
        ensure(dh + 34);
        if (hasArabic(t.term)) {
          doc.fillColor(INK).font('Arabic').fontSize(11)
            .text([...shapeArabic(t.term).split(' ')].reverse().join(' '), MARGIN, y, { width: contentW, align: 'right', lineBreak: false });
          y += 16;
          y = drawText(t.definition, MARGIN, y, { width: contentW, size: 10, lineGap: 3, color: INK, align: 'right' }) + 8;
        } else {
          doc.fillColor(INK).font(FONTS.serifBold).fontSize(11)
            .text(t.term, MARGIN, y, { width: contentW, lineBreak: false });
          y += 16;
          doc.fillColor(INK).font(FONTS.serif).fontSize(10)
            .text(t.definition, MARGIN + 12, y, { width: contentW - 12, lineGap: 3 });
          y = doc.y + 8;
        }
        rule(MARGIN, y - 2, pageW - MARGIN, { width: 0.4 });
        y += 10;
      });
    }

    function colophonPage() {
      newPage('back', 'About this book');
      collected.colophon = pageIndex() + 1;
      const mid = pageH / 2;
      label('AL ANWAR PORTAL', MARGIN, mid - 120, { size: 7.5, color: GOLD, spacing: 3.4, width: contentW, align: 'center' });
      doc.moveTo(pageW / 2 - 28, mid - 100).lineTo(pageW / 2 + 28, mid - 100).lineWidth(1.2).strokeColor(GOLD).stroke();
      doc.fillColor(INK).font(FONTS.serifBold).fontSize(20)
        .text(title, MARGIN + 40, mid - 78, { width: contentW - 80, align: 'center', lineGap: 2 });
      let cy = doc.y + 12;
      doc.fillColor(MUTED).font(FONTS.serifItalic).fontSize(10.5)
        .text('A printable study book written from the lesson material, for studying away from the screen.', MARGIN + 50, cy, { width: contentW - 100, align: 'center', lineGap: 3 });
      cy = doc.y + 18;

      const facts = [
        subject ? `Subject: ${subject}` : '',
        course ? `Lesson: ${course}` : '',
        `${sections.length} chapters · ${practice.length} questions with answers · ${keyTerms.length} key terms`,
        `Generated ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`,
      ].filter(Boolean);
      facts.forEach((f) => {
        doc.fillColor(INK).font(FONTS.sans).fontSize(9)
          .text(f, MARGIN, cy, { width: contentW, align: 'center', lineBreak: false });
        cy += 16;
      });

      rule(MARGIN + 120, pageH - 120, pageW - MARGIN - 120, { width: 0.5 });
      label('STUDY · PRACTISE · PROGRESS', MARGIN, pageH - 106, { size: 6.8, color: MUTED, spacing: 2.6, width: contentW, align: 'center', font: FONTS.sans });
    }

    // ---- running heads + folios --------------------------------------------
    function stampPages() {
      const range = doc.bufferedPageRange();
      const total = range.count;
      const wmPath = fs.existsSync(WATERMARK_PATH) ? WATERMARK_PATH : null;
      const shortTitle = (course || title || 'Study book').slice(0, 58);

      for (let i = 0; i < total; i++) {
        const meta = pageMeta[i] || { kind: 'body', chapter: '' };
        doc.switchToPage(i);
        doc.page.margins.bottom = 0;
        doc.page.margins.top = 0;

        if (meta.kind === 'cover') continue;

        // faint school watermark behind the text of the body pages
        if (wmPath && meta.kind === 'body') {
          const wmSize = pageW * 0.46;
          doc.save().opacity(0.06);
          doc.image(wmPath, (pageW - wmSize) / 2, (pageH - wmSize) / 2, { width: wmSize });
          doc.restore();
        }

        // running head
        if (meta.kind === 'body' || meta.kind === 'contents') {
          const left = meta.kind === 'contents' ? 'CONTENTS' : `${shortTitle}`;
          doc.fillColor(MUTED).font(FONTS.sans).fontSize(6.8)
            .text(left.toUpperCase(), MARGIN, HEAD_Y, { width: contentW * 0.6, characterSpacing: 1.1, lineBreak: false });
          const right = meta.chapter ? meta.chapter.slice(0, 52) : '';
          if (right) {
            doc.fillColor(GOLD).font(FONTS.sansBold).fontSize(6.8)
              .text(right.toUpperCase(), MARGIN, HEAD_Y, { width: contentW, align: 'right', characterSpacing: 0.8, lineBreak: false });
          }
          rule(MARGIN, HEAD_Y + 9, pageW - MARGIN, { width: 0.4 });
        }

        // folio
        const fy = pageH - 34;
        if (meta.kind !== 'back') {
          rule(MARGIN, fy - 8, pageW - MARGIN, { width: 0.4 });
          if (meta.kind === 'body' && shortTitle) {
            doc.fillColor(MUTED).font(FONTS.sans).fontSize(6.6)
              .text(shortTitle, MARGIN, fy, { width: contentW * 0.7, lineBreak: false, characterSpacing: 0.4 });
          }
          doc.fillColor(INK).font(FONTS.sansBold).fontSize(7.6)
            .text(`${i + 1}`, pageW - MARGIN - 44, fy, { width: 22, align: 'right', lineBreak: false });
          doc.fillColor(MUTED).font(FONTS.sans).fontSize(6.6)
            .text(`/ ${total}`, pageW - MARGIN - 19, fy + 0.6, { width: 19, align: 'left', lineBreak: false });
        }
      }
    }

    // ---- lay out the whole book --------------------------------------------
    try {
      drawCover();
      drawContents();

      let figNo = 0;
      sections.forEach((sec, i) => {
        if (sec.figure && isSupportedFigure(sec.figure)) figNo += 1;
        drawSection(sec, i + 1, figNo);
      });

      questionBankPage();
      answerGuidePage();
      keyTermsPage();
      colophonPage();
      stampPages();

      // PDF bookmarks, so the reader can jump between chapters
      try {
        doc.outline.addItem('Cover');
        sections.forEach((s) => doc.outline.addItem(s.heading.slice(0, 80)));
        if (practice.length) doc.outline.addItem('Question bank');
        if (practice.some((p) => p.answer)) doc.outline.addItem('Answer guide');
        if (keyTerms.length) doc.outline.addItem('Key terms');
      } catch { /* bookmarks are a bonus, never a failure */ }
    } catch (err) {
      if (stream) reject(err); else throw err;
      return;
    }

    doc.end();
    if (!outPath) resolve({ toc: collected });
  });
}

module.exports = { buildPdf };
