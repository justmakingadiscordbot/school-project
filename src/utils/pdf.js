// pdf.js — builds clean, styled PDF explainer documents with PDFKit.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PDFDocument = require('pdfkit');

const ACCENT = '#0ea5e9';
const TEXT = '#1e293b';

function buildPdf({ title, sections }, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = `explainer-${crypto.randomBytes(6).toString('hex')}.pdf`;
  const outPath = path.join(outDir, file);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 60, size: 'A4' });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    // Header band
    doc.rect(0, 0, doc.page.width, 110).fill('#0b1120');
    doc.fillColor('#38bdf8').fontSize(10).font('Helvetica-Bold')
      .text('SCHOOL PORTAL · AI LESSON EXPLAINER', 60, 34);
    doc.fillColor('#ffffff').fontSize(titleFontSize(title)).text(title, 60, 52, { width: doc.page.width - 120 });
    try { doc.image(path.join(__dirname, '../..', 'public/assets/logo.svg'), doc.page.width - 130, 30, { width: 70 }); } catch { /* logo optional */ }
    doc.moveDown();

    let y = doc.y + 14;

    const ensureSpace = (needed) => {
      if (y + needed > doc.page.height - 60) {
        doc.addPage();
        y = 70;
      }
    };

    for (const section of sections) {
      ensureSpace(80);
      if (section.heading) {
        y += 8;
        doc.fillColor(ACCENT).fontSize(14).font('Helvetica-Bold').text(section.heading, 60, y);
        y = doc.y + 6;
      }
      for (const p of section.paragraphs || []) {
        doc.fillColor(TEXT).fontSize(11).font('Helvetica').text(p, 60, y, { width: doc.page.width - 120, lineGap: 4 });
        y = doc.y + 10;
        ensureSpace(60);
      }
      for (const b of section.bullets || []) {
        doc.fillColor(TEXT).fontSize(11).font('Helvetica').text(`•  ${b}`, 72, y, { width: doc.page.width - 140, lineGap: 3 });
        y = doc.y + 6;
        ensureSpace(60);
      }
      y += 6;
    }

    // Footer note
    ensureSpace(50);
    doc.fillColor('#94a3b8').fontSize(9)
      .text('Generated with Gemini AI from the teacher\'s curriculum material.', 60, doc.page.height - 60);

    doc.end();
    stream.on('finish', () => resolve({ file, outPath }));
    stream.on('error', reject);
  });
}

// Tune the title font size to avoid overflow for long titles
function titleFontSize(title) {
  return String(title).length > 46 ? 14 : 18;
}

module.exports = { buildPdf };
