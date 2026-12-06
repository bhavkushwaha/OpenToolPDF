/**
 * Text recognition (OCR) for scanned PDFs, on the device.
 *
 * Each page is rendered to a picture and read by Tesseract (tesseract.js,
 * WebAssembly). The words it finds are written back onto the page as
 * invisible text, exactly over the printed words, so the page looks the same
 * but text can be searched, selected and copied. The engine and the English
 * language data ship with the app (public/ocr), so nothing is uploaded.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { lib, loadPdf, type Source } from './organize';

const ocrUrl = (file = '') => new URL(`./ocr/${file}`, document.baseURI).href;

/** Characters a page needs before we treat it as already having text. */
const TEXT_THRESHOLD = 16;

async function textLength(doc: PDFDocumentProxy, n: number) {
  const page = await doc.getPage(n);
  const content = await page.getTextContent();
  return content.items.reduce((sum, i) => sum + ('str' in i ? i.str.trim().length : 0), 0);
}

/** Looks at the first pages: true when they hold no text, as in a scan. */
export async function looksScanned(doc: PDFDocumentProxy): Promise<boolean> {
  const n = Math.min(3, doc.numPages);
  for (let i = 1; i <= n; i++) if ((await textLength(doc, i)) >= TEXT_THRESHOLD) return false;
  return true;
}

/** Page numbers (1-based) that have no text yet. */
export async function pagesWithoutText(doc: PDFDocumentProxy): Promise<number[]> {
  const out: number[] = [];
  for (let i = 1; i <= doc.numPages; i++) if ((await textLength(doc, i)) < TEXT_THRESHOLD) out.push(i);
  return out;
}

export interface OcrProgress {
  /** 1-based position in the list of pages being read. */
  index: number;
  total: number;
  page: number;
  /** 0 to 1 within the current page. */
  progress: number;
  stage: 'loading' | 'reading' | 'writing';
}

export interface OcrJob {
  cancelled: boolean;
  /** Set while running: stops the engine straight away. */
  stop?(): void;
}

type Word = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number } };
type Line = { words: Word[]; bbox: Word['bbox']; baseline: { x0: number; y0: number; x1: number; y1: number } };

/**
 * Adds a searchable text layer to the given pages and returns the new file.
 * `doc` is the open document (used to render pages), `source` its bytes.
 */
export async function makeSearchable(
  doc: PDFDocumentProxy,
  source: Source,
  pages: number[],
  onProgress: (p: OcrProgress) => void,
  job: OcrJob = { cancelled: false },
): Promise<{ bytes: Uint8Array; words: number }> {
  const { createWorker } = await import('tesseract.js');
  let current: Omit<OcrProgress, 'progress' | 'stage'> = { index: 0, total: pages.length, page: pages[0] ?? 1 };
  onProgress({ ...current, progress: 0, stage: 'loading' });
  const worker = await createWorker('eng', 1, {
    workerPath: ocrUrl('worker.min.js'),
    corePath: ocrUrl(),
    langPath: ocrUrl(),
    gzip: true,
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress({ ...current, progress: m.progress, stage: 'reading' });
    },
  });
  job.stop = () => {
    job.cancelled = true;
    void worker.terminate().catch(() => {});
  };
  try {
    if (job.cancelled) throw new Error('cancelled');
    await worker.setParameters({ user_defined_dpi: '300' });
    const pdf = await lib();
    const { TextRenderingMode, beginText, endText, moveText, setFontAndSize, setTextRenderingMode, setCharacterSqueeze, setTextMatrix, showText } =
      pdf;
    const out = await loadPdf(source);
    const font = await out.embedFont(pdf.StandardFonts.Helvetica);
    const known = new Set(font.getCharacterSet());
    const clean = (s: string) => Array.from(s, (c) => (known.has(c.codePointAt(0)!) ? c : '?')).join('');
    let words = 0;

    for (const [i, n] of pages.entries()) {
      if (job.cancelled) throw new Error('cancelled');
      current = { index: i + 1, total: pages.length, page: n };
      onProgress({ ...current, progress: 0, stage: 'reading' });

      // Render at about 300 dpi, the resolution Tesseract reads best,
      // within a size phones can handle.
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(300 / 72, 4200 / Math.max(base.width, base.height));
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: g, viewport: vp }).promise;
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      canvas.width = canvas.height = 0;
      if (job.cancelled) throw new Error('cancelled');
      onProgress({ ...current, progress: 1, stage: 'writing' });

      const lines: Line[] = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines as unknown as Line[]));
      if (!lines.length) continue;
      const target = out.getPage(n - 1);
      const key = target.node.newFontDictionary(font.name, font.ref);
      const toPdf = (x: number, y: number) => vp.convertToPdfPoint(x, y) as [number, number];
      const ops = [beginText(), setTextRenderingMode(TextRenderingMode.Invisible)];
      for (const line of lines) {
        const bl = line.baseline;
        const slope = bl.x1 !== bl.x0 ? (bl.y1 - bl.y0) / (bl.x1 - bl.x0) : 0;
        const baseAt = (x: number) => bl.y0 + slope * (x - bl.x0);
        const ws = line.words.map((w) => ({ ...w, text: clean(w.text.trim()) })).filter((w) => w.text);
        if (!ws.length) continue;
        // One text line per OCR line, along its baseline (scans are often a
        // little skewed). Helvetica capitals are about 0.72 of the font size.
        const x0 = ws[0].bbox.x0;
        const x1 = ws[ws.length - 1].bbox.x1;
        const [ax, ay] = toPdf(x0, baseAt(x0));
        const [bx, by] = toPdf(x1, baseAt(x1));
        const [ux, uy] = toPdf(x0, baseAt(x0) - Math.max(1, (baseAt(line.bbox.x0) - line.bbox.y0) / 0.72));
        const length = Math.hypot(bx - ax, by - ay);
        const size = Math.hypot(ux - ax, uy - ay);
        if (length < 0.5 || size < 0.5) continue;
        let cos = (bx - ax) / length;
        let sin = (by - ay) / length;
        // Slightly skewed scans: keep the text level. Viewers (PDF.js included)
        // split barely-tilted text into separate lines, which breaks search.
        let [ox, oy] = [ax, ay];
        const angle = Math.atan2(sin, cos);
        for (const right of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          if (Math.abs(angle - right) < (2 * Math.PI) / 180) {
            [cos, sin] = [Math.round(Math.cos(right)), Math.round(Math.sin(right))];
            // Centre the level line on the tilted one.
            const mid = [(ax + bx) / 2, (ay + by) / 2];
            const half = length / 2;
            [ox, oy] = [mid[0] - cos * half, mid[1] - sin * half];
          }
        }
        // Distance of a scan x position from the line start, along the line.
        const along = (x: number) => {
          const [px, py] = toPdf(x, baseAt(x));
          return (px - ox) * cos + (py - oy) * sin;
        };
        ops.push(setFontAndSize(key, size), setTextMatrix(cos, sin, -sin, cos, ox, oy));
        let at = 0;
        for (const [k, w] of ws.entries()) {
          const next = ws[k + 1];
          // Each word and the space after it stretch to where the next word
          // starts, so the invisible text lines up with the printed words and
          // copied or searched text keeps its spaces.
          const text = next ? `${w.text} ` : w.text;
          const start = along(w.bbox.x0);
          const width = (next ? along(next.bbox.x0) : along(w.bbox.x1)) - start;
          const natural = font.widthOfTextAtSize(text, size);
          if (width <= 0 || natural <= 0) continue;
          ops.push(moveText(start - at, 0), setCharacterSqueeze((width / natural) * 100), showText(font.encodeText(text)));
          at = start;
          words++;
        }
      }
      ops.push(endText());
      target.pushOperators(...ops);
    }
    return { bytes: await out.save({ useObjectStreams: true }), words };
  } finally {
    await worker.terminate().catch(() => {});
  }
}
