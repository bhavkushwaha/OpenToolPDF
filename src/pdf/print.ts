import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * Renders every page to an image inside #print-root and opens the system
 * print dialog. Works the same in browsers, Electron and Android WebView.
 */
export async function printDocument(doc: PDFDocumentProxy, rotation: number) {
  const root = document.getElementById('print-root')!;
  root.innerHTML = '';
  const urls: string[] = [];
  const DPI_SCALE = 150 / 72;
  const first = await doc.getPage(1);
  const fv = first.getViewport({ scale: 1, rotation: (first.rotate + rotation) % 360 });
  const style = document.createElement('style');
  style.textContent = `@page { size: ${fv.width}pt ${fv.height}pt; margin: 0; }`;
  root.appendChild(style);

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: DPI_SCALE, rotation: (page.rotate + rotation) % 360 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport: vp, intent: 'print' }).promise;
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
  await Promise.all([...root.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
  document.body.classList.add('printing');
  await new Promise((r) => setTimeout(r, 50));
  window.print();
  document.body.classList.remove('printing');
  root.innerHTML = '';
  urls.forEach((u) => URL.revokeObjectURL(u));
}
