// Reads a PDF page-by-page. The Teacher Zone accepts very large books (up to
// 5,000 pages), but the teacher must name the exact lesson / page range, so we
// only extract that slice for the AI summary.
//
// Most school books are scans, so a page with little or no text layer is
// rendered to an image and read with Tesseract OCR (English + Arabic). OCR is
// deliberately bounded: it only runs on the selected range, only on pages that
// actually need it, and the request is rejected with a clear message when the
// range is too broad to read in one go.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ApiError = require('./ApiError');

// A page with fewer than this many text-layer characters is treated as an
// image-only (scanned) page.
const MIN_TEXT_CHARS = 40;
// OCR is slow and pins the CPU, so cap how many scanned pages one request may
// read. One request must never make the host PC unusable for the whole school.
const MAX_OCR_PAGES = 15;
// Rendering scale for OCR (2x gives Tesseract enough resolution).
const OCR_RENDER_SCALE = 2;
// Never feed more than this much OCR text to the AI.
const MAX_OCR_CHARS = 90000;

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

let canvasPromise = null;
function loadCanvas() {
  if (!canvasPromise) canvasPromise = import('@napi-rs/canvas');
  return canvasPromise;
}

// Tesseract needs every language file in one folder, but the npm data packages
// ship them separately. Copy the bundled files into a shared temp folder once
// per process so "eng+ara" can load.
let tessdataDir = null;
function ensureTessdata() {
  if (tessdataDir) return tessdataDir;
  const dir = path.join(os.tmpdir(), 'al-anwar-tessdata');
  fs.mkdirSync(dir, { recursive: true });
  const files = [
    ['@tesseract.js-data/eng', 'eng.traineddata.gz'],
    ['@tesseract.js-data/ara', 'ara.traineddata.gz'],
  ];
  for (const [pkg, name] of files) {
    const target = path.join(dir, name);
    if (fs.existsSync(target) && fs.statSync(target).size > 0) continue;
    const pkgDir = path.dirname(require.resolve(pkg));
    const source = path.join(pkgDir, '4.0.0_best_int', name);
    fs.copyFileSync(source, target);
  }
  tessdataDir = dir;
  return dir;
}

function cleanText(raw) {
  return String(raw || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Render the given pages of an open pdfjs document and read them with OCR.
 * One Tesseract worker is created for the whole request and always terminated
 * afterwards.
 * @param {object} document open pdfjs document
 * @param {number[]} pageNumbers
 * @returns {Promise<Map<number, string>>}
 */
async function ocrPages(document, pageNumbers) {
  const { createCanvas } = await loadCanvas();
  const { createWorker } = require('tesseract.js');
  const langPath = ensureTessdata();

  let worker = null;
  const found = new Map();
  try {
    worker = await createWorker('eng+ara', 1, {
      langPath,
      gzip: true,
      cachePath: langPath,
    });
    for (const pageNumber of pageNumbers) {
      const page = await document.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      // Keep very large pages from eating memory, but stay sharp enough for OCR.
      const scale = Math.min(OCR_RENDER_SCALE, 3000 / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale: Math.max(1, scale) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport, background: '#ffffff' }).promise;
      const image = canvas.toBuffer('image/png');
      const { data } = await worker.recognize(image);
      const pageText = cleanText(data?.text);
      if (pageText) found.set(pageNumber, pageText);
      // free the rendered raster before the next page (scans are big)
      canvas.width = 1;
      canvas.height = 1;
      if (typeof page.cleanup === 'function') await page.cleanup();
      // breathe between scanned pages so the site stays responsive
      await new Promise((resolve) => setImmediate(resolve));
    }
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
  return found;
}

/**
 * @param {Buffer} buffer
 * @param {{ pageFrom?: number, pageTo?: number, maxChars?: number, maxPages?: number }} opts
 * @returns {Promise<{ pageCount:number, pageFrom:number, pageTo:number, pages:Array,
 *   text:string, truncated:boolean, ocrUsed:boolean, ocrPages:number[] }>}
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

    // Pass 1: read the text layer for every page in the selected range.
    const extracted = new Map();
    const scanned = [];
    for (let p = from; p <= to; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const pageText = cleanText(
        content.items
          .map((item) => (item.str || '') + (item.hasEOL ? '\n' : ' '))
          .join('')
      );
      extracted.set(p, pageText);
      if (pageText.length < MIN_TEXT_CHARS) scanned.push(p);
      // release the page's parsed objects right away — a 60-page range otherwise
      // keeps every page in memory at once
      if (typeof page.cleanup === 'function') await page.cleanup();
      // let the HTTP server answer other visitors between pages: pdfjs parsing is
      // CPU-heavy and must never freeze the whole portal for a minute
      if (p % 2 === 0) await new Promise((resolve) => setImmediate(resolve));
    }

    // Pass 2: OCR only the image-only pages, within the safety caps.
    let ocrFound = new Map();
    if (scanned.length) {
      if (scanned.length > MAX_OCR_PAGES) {
        throw new ApiError(
          422,
          `This PDF is mostly scanned images. OCR can read up to ${MAX_OCR_PAGES} pages at a time — ` +
            `narrow the page range (you selected ${scanned.length} scanned pages) and try again.`
        );
      }
      ocrFound = await ocrPages(doc, scanned);
    }

    // Merge, rebuild the text and apply the character limit.
    const pages = [];
    let text = '';
    let truncated = false;
    const usedOcr = [];
    let ocrChars = 0;
    for (let p = from; p <= to; p++) {
      let pageText = extracted.get(p) || '';
      // Keep OCR text when it reads more than the (tiny) text layer.
      if (ocrFound.has(p) && ocrFound.get(p).length >= pageText.length) {
        pageText = ocrFound.get(p);
        usedOcr.push(p);
        ocrChars += pageText.length;
      }
      if (pageText) pages.push({ page: p, text: pageText, ...(usedOcr.includes(p) ? { ocr: true } : {}) });
      text += `\n\n[Page ${p}]\n${pageText}`;
      if (text.length >= maxChars || (ocrChars >= MAX_OCR_CHARS && p < to)) {
        text = text.slice(0, maxChars);
        truncated = true;
        break;
      }
    }

    return {
      pageCount,
      pageFrom: from,
      pageTo: to,
      pages,
      text: text.trim(),
      truncated,
      ocrUsed: usedOcr.length > 0,
      ocrPages: usedOcr,
    };
  } finally {
    await doc.destroy().catch(() => {});
  }
}

module.exports = { readPdf };
