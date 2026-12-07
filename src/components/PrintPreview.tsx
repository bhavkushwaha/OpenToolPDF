import { useDialog } from '../lib/useDialog';
import { useEffect, useMemo, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, Printer, X } from 'lucide-react';
import { firstPageRatio, usePageCanvas } from '../pdf/usePageCanvas';
import { formatPageRange, parsePageRange, printDocument } from '../pdf/print';

type Mode = 'all' | 'current' | 'custom';

interface Props {
  doc: PDFDocumentProxy;
  fileName: string;
  page: number;
  rotation: number;
  onClose(): void;
}

/**
 * In-app print preview. The desktop shell needs it because the operating
 * system's print dialog cannot preview Electron windows; it also lets people
 * pick exactly which pages to print.
 */
export function PrintPreview({ doc, fileName, page, rotation, onClose }: Props) {
  const dialog = useDialog<HTMLDivElement>();
  const total = doc.numPages;
  const [mode, setMode] = useState<Mode>('all');
  const [rangeText, setRangeText] = useState(`1-${total}`);
  const [ratio, setRatio] = useState(1.414);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    firstPageRatio(doc, rotation).then(setRatio);
  }, [doc, rotation]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const parsed = useMemo(() => parsePageRange(rangeText, total), [rangeText, total]);
  const selected = useMemo<number[]>(() => {
    if (mode === 'all') return Array.from({ length: total }, (_, i) => i + 1);
    if (mode === 'current') return [page];
    return parsed ?? [];
  }, [mode, page, parsed, total]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const invalid = mode === 'custom' && !parsed;

  const toggle = (n: number) => {
    const next = new Set(selected);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    setMode('custom');
    setRangeText(formatPageRange([...next]));
  };

  const print = async () => {
    if (!selected.length) return;
    setBusy({ done: 0, total: selected.length });
    try {
      await printDocument(doc, rotation, selected, (done, t) => setBusy({ done, total: t }));
    } finally {
      setBusy(null);
      onClose();
    }
  };

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} className="modal print-modal" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Print preview">
        <div className="print-pages" data-print-scroll>
          {Array.from({ length: total }, (_, i) => (
            <PreviewPage key={i} doc={doc} n={i + 1} ratio={ratio} rotation={rotation} on={selectedSet.has(i + 1)} onToggle={() => toggle(i + 1)} />
          ))}
        </div>
        <aside className="print-side">
          <div className="modal-head">
            <h2>Print</h2>
            <button className="icon-btn sm" onClick={onClose} aria-label="Close" disabled={!!busy}>
              <X size={16} />
            </button>
          </div>
          <p className="print-file" title={fileName}>
            {fileName}
          </p>

          <fieldset className="print-field" disabled={!!busy}>
            <legend>Pages</legend>
            <label className="radio">
              <input type="radio" name="pages" checked={mode === 'all'} onChange={() => (setMode('all'), setRangeText(`1-${total}`))} />
              <span>All pages</span>
              <em>{total}</em>
            </label>
            <label className="radio">
              <input type="radio" name="pages" checked={mode === 'current'} onChange={() => (setMode('current'), setRangeText(String(page)))} />
              <span>Current page</span>
              <em>{page}</em>
            </label>
            <label className="radio">
              <input type="radio" name="pages" checked={mode === 'custom'} onChange={() => setMode('custom')} />
              <span>Custom</span>
            </label>
            <input
              className={`range-input ${invalid ? 'bad' : ''}`}
              value={rangeText}
              onFocus={() => setMode('custom')}
              onChange={(e) => {
                setMode('custom');
                setRangeText(e.target.value);
              }}
              placeholder="e.g. 1-3, 5"
              aria-label="Page range"
              aria-invalid={invalid}
            />
            <small className={invalid ? 'err' : ''}>{invalid ? `Use page numbers from 1 to ${total}, like 1-3, 5` : 'Tip: click pages on the left to add or remove them'}</small>
          </fieldset>

          <div className="print-summary">
            <b>{selected.length}</b> of {total} {total === 1 ? 'page' : 'pages'} will print
          </div>

          <div className="print-actions">
            {busy ? (
              <div className="print-progress" role="status">
                <div className="bar">
                  <span style={{ width: `${(busy.done / Math.max(1, busy.total)) * 100}%` }} />
                </div>
                Preparing page {Math.min(busy.done + 1, busy.total)} of {busy.total}…
              </div>
            ) : (
              <>
                <button className="btn ghost" onClick={onClose}>
                  Cancel
                </button>
                <button className="btn primary" onClick={print} disabled={!selected.length || invalid}>
                  <Printer size={16} /> Print
                </button>
              </>
            )}
          </div>
          <p className="print-note">Your printer, copies and paper size are chosen in the next step.</p>
        </aside>
      </div>
    </div>
  );
}

function PreviewPage({ doc, n, ratio, rotation, on, onToggle }: { doc: PDFDocumentProxy; n: number; ratio: number; rotation: number; on: boolean; onToggle(): void }) {
  const { ref, canvasRef, done } = usePageCanvas<HTMLButtonElement>(doc, n, rotation, 180, '[data-print-scroll]');
  return (
    <button ref={ref} className={`pp ${on ? 'on' : ''}`} onClick={onToggle} aria-pressed={on} aria-label={`Page ${n}${on ? ', will print' : ''}`}>
      <span className="pp-frame" style={{ aspectRatio: `1 / ${ratio}` }}>
        <canvas ref={canvasRef} className={done ? 'ready' : ''} />
        <span className="pp-check">{on && <Check size={14} strokeWidth={3} />}</span>
      </span>
      <span className="pp-num">{n}</span>
    </button>
  );
}
