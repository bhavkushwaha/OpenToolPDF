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

/** PDF.js AnnotationEditorType values for the tools we offer. */
export const Tool = { none: 0, text: 3, highlight: 9, image: 13, draw: 15 } as const;
export type ToolMode = (typeof Tool)[keyof typeof Tool];

/** PDF.js AnnotationEditorParamsType values. */
export const ToolParam = {
  textSize: 11,
  textColor: 12,
  drawColor: 21,
  drawThickness: 22,
  drawOpacity: 23,
  highlightColor: 31,
  highlightThickness: 32,
} as const;

export const HIGHLIGHT_COLORS = 'yellow=#FFFF98,green=#53FFBC,blue=#80EBFF,pink=#FFCBE6,red=#FF4F5F';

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
  /** Active annotation tool (Tool.none when just reading). */
  tool: ToolMode;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  /** Annotations or form changes not saved to a file yet. */
  modified: boolean;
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
  tool: 0,
  canUndo: false,
  canRedo: false,
  hasSelection: false,
  modified: false,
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
  // The layout the reader picked. PDF.js can only switch layouts once the
  // pages of the current document exist, so it is applied on "pagesinit".
  const layoutRef = useRef<Layout>('continuous');
  const pagesReady = useRef(false);
  const pendingFind = useRef<Record<string, unknown> | null>(null);
  // The password the document was opened with, so page tools can open it too.
  const password = useRef<string | undefined>(undefined);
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
      // Turns on PDF.js's annotation editors (highlight, text, drawing, images).
      annotationEditorMode: 0,
      annotationEditorHighlightColors: HIGHLIGHT_COLORS,
    });
    link.setViewer(viewer);

    bus.on('pagesinit', () => {
      pagesReady.current = true;
      const m = LAYOUTS[layoutRef.current];
      viewer.scrollMode = m.scroll;
      viewer.spreadMode = m.spread;
      const r = restore.current;
      restore.current = null;
      viewer.currentScaleValue = r?.scale || (window.innerWidth < 700 ? 'page-width' : 'auto');
      if (r && r.page > 1 && r.page <= viewer.pagesCount) viewer.currentPageNumber = r.page;
      // A search typed while the pages were still being set up runs now. PDF.js
      // reads the page count from the viewer, so an earlier search sees no pages
      // and never finishes.
      const query = pendingFind.current;
      pendingFind.current = null;
      if (query) bus.dispatch('find', query);
    });
    bus.on('pagechanging', (e: { pageNumber: number }) => patch({ page: e.pageNumber }));
    bus.on('scalechanging', (e: { scale: number; presetValue?: string }) =>
      patch({ scale: e.scale, scaleValue: e.presetValue ?? String(e.scale) }),
    );
    bus.on('rotationchanging', (e: { pagesRotation: number }) => patch({ rotation: e.pagesRotation }));
    bus.on('annotationeditormodechanged', (e: { mode: number }) => patch({ tool: (e.mode > 0 ? e.mode : 0) as ToolMode }));
    bus.on('editingstateschanged', (e: { details: { hasSomethingToUndo?: boolean; hasSomethingToRedo?: boolean; hasSelectedEditor?: boolean } }) =>
      patch({ canUndo: !!e.details.hasSomethingToUndo, canRedo: !!e.details.hasSomethingToRedo, hasSelection: !!e.details.hasSelectedEditor }),
    );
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
        let typed: string | undefined;
        loading.onPassword = (update: (pw: string) => void, reason: number) => {
          patch({
            password: {
              incorrect: reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD,
              submit: (pw) => {
                patch({ password: null });
                typed = pw;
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
        password.current = typed;
        restore.current = at ?? null;
        pagesReady.current = false;
        pendingFind.current = null;
        // Typed as null in PDF.js, but these are the hooks its own viewer uses.
        const storage = doc.annotationStorage as unknown as { onSetModified: () => void; onResetModified: () => void };
        storage.onSetModified = () => patch({ modified: true });
        storage.onResetModified = () => patch({ modified: false });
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
          tool: 0,
          canUndo: false,
          canRedo: false,
          hasSelection: false,
          modified: false,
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
    pagesReady.current = false;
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
    /** Zoom by a factor around a point; pages are redrawn sharp once it settles. */
    zoomBy: (factor: number, origin?: [number, number]) =>
      parts.current?.viewer.updateScale({ scaleFactor: factor, origin, drawingDelay: 400 }),
    scale: () => parts.current?.viewer.currentScale ?? 1,
    setScale(value: string) {
      const v = parts.current?.viewer;
      if (v?.pdfDocument) v.currentScaleValue = value;
    },
    setLayout(layout: Layout) {
      layoutRef.current = layout;
      const v = parts.current?.viewer;
      // Before the pages exist, switching would crash PDF.js; "pagesinit" applies it.
      if (v?.pdfDocument && pagesReady.current) {
        const m = LAYOUTS[layout];
        v.scrollMode = m.scroll;
        v.spreadMode = m.spread;
      }
      patch({ layout });
    },
    rotate(delta: number) {
      const v = parts.current?.viewer;
      if (v?.pdfDocument) v.pagesRotation = (v.pagesRotation + delta + 360) % 360;
    },
    find(query: string, opts: FindOptions, type: '' | 'again' = '', previous = false) {
      const event = {
        source: null,
        type,
        query,
        caseSensitive: opts.caseSensitive,
        entireWord: opts.entireWord,
        highlightAll: true,
        findPrevious: previous,
        matchDiacritics: false,
      };
      if (!pagesReady.current) pendingFind.current = { ...event, type: '' };
      else parts.current?.bus.dispatch('find', event);
    },
    closeFind() {
      parts.current?.bus.dispatch('findbarclose', { source: null });
      patch({ matches: { current: 0, total: 0 } });
    },
    goToDest(dest: unknown) {
      parts.current?.link.goToDestination(dest as string);
    },
    bytes: () => bytes.current,
    /** The password the document was opened with, if it has one. */
    password: () => password.current,
    /** The document as a file, including annotations and filled-in forms. */
    async fileBytes(): Promise<Uint8Array | null> {
      const doc = parts.current?.viewer.pdfDocument;
      if (!doc) return bytes.current;
      if (doc.annotationStorage.size === 0) return bytes.current;
      return doc.saveDocument();
    },
    /** Call after the file was written, to clear the "unsaved changes" mark. */
    markSaved() {
      parts.current?.viewer.pdfDocument?.annotationStorage.resetModified();
    },
    setTool(mode: ToolMode) {
      const v = parts.current?.viewer;
      // The image tool asks for a picture straight away instead of waiting
      // for a click on the page.
      if (v?.pdfDocument) v.annotationEditorMode = { mode, isFromKeyboard: mode === Tool.image };
    },
    /** Asks for another picture to place on the current page. */
    addImage() {
      parts.current?.bus.dispatch('switchannotationeditorparams', { source: null, type: 2 /* CREATE */, value: undefined });
    },
    setToolParam(type: number, value: string | number | boolean) {
      parts.current?.bus.dispatch('switchannotationeditorparams', { source: null, type, value });
    },
    editAction(name: 'undo' | 'redo' | 'delete' | 'selectAll') {
      parts.current?.bus.dispatch('editingaction', { source: null, name });
    },
    dismissError: () => patch({ error: null }),
  };

  return { state, containerRef, viewerDivRef, open, close, api };
}

export { initial as emptyViewerState };
export type ViewerApi = ReturnType<typeof useViewer>['api'];
