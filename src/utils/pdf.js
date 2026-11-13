// builds a printable study handout PDF (PDFKit).
// Design: a school-paper look — white background, serif headings, numbered
// sections with rules, worked examples, recaps and a glossary. Everything fits
// on white paper so people can print it and study from it.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PDFDocument = require('pdfkit');

const INK = '#191510';
const MUTED = '#6b6350';
const ACCENT = '#1d50a2';
const RULE = '#b9b29c'; // hairline
const WASH = '#f6f3ea'; // example box wash

const PAGE_MARGIN = 58;
const WATERMARK_PATH = path.resolve(__dirname, '../..', 'new app icon.jpeg');

function buildPdf({ title, sections, meta = {} }, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = `explainer-${crypto.randomBytes(6).toString('hex')}.pdf`;
  const outPath = path.join(outDir, file);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: PAGE_MARGIN, bufferPages: true });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);
    const width = doc.page.width - PAGE_MARGIN * 2;
    let y = 0;

    // footers for every page are drawn once, right before the document closes.
    // the bottom margin is released while stamping so the footer labels below
    // the content area never trigger PDFKit's auto page-break.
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
          const wmSize = doc.page.width * 0.55;
          doc.save();
          doc.opacity(0.15);
          doc.blendMode('Multiply');
          doc.image(wmPath, (doc.page.width - wmSize) / 2, (doc.page.height - wmSize) / 2, { width: wmSize, height: wmSize });
          doc.restore();
        }
        const fy = doc.page.height - 36;
        doc.moveTo(PAGE_MARGIN, fy - 10).lineTo(doc.page.width - PAGE_MARGIN, fy - 10)
          .lineWidth(0.75).strokeColor(RULE).stroke();
        const label = (meta.course || title || 'Study notes').slice(0, 70);
        doc.fillColor(MUTED).font('Helvetica').fontSize(7.5)
          .text(label, PAGE_MARGIN, fy - 4, { lineBreak: false, characterSpacing: 0.4 });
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

    doc.fillColor(INK).font('Times-Bold').fontSize(20)
      .text(title, PAGE_MARGIN, 74, { width, lineGap: 2 });
    y = doc.y + 18;

    // one italic opening line, like a real worksheet's rubric
    if (meta.intro) {
      doc.fillColor(MUTED).font('Times-Italic').fontSize(10.5)
        .text(String(meta.intro), PAGE_MARGIN, y, { width, lineGap: 2 });
      y = doc.y + 14;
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
      doc.fillColor(INK).font('Times-Bold').fontSize(13)
        .text(section.heading || '', PAGE_MARGIN + 22, headingY, { width: width - 22 });
      y = Math.max(doc.y + 6, headingY + 18);

      ensure(26);
      doc.moveTo(PAGE_MARGIN, y - 4).lineTo(doc.page.width - PAGE_MARGIN, y - 4)
        .lineWidth(0.75).strokeColor(RULE).stroke();
      y += 10;

      for (const p of section.paragraphs || []) {
        if (!p) continue;
        doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
          .text(String(p).trim(), PAGE_MARGIN, y, { width, align: 'justify', lineGap: 3.5 });
        y = doc.y + 7;
        ensure(48);
      }

      for (const b of section.bullets || []) {
        if (!b) continue;
        ensure(32);
        doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
          .text('•', PAGE_MARGIN + 8, y, { lineBreak: false });
        doc.fillColor(INK).font('Times-Roman').fontSize(10.5)
          .text(String(b).trim(), PAGE_MARGIN + 22, y, { width: width - 22, lineGap: 3 });
        y = doc.y + 5;
      }

      // worked example in a washed box with a small-caps label
      if (section.example) {
        const exampleText = String(section.example).trim();
        doc.font('Times-Roman').fontSize(10);
        const textHeight = doc.heightOfString(exampleText, { width: width - 28, lineGap: 2.5 });
        const boxHeight = textHeight + 44;
        ensure(boxHeight + 16);
        const boxTop = y + 4;
        doc.save();
        doc.rect(PAGE_MARGIN, boxTop, width, boxHeight).fill(WASH);
        doc.rect(PAGE_MARGIN, boxTop, width, boxHeight).lineWidth(1).strokeColor(INK).stroke();
        doc.restore();
        doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(7)
          .text('WORKED EXAMPLE', PAGE_MARGIN + 14, boxTop + 12, { characterSpacing: 2, lineBreak: false });
        doc.fillColor(INK).font('Times-Roman').fontSize(10)
          .text(exampleText, PAGE_MARGIN + 14, boxTop + 26, { width: width - 28, lineGap: 2.5 });
        y = boxTop + boxHeight + 14;
      }

      // recap printed at the end of each section
      if (section.recap) {
        ensure(46);
        doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(7)
          .text('REMEMBER', PAGE_MARGIN + 8, y + 5, { characterSpacing: 2, lineBreak: false });
        doc.fillColor(INK).font('Times-Italic').fontSize(10)
          .text(String(section.recap).trim(), PAGE_MARGIN + 8, y + 16, { width: width - 16, lineGap: 2 });
        y = doc.y + 12;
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
        doc.fillColor(INK).font('Times-Bold').fontSize(10.5)
          .text(String(t.term), PAGE_MARGIN, y, { width });
        y = doc.y + 3;
        doc.fillColor(INK).font('Times-Roman').fontSize(10)
          .text(String(t.definition), PAGE_MARGIN + 14, y, { width: width - 14, lineGap: 2 });
        y = doc.y + 8;
      }
    }

    drawFooters();
    doc.end();
    stream.on('finish', () => resolve({ file, outPath }));
    stream.on('error', reject);
  });
}

module.exports = { buildPdf };
