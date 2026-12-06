import type { PDFDocumentProxy } from 'pdfjs-dist';

let job = 0;

/**
 * Renders the chosen pages to images inside #print-root and opens the system
 * print dialog. Works the same in browsers, Electron and Android WebView.
 */
export async function printDocument(
  doc: PDFDocumentProxy,
  rotation: number,
  pages: number[] = Array.from({ length: doc.numPages }, (_, i) => i + 1),
  onProgress?: (done: number, total: number) => void,
) {
  const root = document.getElementById('print-root')!;
  const id = ++job;
  root.innerHTML = '';
  const urls: string[] = [];
  const DPI_SCALE = 150 / 72;
  const first = await doc.getPage(pages[0] ?? 1);
  const fv = first.getViewport({ scale: 1, rotation: (first.rotate + rotation) % 360 });
  const style = document.createElement('style');
  style.textContent = `@page { size: ${fv.width}pt ${fv.height}pt; margin: 0; }`;
  root.appendChild(style);

  for (const [i, n] of pages.entries()) {
    onProgress?.(i, pages.length);
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: DPI_SCALE, rotation: (page.rotate + rotation) % 360 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // ENABLE_STORAGE prints annotations and form values added in the app.
    await page.render({ canvas, viewport: vp, intent: 'print', annotationMode: 3 }).promise;
    const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const img = document.createElement('img');
    img.src = url;
    const wrap = document.createElement('div');
    wrap.className = 'print-page';
    wrap.appendChild(img);
    root.appendChild(wrap);
    page.cleanup();
  }
  onProgress?.(pages.length, pages.length);
  await Promise.all([...root.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));

  // Keep the pages in the DOM until printing has really finished. Some
  // engines return from window.print() before the job is spooled, so wait for
  // `afterprint` (with a fallback) before cleaning up.
  const cleanup = () => {
    if (id !== job) return; // a newer print job owns #print-root now
    document.body.classList.remove('printing');
    root.innerHTML = '';
    urls.forEach((u) => URL.revokeObjectURL(u));
  };
  document.body.classList.add('printing');
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
  const after = new Promise<void>((resolve) => {
    window.addEventListener('afterprint', () => resolve(), { once: true });
    setTimeout(resolve, 60_000);
  });
  window.print();
  after.then(cleanup);
}

/** "1-3, 5" -> [1, 2, 3, 5]. Returns null when the text is not a valid range. */
export function parsePageRange(text: string, max: number): number[] | null {
  const out = new Set<number>();
  const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  for (const part of parts) {
    const m = /^(\d+)\s*(?:-\s*(\d+))?$/.exec(part);
    if (!m) return null;
    const a = +m[1];
    const b = m[2] ? +m[2] : a;
    if (a < 1 || b < a || b > max) return null;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return [...out].sort((x, y) => x - y);
}

/** [1, 2, 3, 5] -> "1-3, 5" */
export function formatPageRange(pages: number[]): string {
  const s = [...pages].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(i === j ? `${s[i]}` : `${s[i]}-${s[j]}`);
    i = j;
  }
  return out.join(', ');
}
