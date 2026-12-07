import { useDialog } from '../lib/useDialog';
import { useEffect, useState } from 'react';
import { FileText, X } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { loadEngine } from '../pdf/engine';

interface Props {
  doc: PDFDocumentProxy;
  fileName: string;
  fileSize: number;
  onClose(): void;
}

const PAPER: [string, number, number][] = [
  ['A3', 297, 420],
  ['A4', 210, 297],
  ['A5', 148, 210],
  ['Letter', 215.9, 279.4],
  ['Legal', 215.9, 355.6],
  ['Tabloid', 279.4, 431.8],
];

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function pageSize(wPt: number, hPt: number) {
  const mm = (pt: number) => (pt / 72) * 25.4;
  const [w, h] = [mm(wPt), mm(hPt)];
  const [short, long] = w < h ? [w, h] : [h, w];
  const paper = PAPER.find(([, a, b]) => Math.abs(a - short) < 3 && Math.abs(b - long) < 3)?.[0];
  const orient = w > h ? 'landscape' : 'portrait';
  const inches = `${(wPt / 72).toFixed(2)} × ${(hPt / 72).toFixed(2)} in`;
  return `${Math.round(w)} × ${Math.round(h)} mm (${inches})${paper ? ` · ${paper}, ${orient}` : ''}`;
}

/** Title, author, dates, page size and other details of the open document. */
export function PropertiesDialog({ doc, fileName, fileSize, onClose }: Props) {
  const dialog = useDialog<HTMLDivElement>();
  const [rows, setRows] = useState<[string, string][] | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const { pdfjs } = await loadEngine();
      const [{ info }, page] = await Promise.all([doc.getMetadata(), doc.getPage(1)]);
      const i = (info ?? {}) as Record<string, unknown>;
      const text = (k: string) => (typeof i[k] === 'string' && (i[k] as string).trim()) || '';
      const date = (k: string) => {
        const raw = text(k);
        const d = raw ? pdfjs.PDFDateString.toDateObject(raw) : null;
        return d ? d.toLocaleString() : '';
      };
      const vp = page.getViewport({ scale: 1, rotation: 0 });
      const all: [string, string][] = [
        ['File name', fileName],
        ['File size', formatBytes(fileSize)],
        ['Title', text('Title')],
        ['Author', text('Author')],
        ['Subject', text('Subject')],
        ['Keywords', text('Keywords')],
        ['Created', date('CreationDate')],
        ['Modified', date('ModDate')],
        ['Created with', text('Creator')],
        ['PDF producer', text('Producer')],
        ['PDF version', text('PDFFormatVersion')],
        ['Pages', String(doc.numPages)],
        ['Page size', pageSize(vp.width, vp.height)],
        ['Fast web view', i.IsLinearized ? 'Yes' : 'No'],
      ];
      if (live) setRows(all.filter(([, v]) => v));
    })().catch(() => live && setRows([['File name', fileName]]));
    return () => {
      live = false;
    };
  }, [doc, fileName, fileSize]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="modal wide" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Document properties">
        <div className="modal-head">
          <h2>
            <FileText size={18} /> Document properties
          </h2>
          <button className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {rows ? (
          <dl className="props">
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="muted">Reading document details…</p>
        )}
      </div>
    </div>
  );
}
