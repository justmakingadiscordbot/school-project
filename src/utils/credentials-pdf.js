// builds the printable credentials handout: one row per member with their
// full name, login ID and password — the admin prints it and hands it out.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const PDFDocument = require('pdfkit');

function buildCredentialsPdf({ title, rows }, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = `credentials-${crypto.randomBytes(6).toString('hex')}.pdf`;
  const outPath = path.join(outDir, file);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 54, bufferPages: true });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    const left = 54, right = doc.page.width - 54;
    const width = right - left;
    const colName = width * 0.40, colId = width * 0.30, colPw = width - colName - colId;

    doc.fillColor('#17255c').font('Helvetica-Bold').fontSize(7.5)
      .text('SCHOOL PORTAL', left, 44, { characterSpacing: 2 });
    doc.fillColor('#64708c').font('Helvetica')
      .text(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), right - 90, 44, { width: 90, align: 'right' });
    doc.moveTo(left, 58).lineTo(right, 58).lineWidth(1.5).strokeColor('#17255c').stroke();

    doc.fillColor('#17255c').font('Helvetica-Bold').fontSize(18)
      .text(title, left, 72, { width });

    // table header
    let y = 110;
    const rowH = 26;
    doc.rect(left, y, width, rowH).fill('#17255c');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5);
    doc.text('FULL NAME', left + 10, y + 8, { width: colName - 10 });
    doc.text('USER ID', left + colName + 10, y + 8, { width: colId - 10 });
    doc.text('PASSWORD', left + colName + colId + 10, y + 8, { width: colPw - 10 });

    y += rowH;
    rows.forEach((r, i) => {
      if (y + rowH > doc.page.height - 60) {
        drawFooters();
        doc.addPage();
        y = 54;
        doc.rect(left, y, width, rowH).fill('#17255c');
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5);
        doc.text('FULL NAME', left + 10, y + 8, { width: colName - 10 });
        doc.text('USER ID', left + colName + 10, y + 8, { width: colId - 10 });
        doc.text('PASSWORD', left + colName + colId + 10, y + 8, { width: colPw - 10 });
        y += rowH;
      }
      if (i % 2 === 0) doc.rect(left, y, width, rowH).fill('#f2f6fd');
      doc.fillColor('#1b2745').font('Helvetica').fontSize(10.5);
      doc.text(r.name, left + 10, y + 8, { width: colName - 10, ellipsis: true });
      doc.font('Helvetica-Bold').text(r.loginId, left + colName + 10, y + 8, { width: colId - 10 });
      doc.font('Helvetica-Bold').text(r.password, left + colName + colId + 10, y + 8, { width: colPw - 10 });
      doc.rect(left, y + rowH, width, 0.75).strokeColor('#c6cde0').lineWidth(0.75).stroke();
      y += rowH;
    });

    doc.fillColor('#64708c').font('Helvetica').fontSize(8.5)
      .text('Cut along the rows and hand every member their user ID and password. They log in on the portal and can change nothing — keep this sheet safe.', left, y + 12, { width });

    function drawFooters() {
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0;
        doc.fillColor('#64708c').font('Helvetica').fontSize(7.5)
          .text('School Portal — member credentials', left, doc.page.height - 36, { lineBreak: false });
      }
    }
    drawFooters();

    doc.end();
    stream.on('finish', () => resolve({ file, outPath }));
    stream.on('error', reject);
  });
}

module.exports = { buildCredentialsPdf };
