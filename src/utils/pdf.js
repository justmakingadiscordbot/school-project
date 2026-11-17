// builds a printable study handout PDF (PDFKit).
// Design: a school-paper look — white background, serif headings, numbered
// sections with rules, worked examples, recaps and a glossary. Everything fits
// on white paper so people can print it and study from it.
//
// Arabic support: lessons written in Arabic get proper RTL rendering —
// glyph shaping via arabic-persian-reshaper, a Tahoma font (full Arabic
// coverage), right-aligned wrapped lines drawn in reversed word order.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PDFDocument = require('pdfkit');
const { ArabicShaper } = require('arabic-persian-reshaper');

const INK = '#191510';
const MUTED = '#6b6350';
const ACCENT = '#1d50a2';
const RULE = '#b9b29c'; // hairline
const WASH = '#f6f3ea'; // example box wash

const PAGE_MARGIN = 58;
const WATERMARK_PATH = path.resolve(__dirname, '../..', 'public/assets/logo-watermark.png');
// Arabic-capable font: bundled copy first, then the Windows system Tahoma
const ARABIC_FONT_PATH = [
  path.resolve(__dirname, 'fonts/arabic.ttf'),
  'C:/Windows/Fonts/tahoma.ttf',
].find((p) => fs.existsSync(p));

const hasArabic = (t) => /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(t ?? ''));

// shape Arabic letters into their presentation forms (so Tahoma renders the
// connected forms); Latin/numbers pass through untouched
const shapeArabic = (t) => {
  const s = String(t ?? '');
  if (!hasArabic(s)) return s;
  try { return ArabicShaper.convertArabic(s); } catch { return s; }
};

function buildPdf({ title, sections, meta = {} }, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = `explainer-${crypto.randomBytes(6).toString('hex')}.pdf`;
  const outPath = path.join(outDir, file);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: PAGE_MARGIN, bufferPages: true });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);
    if (fs.existsSync(ARABIC_FONT_PATH)) doc.registerFont('Arabic', ARABIC_FONT_PATH);
    const width = doc.page.width - PAGE_MARGIN * 2;
    let y = 0;

    // ---- RTL text engine ----------------------------------------------------
    // Arabic is logical-order text; PDFKit draws LTR only. We shape the glyphs,
    // then wrap by width in logical order and paint every line right-aligned
    // with its words reversed, so reading right-to-left is correct.
    const rtl = (t) => hasArabic(t);
    const text = (t) => shapeArabic(t);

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

    // paints logical-order shaped text as right-aligned wrapped RTL lines
    function drawText(t, x, y, { width: w, size = 10.5, fontName = 'Arabic', lineGap = 3.5, color = INK, align = 'right' }) {
      const shaped = shapeArabic(t);
      const isRtl = hasArabic(t);
      if (!isRtl) {
        doc.fillColor(color).font(fontName).fontSize(size)
          .text(shaped, x, y, { width: w, lineGap, ...(align === 'justify' ? { align: 'justify' } : {}) });
        return doc.y;
      }
      doc.fillColor(color).font('Arabic').fontSize(size);
      const lines = wrapLines(shaped, w, size, 'Arabic');
      let yy = y;
      for (const line of lines) {
        doc.fillColor(color).font('Arabic').fontSize(size)
          .text([...line].reverse().join(' '), x, yy, { width: w, align: 'right', lineBreak: false });
        yy += size + lineGap;
      }
      return yy;
    }

    // measures the painted height of a (possibly Arabic) text block
    function textHeight(t, w, { size = 10.5, fontName = 'Arabic', lineGap = 3.5 } = {}) {
      const shaped = shapeArabic(t);
      if (!hasArabic(t)) {
        doc.font(fontName).fontSize(size);
        return doc.heightOfString(shaped, { width: w, lineGap });
      }
      const lines = wrapLines(shaped, w, size, 'Arabic');
      return lines.length * (size + lineGap);
    }

    const isArabicDoc = hasArabic(title) || hasArabic(meta.intro) || (sections || []).some((s) => hasArabic(s?.heading) || (s?.paragraphs || []).some((p) => hasArabic(p)));

    const drawFooters = () => {
      const range = doc.bufferedPageRange();
      const wmPath = fs.existsSync(WATERMARK_PATH) ? WATERMARK_PATH : null;
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        // margins are per page — release the bottom margin on THIS page so the
        // footer labels below the content area never trigger an auto page-break
        doc.page.margins.bottom = 0;
        const allowedBottom = doc.page.maxY();
        // semi-transparent AL Anwaar Schools logo watermark, centered on the page
        if (wmPath) {
          const wmSize = doc.page.width * 0.5;
          doc.image(wmPath, (doc.page.width - wmSize) / 2, (doc.page.height - wmSize) / 2, { width: wmSize, height: wmSize });
        }
        const fy = doc.page.height - 36;
        doc.moveTo(PAGE_MARGIN, fy - 10).lineTo(doc.page.width - PAGE_MARGIN, fy - 10)
          .lineWidth(0.75).strokeColor(RULE).stroke();
        const label = (meta.course || title || 'Study notes').slice(0, 70);
        if (hasArabic(label)) {
          doc.fillColor(MUTED).font('Arabic').fontSize(8)
            .text([...shapeArabic(label).split(' ')].reverse().join(' '), PAGE_MARGIN, fy - 4, { lineBreak: false });
        } else {
          doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
            .text(label, PAGE_MARGIN, fy - 4, { lineBreak: false, characterSpacing: 0.4 });
        }
        doc.fillColor(INK).font('Helvetica-Bold').fontSize(7.5)
          .text(`Page ${i - range.start + 1}`, doc.page.width - PAGE_MARGIN - 40, fy - 4, { width: 40, align: 'right', lineBreak: false });
        if (doc.y > allowedBottom) break; // belt & braces: never let footers spawn pages
      }
    };

    doc.on('pageAdded', () => { y = 66; });

    const ensure = (needed) => {
      if (y + needed > doc.page.height - 62) doc.addPage();
    };

    // ---- masthead (page 1 only): study-notes label, date, double rule, title ----
    const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const groupLabel = meta.group ? ` · ${String(meta.group).toUpperCase()}` : '';
    doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(7.5)
      .text(`STUDY NOTES${groupLabel}`, PAGE_MARGIN, 44, { characterSpacing: 2, lineBreak: false });
    doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
      .text(today, doc.page.width - PAGE_MARGIN - 90, 44, { width: 90, align: 'right', lineBreak: false });
    doc.moveTo(PAGE_MARGIN, 58).lineTo(doc.page.width - PAGE_MARGIN, 58).lineWidth(1.5).strokeColor(INK).stroke();
    doc.moveTo(PAGE_MARGIN, 62).lineTo(doc.page.width - PAGE_MARGIN, 62).lineWidth(0.5).strokeColor(RULE).stroke();

    if (isArabicDoc) {
      doc.fillColor(INK).font('Arabic').fontSize(19);
      const tLines = wrapLines(shapeArabic(title), width, 19, 'Arabic');
      let ty = 74;
      for (const line of tLines) {
        doc.fillColor(INK).font('Arabic').fontSize(19)
          .text([...line].reverse().join(' '), PAGE_MARGIN, ty, { width, align: 'right', lineBreak: false });
        ty += 24;
      }
      y = ty + 14;
    } else {
      doc.fillColor(INK).font('Times-Bold').fontSize(20)
        .text(title, PAGE_MARGIN, 74, { width, lineGap: 2 });
      y = doc.y + 18;
    }

    // one italic opening line, like a real worksheet's rubric
    if (meta.intro) {
      if (hasArabic(meta.intro)) {
        y = drawText(meta.intro, PAGE_MARGIN, y, { width, size: 11, fontName: 'Arabic', lineGap: 3, color: MUTED, align: 'right' }) + 14;
      } else {
        doc.fillColor(MUTED).font('Times-Italic').fontSize(10.5)
          .text(String(meta.intro), PAGE_MARGIN, y, { width, lineGap: 2 });
        y = doc.y + 14;
      }
    }

    // ---- numbered sections like a workbook chapter ----
    let n = 0;
    for (const section of sections || []) {
      if (!section || (!section.heading && !(section.paragraphs || []).length && !(section.bullets || []).length)) continue;
      n += 1;
      ensure(120);

      const headingY = y;
      doc.fillColor(ACCENT).font('Times-Bold').fontSize(13)
        .text(`${n}.`, PAGE_MARGIN, headingY, { lineBreak: false });
      if (hasArabic(section.heading)) {
        doc.fillColor(INK).font('Arabic').fontSize(13.5);
        const hLines = wrapLines(shapeArabic(section.heading), width - 22, 13.5, 'Arabic');
        let hy = headingY;
        for (const line of hLines) {
          doc.fillColor(INK).font('Arabic').fontSize(13.5)
            .text([...line].reverse().join(' '), PAGE_MARGIN + 22, hy, { width: width - 22, align: 'right', lineBreak: false });
          hy += 17;
        }
        y = Math.max(hy + 6, headingY + 18);
      } else {
        doc.fillColor(INK).font('Times-Bold').fontSize(13)
          .text(section.heading || '', PAGE_MARGIN + 22, headingY, { width: width - 22 });
        y = Math.max(doc.y + 6, headingY + 18);
      }

      ensure(26);
      doc.moveTo(PAGE_MARGIN, y - 4).lineTo(doc.page.width - PAGE_MARGIN, y - 4)
        .lineWidth(0.75).strokeColor(RULE).stroke();
      y += 10;

      for (const p of section.paragraphs || []) {
        if (!p) continue;
        ensure(48);
        if (hasArabic(p)) {
          y = drawText(p, PAGE_MARGIN, y, { width, size: 11, fontName: 'Arabic', lineGap: 4, color: INK, align: 'right' }) + 7;
        } else {
          doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
            .text(String(p).trim(), PAGE_MARGIN, y, { width, align: 'justify', lineGap: 3.5 });
          y = doc.y + 7;
        }
      }

      for (const b of section.bullets || []) {
        if (!b) continue;
        ensure(40);
        if (hasArabic(b)) {
          doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
            .text('•', doc.page.width - PAGE_MARGIN - 8, y, { lineBreak: false });
          y = drawText(b, PAGE_MARGIN + 8, y, { width: width - 30, size: 11, fontName: 'Arabic', lineGap: 4, color: INK, align: 'right' }) + 5;
        } else {
          doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
            .text('•', PAGE_MARGIN + 8, y, { lineBreak: false });
          doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
            .text(String(b).trim(), PAGE_MARGIN + 22, y, { width: width - 22, lineGap: 3 });
          y = doc.y + 5;
        }
      }

      // worked example in a washed box with a small-caps label
      if (section.example) {
        const exampleText = String(section.example).trim();
        const arEx = hasArabic(exampleText);
        let blockH;
        if (arEx) {
          blockH = textHeight(exampleText, width - 28, { size: 10.5, fontName: 'Arabic', lineGap: 3 });
        } else {
          doc.font('Times-Roman').fontSize(10);
          blockH = doc.heightOfString(exampleText, { width: width - 28, lineGap: 2.5 });
        }
        const boxHeight = blockH + 44;
        ensure(boxHeight + 16);
        const boxTop = y + 4;
        doc.save();
        doc.rect(PAGE_MARGIN, boxTop, width, boxHeight).fill(WASH);
        doc.rect(PAGE_MARGIN, boxTop, width, boxHeight).lineWidth(1).strokeColor(INK).stroke();
        doc.restore();
        doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(7)
          .text('WORKED EXAMPLE', PAGE_MARGIN + 14, boxTop + 12, { characterSpacing: 2, lineBreak: false });
        if (arEx) {
          drawText(exampleText, PAGE_MARGIN + 14, boxTop + 26, { width: width - 28, size: 10.5, fontName: 'Arabic', lineGap: 3, color: INK, align: 'right' });
        } else {
          doc.fillColor(INK).font('Times-Roman').fontSize(10)
            .text(exampleText, PAGE_MARGIN + 14, boxTop + 26, { width: width - 28, lineGap: 2.5 });
        }
        y = boxTop + boxHeight + 14;
      }

      // recap printed at the end of each section
      if (section.recap) {
        ensure(46);
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
          .text('REMEMBER', PAGE_MARGIN + 8, y + 5, { characterSpacing: 2, lineBreak: false });
        if (hasArabic(section.recap)) {
          y = drawText(section.recap, PAGE_MARGIN + 8, y + 16, { width: width - 16, size: 10.5, fontName: 'Arabic', lineGap: 3.5, color: INK, align: 'right' }) + 12;
        } else {
          doc.fillColor(INK).font('Times-Italic').fontSize(10)
            .text(String(section.recap).trim(), PAGE_MARGIN + 8, y + 16, { width: width - 16, lineGap: 2 });
          y = doc.y + 12;
        }
      }

      y += 10;
      ensure(60);
    }

    // ---- glossary: key term on its own line, definition beneath it ----
    const keyTerms = (Array.isArray(meta.keyTerms) ? meta.keyTerms : []).filter((t) => t?.term && t?.definition);
    if (keyTerms.length) {
      ensure(80);
      y += 4;
      doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(7.5)
        .text('KEY TERMS TO KNOW', PAGE_MARGIN, y, { characterSpacing: 2, lineBreak: false });
      doc.moveTo(PAGE_MARGIN, y + 13).lineTo(doc.page.width - PAGE_MARGIN, y + 13)
        .lineWidth(1).strokeColor(INK).stroke();
      y += 26;
      for (const t of keyTerms) {
        ensure(44);
        if (hasArabic(t.term)) {
          doc.fillColor(INK).font('Arabic').fontSize(11.5)
            .text([...shapeArabic(t.term).split(' ')].reverse().join(' '), PAGE_MARGIN, y, { width, align: 'right', lineBreak: false });
          y = doc.y + 4;
          doc.fillColor(INK).font('Arabic').fontSize(10.5);
          y = drawText(t.definition, PAGE_MARGIN, y, { width, size: 10.5, fontName: 'Arabic', lineGap: 3, color: INK, align: 'right' }) + 8;
        } else {
          doc.fillColor(INK).font('Times-Bold').fontSize(10.5)
            .text(String(t.term), PAGE_MARGIN, y, { width });
          y = doc.y + 3;
          doc.fillColor(INK).font('Times-Roman').fontSize(10)
            .text(String(t.definition), PAGE_MARGIN + 14, y, { width: width - 14, lineGap: 2 });
          y = doc.y + 8;
        }
      }
    }

    drawFooters();
    doc.end();
    stream.on('finish', () => resolve({ file, outPath }));
    stream.on('error', reject);
  });
}

module.exports = { buildPdf };
