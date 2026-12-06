import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

/**
 * Renders one page into a canvas the first time it scrolls near view.
 * Used by the sidebar thumbnails and the print preview.
 */
export function usePageCanvas<T extends HTMLElement>(
  doc: PDFDocumentProxy,
  n: number,
  rotation: number,
  cssWidth: number,
  rootSelector: string,
) {
  const ref = useRef<T>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const el = ref.current!;
    let cancelled = false;
    let task: { cancel(): void } | null = null;
    setDone(false);
    const io = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const p = await doc.getPage(n);
        if (cancelled) return;
        const rot = (p.rotate + rotation) % 360;
        const base = p.getViewport({ scale: 1, rotation: rot });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = p.getViewport({ scale: (cssWidth / base.width) * dpr, rotation: rot });
        const c = canvasRef.current;
        if (!c) return;
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        const t = p.render({ canvas: c, viewport: vp, annotationMode: 3 });
        task = t;
        try {
          await t.promise;
          if (!cancelled) setDone(true);
        } catch {
          /* cancelled */
        }
      },
      { root: el.closest(rootSelector), rootMargin: '400px 0px' },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      task?.cancel();
    };
  }, [doc, n, rotation, cssWidth, rootSelector]);

  return { ref, canvasRef, done };
}

/** Height / width of the first page, after rotation. */
export async function firstPageRatio(doc: PDFDocumentProxy, rotation: number) {
  const p = await doc.getPage(1);
  const vp = p.getViewport({ scale: 1, rotation: (p.rotate + rotation) % 360 });
  return vp.height / vp.width;
}
