/**
 * Lazily loads PDF.js and its viewer components. Loading on demand keeps the
 * welcome screen instant; the ~1 MB engine arrives while the user picks a file.
 */
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export type PdfJs = typeof import('pdfjs-dist');
export type PdfViewerLib = typeof import('pdfjs-dist/web/pdf_viewer.mjs');

let loading: Promise<{ pdfjs: PdfJs; viewer: PdfViewerLib }> | null = null;

export function loadEngine() {
  loading ??= (async () => {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    // The viewer module reads `globalThis.pdfjsLib`, so import it second.
    const viewer = await import('pdfjs-dist/web/pdf_viewer.mjs');
    return { pdfjs, viewer };
  })();
  return loading;
}

/** Where the copied PDF.js assets live (see scripts/copy-pdfjs-assets.mjs). */
export function assetUrl(dir: string) {
  return new URL(`./pdfjs/${dir}/`, document.baseURI).href;
}
