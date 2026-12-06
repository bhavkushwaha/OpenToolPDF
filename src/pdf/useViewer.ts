import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { EventBus, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import { assetUrl, loadEngine } from './engine';

export interface PasswordRequest {
  incorrect: boolean;
  submit(password: string): void;
  cancel(): void;
}

/** How pages are laid out: one long scroll, one page at a time, or side by side. */
export type Layout = 'continuous' | 'single' | 'two' | 'book';

// PDF.js ScrollMode / SpreadMode values.
const LAYOUTS: Record<Layout, { scroll: number; spread: number }> = {
  continuous: { scroll: 0, spread: 0 },
  single: { scroll: 3, spread: 0 },
  two: { scroll: 0, spread: 1 },
  book: { scroll: 0, spread: 2 },
};

/** Where to put the reader when a document opens. */
export interface Restore {
  page: number;
  scale: string;
}

export interface FindOptions {
  caseSensitive: boolean;
  entireWord: boolean;
}

export interface ViewerState {
  doc: PDFDocumentProxy | null;
  fileName: string;
  page: number;
  pages: number;
  scale: number;
  scaleValue: string;
  rotation: number;
  loading: boolean;
  progress: number;
  error: string | null;
  password: PasswordRequest | null;
  matches: { current: number; total: number };
  findPending: boolean;
  layout: Layout;
}

const initial: ViewerState = {
  doc: null,
  fileName: '',
  page: 1,
  pages: 0,
  scale: 1,
  scaleValue: 'auto',
  rotation: 0,
  loading: false,
  progress: 0,
  error: null,
  password: null,
  matches: { current: 0, total: 0 },
  findPending: false,
  layout: 'continuous',
};

/**
 * Owns one PDF.js `PDFViewer` (continuous scroll, text layer, links, find) and
 * exposes its state to React plus a small imperative API.
 */
export function useViewer() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerDivRef = useRef<HTMLDivElement>(null);
  const parts = useRef<{
    bus: EventBus;
    viewer: PDFViewer;
    link: PDFLinkService;
    find: PDFFindController;
  } | null>(null);
  const bytes = useRef<Uint8Array | null>(null);
  const task = useRef<{ destroy(): Promise<void> } | null>(null);
  // Bumped by close(), so an open() that finishes afterwards is discarded.
  const generation = useRef(0);
  const restore = useRef<Restore | null>(null);
  const [state, setState] = useState<ViewerState>(initial);
  const patch = useCallback((p: Partial<ViewerState>) => setState((s) => ({ ...s, ...p })), []);

  const ensureViewer = useCallback(async () => {
    if (parts.current) return parts.current;
    const { viewer: lib } = await loadEngine();
    const bus = new lib.EventBus();
    const link = new lib.PDFLinkService({ eventBus: bus, externalLinkTarget: lib.LinkTarget.BLANK });
    const find = new lib.PDFFindController({ eventBus: bus, linkService: link });
    const viewer = new lib.PDFViewer({
      container: containerRef.current!,
      viewer: viewerDivRef.current!,
      eventBus: bus,
      linkService: link,
      findController: find,
      imageResourcesPath: assetUrl('images'),
    });
    link.setViewer(viewer);

    bus.on('pagesinit', () => {
      const r = restore.current;
      restore.current = null;
      viewer.currentScaleValue = r?.scale || (window.innerWidth < 700 ? 'page-width' : 'auto');
      if (r && r.page > 1 && r.page <= viewer.pagesCount) viewer.currentPageNumber = r.page;
    });
    bus.on('pagechanging', (e: { pageNumber: number }) => patch({ page: e.pageNumber }));
    bus.on('scalechanging', (e: { scale: number; presetValue?: string }) =>
      patch({ scale: e.scale, scaleValue: e.presetValue ?? String(e.scale) }),
    );
    bus.on('rotationchanging', (e: { pagesRotation: number }) => patch({ rotation: e.pagesRotation }));
    bus.on('updatefindmatchescount', (e: { matchesCount: { current: number; total: number } }) =>
      patch({ matches: e.matchesCount }),
    );
    bus.on('updatefindcontrolstate', (e: { state: number; matchesCount: { current: number; total: number } }) =>
      patch({ matches: e.matchesCount, findPending: e.state === 3 }),
    );
    parts.current = { bus, viewer, link, find };
    return parts.current;
  }, [patch]);

  const open = useCallback(
    async (name: string, data: Uint8Array, at?: Restore) => {
      const gen = generation.current;
      patch({ loading: true, progress: 0, error: null });
      try {
        const { pdfjs } = await loadEngine();
        const p = await ensureViewer();
        // PDF.js transfers the buffer to its worker, so hand it a copy and
        // keep the original for "Save a copy".
        const loading = pdfjs.getDocument({
          data: data.slice(),
          cMapUrl: assetUrl('cmaps'),
          cMapPacked: true,
          standardFontDataUrl: assetUrl('standard_fonts'),
          wasmUrl: assetUrl('wasm'),
          iccUrl: assetUrl('iccs'),
        });
        loading.onPassword = (update: (pw: string) => void, reason: number) => {
          patch({
            password: {
              incorrect: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
              submit: (pw) => {
                patch({ password: null });
                update(pw);
              },
              cancel: () => {
                patch({ password: null, loading: false });
                loading.destroy();
              },
            },
          });
        };
        loading.onProgress = ({ loaded, total }: { loaded: number; total: number }) =>
          total && patch({ progress: loaded / total });
        const doc = await loading.promise;
        if (gen !== generation.current) {
          loading.destroy();
          return;
        }
        const old = task.current;
        task.current = loading;
        bytes.current = data;
        restore.current = at ?? null;
        p.viewer.setDocument(doc);
        p.link.setDocument(doc, null);
        p.find.setDocument(doc);
        patch({
          doc,
          fileName: name,
          pages: doc.numPages,
          page: 1,
          rotation: 0,
          loading: false,
          matches: { current: 0, total: 0 },
        });
        old?.destroy();
      } catch (err) {
        const e = err as Error;
        if (e?.name === 'AbortException' || /destroyed|cancel/i.test(e?.message ?? '')) {
          patch({ loading: false });
          return;
        }
        patch({
          loading: false,
          error: e?.name === 'InvalidPDFException' ? `"${name}" is not a valid PDF file.` : `Could not open "${name}": ${e?.message ?? e}`,
        });
      }
    },
    [ensureViewer, patch],
  );

  const close = useCallback(() => {
    generation.current++;
    const p = parts.current;
    if (p) {
      p.viewer.setDocument(null as unknown as PDFDocumentProxy);
      p.link.setDocument(null, null);
    }
    task.current?.destroy();
    task.current = null;
    bytes.current = null;
    setState(initial);
  }, []);

  // Re-fit on container resize when a preset (fit width / page) is active.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const v = parts.current?.viewer;
      if (v?.pdfDocument && ['page-width', 'page-fit', 'auto'].includes(v.currentScaleValue)) {
        v.currentScaleValue = v.currentScaleValue;
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const api = {
    goTo(page: number) {
      const v = parts.current?.viewer;
      if (v?.pdfDocument) v.currentPageNumber = Math.min(Math.max(1, page), v.pagesCount);
    },
    next: () => parts.current?.viewer.nextPage(),
    prev: () => parts.current?.viewer.previousPage(),
    zoomIn: (origin?: [number, number]) => parts.current?.viewer.increaseScale({ origin }),
    zoomOut: (origin?: [number, number]) => parts.current?.viewer.decreaseScale({ origin }),
    zoomSteps: (steps: number, origin?: [number, number]) => parts.current?.viewer.updateScale({ steps, origin }),
    setScale(value: string) {
      const v = parts.current?.viewer;
      if (v?.pdfDocument) v.currentScaleValue = value;
    },
    setLayout(layout: Layout) {
      const v = parts.current?.viewer;
      if (!v) return;
      const m = LAYOUTS[layout];
      v.scrollMode = m.scroll;
      v.spreadMode = m.spread;
      patch({ layout });
    },
    rotate(delta: number) {
      const v = parts.current?.viewer;
      if (v?.pdfDocument) v.pagesRotation = (v.pagesRotation + delta + 360) % 360;
    },
    find(query: string, opts: FindOptions, type: '' | 'again' = '', previous = false) {
      parts.current?.bus.dispatch('find', {
        source: null,
        type,
        query,
        caseSensitive: opts.caseSensitive,
        entireWord: opts.entireWord,
        highlightAll: true,
        findPrevious: previous,
        matchDiacritics: false,
      });
    },
    closeFind() {
      parts.current?.bus.dispatch('findbarclose', { source: null });
      patch({ matches: { current: 0, total: 0 } });
    },
    goToDest(dest: unknown) {
      parts.current?.link.goToDestination(dest as string);
    },
    bytes: () => bytes.current,
    dismissError: () => patch({ error: null }),
  };

  return { state, containerRef, viewerDivRef, open, close, api };
}

export { initial as emptyViewerState };
export type ViewerApi = ReturnType<typeof useViewer>['api'];
