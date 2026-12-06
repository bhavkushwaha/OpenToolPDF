import { useEffect, useRef } from 'react';
import { useViewer, type ViewerApi, type ViewerState } from '../pdf/useViewer';
import type { OpenedFile } from '../platform';

export interface TabReport {
  state: ViewerState;
  api: ViewerApi;
  container: HTMLDivElement | null;
}

interface Props {
  id: string;
  file: OpenedFile;
  active: boolean;
  /** Called whenever this tab's viewer state changes. */
  onReport(id: string, report: TabReport): void;
  /** Called when the file could not be opened (error or cancelled password). */
  onFail(id: string, error: string | null): void;
}

/**
 * One open document. Every tab keeps its own PDF.js viewer, so switching tabs
 * keeps each document's page, zoom and scroll position. Inactive tabs stay
 * laid out but invisible, which preserves their scroll position.
 */
export function DocumentView({ id, file, active, onReport, onFail }: Props) {
  const { state, containerRef, viewerDivRef, open, close, api } = useViewer();
  const started = useRef(false);

  useEffect(() => {
    open(file.name, file.data);
    return () => close();
  }, [file, open, close]);

  useEffect(() => {
    if (state.loading) started.current = true;
    onReport(id, { state, api, container: containerRef.current });
    if (started.current && !state.loading && !state.doc && !state.password) {
      started.current = false;
      onFail(id, state.error);
    }
    // `api` is rebuilt every render but only reads refs, so any copy works.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, id, onReport, onFail]);

  // Ctrl + wheel zooms around the pointer; pinch on trackpads too.
  const apiRef = useRef(api);
  apiRef.current = api;
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let acc = 0;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      acc += -e.deltaY;
      const steps = Math.trunc(acc / 60);
      if (!steps) return;
      acc -= steps * 60;
      apiRef.current.zoomSteps(steps, [e.clientX, e.clientY]);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [containerRef]);

  return (
    <div
      ref={containerRef}
      className={`viewer-container ${active ? '' : 'inactive'}`}
      tabIndex={-1}
      aria-hidden={!active}
    >
      <div ref={viewerDivRef} className="pdfViewer" />
    </div>
  );
}
