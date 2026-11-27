// Reads the text layer of a PDF page-by-page. The Teacher Zone accepts very
// large books (up to 5,000 pages), but the teacher must name the exact lesson /
// page range, so we only extract that slice for the AI summary.
const ApiError = require('./ApiError');

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

/**
 * @param {Buffer} buffer
 * @param {{ pageFrom?: number, pageTo?: number, maxChars?: number, maxPages?: number }} opts
 * @returns {Promise<{ pageCount:number, pageFrom:number, pageTo:number, pages:Array, text:string, truncated:boolean }>}
 */
async function readPdf(buffer, { pageFrom = 1, pageTo = null, maxChars = 420000, maxPages = 5000 } = {}) {
  if (!buffer || !buffer.length) throw new ApiError(400, 'The PDF file is empty');

  const pdfjs = await loadPdfjs();
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      isEvalSupported: false,
      disableFontFace: true,
    }).promise;
  } catch {
    throw new ApiError(400, 'That PDF could not be opened — make sure it is a valid, unlocked PDF');
  }

  try {
    const pageCount = doc.numPages;
    if (pageCount > maxPages) {
      throw new ApiError(400, `This PDF has ${pageCount.toLocaleString()} pages — the limit is ${maxPages.toLocaleString()}`);
    }

    const from = Math.max(1, Number(pageFrom) || 1);
    const to = Math.min(pageCount, Number(pageTo) || pageCount);
    if (from > to) throw new ApiError(400, 'The page range is backwards — check "from" and "to"');

    const pages = [];
    let text = '';
    for (let p = from; p <= to; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => (item.str || '') + (item.hasEOL ? '\n' : ' '))
        .join('')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (pageText) pages.push({ page: p, text: pageText });
      text += `\n\n[Page ${p}]\n${pageText}`;
      if (text.length >= maxChars) {
        text = text.slice(0, maxChars);
        break;
      }
    }

    return {
      pageCount,
      pageFrom: from,
      pageTo: to,
      pages,
      text: text.trim(),
      truncated: text.length >= maxChars,
    };
  } finally {
    await doc.destroy().catch(() => {});
  }
}

module.exports = { readPdf };
