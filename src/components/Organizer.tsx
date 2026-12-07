import { useDialog } from '../lib/useDialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FilePlus2,
  FileOutput,
  LayoutGrid,
  RotateCcw,
  RotateCw,
  Scissors,
  SquarePlus,
  Trash2,
  X,
} from 'lucide-react';
import { assetUrl, loadEngine } from '../pdf/engine';
import { usePageCanvas } from '../pdf/usePageCanvas';
import { buildPdf, chunk, newItemId, pageSize, type PageItem } from '../pdf/organize';
import { platform, type OpenedFile } from '../platform';

interface Props {
  /** Files to start from: the open document, or several files to merge. */
  files: (OpenedFile & { password?: string })[];
  title: string;
  applyLabel: string;
  onApply(bytes: Uint8Array): void;
  onClose(): void;
}

const THUMB_W = 132;

interface Source {
  name: string;
  data: Uint8Array;
  password?: string;
  doc: PDFDocumentProxy;
  destroy(): void;
}

async function loadSource(file: OpenedFile & { password?: string }): Promise<Source> {
  const { pdfjs } = await loadEngine();
  const task = pdfjs.getDocument({
    data: file.data.slice(),
    password: file.password,
    cMapUrl: assetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts'),
    wasmUrl: assetUrl('wasm'),
  });
  const doc = await task.promise;
  return { name: file.name, data: file.data, password: file.password, doc, destroy: () => void task.destroy() };
}

const baseName = (n: string) => n.replace(/\.pdf$/i, '');

/**
 * Page organiser: reorder pages by dragging, rotate, delete, insert blank
 * pages or pages from other PDFs, extract a selection, or split the file.
 */
export function Organizer({ files, title, applyLabel, onApply, onClose }: Props) {
  const dialog = useDialog<HTMLDivElement>();
  const [sources, setSources] = useState<Source[]>([]);
  const [items, setItems] = useState<PageItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>('Loading pages…');
  const [error, setError] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [splitEvery, setSplitEvery] = useState(1);
  const [showSplit, setShowSplit] = useState(false);
  const anchor = useRef<string | null>(null);
  const loaded = useRef<Source[]>([]);

  // Load the starting files.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const srcs = await Promise.all(files.map(loadSource));
        if (!live) return srcs.forEach((s) => s.destroy());
        loaded.current = srcs;
        setSources(srcs);
        setItems(srcs.flatMap((s, src) => Array.from({ length: s.doc.numPages }, (_, index) => ({ id: newItemId(), src, index, rotate: 0 }))));
        setBusy(null);
      } catch (e) {
        if (live) setError(`Could not read the PDF: ${(e as Error).message}`);
        setBusy(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [files]);
  useEffect(() => () => loaded.current.forEach((s) => s.destroy()), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.closest?.('input')) return;
      if (e.key === 'Escape' && !busy) onClose();
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size) remove();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(new Set(items.map((i) => i.id)));
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const sel = useMemo(() => items.filter((i) => selected.has(i.id)), [items, selected]);
  const target = sel.length ? sel : items;

  /* ------------------------------------------------------------ selection */
  const click = (id: string, e: React.MouseEvent) => {
    const next = new Set(e.ctrlKey || e.metaKey ? selected : []);
    if (e.shiftKey && anchor.current) {
      const a = items.findIndex((i) => i.id === anchor.current);
      const b = items.findIndex((i) => i.id === id);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(items[i].id);
    } else if ((e.ctrlKey || e.metaKey) && selected.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
      anchor.current = id;
    }
    setSelected(next);
  };
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    anchor.current = id;
    setSelected(next);
  };

  /* --------------------------------------------------------------- editing */
  const rotate = (deg: number) =>
    setItems((list) => list.map((i) => (target.includes(i) ? { ...i, rotate: (i.rotate + deg + 360) % 360 } : i)));

  function remove() {
    if (!sel.length) return;
    if (sel.length === items.length) return setError('A PDF needs at least one page.');
    setItems((list) => list.filter((i) => !selected.has(i.id)));
    setSelected(new Set());
  }

  const move = (dir: -1 | 1) => {
    if (!sel.length) return;
    setItems((list) => {
      const out = [...list];
      const idx = out.map((i, n) => (selected.has(i.id) ? n : -1)).filter((n) => n >= 0);
      if ((dir < 0 && idx[0] === 0) || (dir > 0 && idx[idx.length - 1] === out.length - 1)) return list;
      for (const n of dir < 0 ? idx : idx.reverse()) [out[n], out[n + dir]] = [out[n + dir], out[n]];
      return out;
    });
  };

  // Where new pages go: after the last selected page, or at the end.
  const insertIndex = () => {
    const last = items.reduce((at, i, n) => (selected.has(i.id) ? n : at), -1);
    return last >= 0 ? last + 1 : items.length;
  };

  const addBlank = async () => {
    const at = insertIndex();
    const near = items[Math.max(0, at - 1)];
    const size = near && !near.blank ? await pageSize({ data: sources[near.src].data, password: sources[near.src].password }, near.index) : near?.blank ?? { width: 595.28, height: 841.89 };
    const item: PageItem = { id: newItemId(), src: -1, index: 0, rotate: 0, blank: size };
    setItems((list) => [...list.slice(0, at), item, ...list.slice(at)]);
    setSelected(new Set([item.id]));
  };

  const addFiles = async () => {
    const picked = await platform.pickFiles();
    if (!picked.length) return;
    setBusy('Adding pages…');
    try {
      const at = insertIndex();
      const added = await Promise.all(picked.map(loadSource));
      const start = sources.length;
      loaded.current = [...loaded.current, ...added];
      setSources((s) => [...s, ...added]);
      const newItems = added.flatMap((s, k) => Array.from({ length: s.doc.numPages }, (_, index) => ({ id: newItemId(), src: start + k, index, rotate: 0 })));
      setItems((list) => [...list.slice(0, at), ...newItems, ...list.slice(at)]);
      setSelected(new Set(newItems.map((i) => i.id)));
    } catch (e) {
      setError(`Could not add that file: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  /* -------------------------------------------------------------- drag & drop */
  const onDragOver = (e: React.DragEvent, n: number) => {
    if (!dragId) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setDropAt(e.clientX < r.left + r.width / 2 ? n : n + 1);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (dragId == null || dropAt == null) return;
    const moving = selected.has(dragId) ? items.filter((i) => selected.has(i.id)) : items.filter((i) => i.id === dragId);
    const ids = new Set(moving.map((i) => i.id));
    const before = items.slice(0, dropAt).filter((i) => !ids.has(i.id));
    const after = items.slice(dropAt).filter((i) => !ids.has(i.id));
    setItems([...before, ...moving, ...after]);
    setDragId(null);
    setDropAt(null);
  };

  /* ----------------------------------------------------------------- output */
  const name0 = baseName(files[0]?.name ?? 'document');
  const datas = () => sources.map((s) => ({ data: s.data, password: s.password }));

  const run = useCallback(async (label: string, job: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  }, []);

  const apply = () => run('Building the PDF…', async () => onApply(await buildPdf(datas(), items)));

  const extract = () =>
    run('Extracting pages…', async () => {
      const bytes = await buildPdf(datas(), sel);
      await platform.saveFile(`${name0} (pages).pdf`, bytes);
    });

  const split = () =>
    run('Splitting…', async () => {
      const parts = chunk(items, Math.max(1, splitEvery));
      const out: OpenedFile[] = [];
      let first = 1;
      for (const part of parts) {
        const last = first + part.length - 1;
        out.push({ name: `${name0} (${first === last ? `page ${first}` : `pages ${first}-${last}`}).pdf`, data: await buildPdf(datas(), part) });
        first = last + 1;
      }
      await platform.saveFiles(out);
      setShowSplit(false);
    });

  return (
    <div ref={dialog} className="organizer" role="dialog" aria-modal="true" tabIndex={-1} aria-label={title}>
      <header className="org-head">
        <div className="org-title">
          <LayoutGrid size={18} />
          <b>{title}</b>
          <span className="org-count">
            {items.length} pages{sel.length ? ` · ${sel.length} selected` : ''}
          </span>
        </div>
        <div className="org-tools">
          <button className="icon-btn" onClick={() => rotate(-90)} aria-label="Rotate left" data-tip="Rotate left">
            <RotateCcw size={18} />
          </button>
          <button className="icon-btn" onClick={() => rotate(90)} aria-label="Rotate right" data-tip="Rotate right">
            <RotateCw size={18} />
          </button>
          <button className="icon-btn" onClick={() => move(-1)} disabled={!sel.length} aria-label="Move earlier" data-tip="Move earlier">
            <ArrowLeft size={18} />
          </button>
          <button className="icon-btn" onClick={() => move(1)} disabled={!sel.length} aria-label="Move later" data-tip="Move later">
            <ArrowRight size={18} />
          </button>
          <button className="icon-btn" onClick={remove} disabled={!sel.length} aria-label="Delete pages" data-tip="Delete pages">
            <Trash2 size={18} />
          </button>
          <span className="sb-sep" />
          <button className="icon-btn" onClick={addBlank} aria-label="Insert blank page" data-tip="Insert blank page">
            <SquarePlus size={18} />
          </button>
          <button className="icon-btn" onClick={addFiles} aria-label="Add pages from another PDF" data-tip="Add pages from another PDF">
            <FilePlus2 size={18} />
          </button>
          <span className="sb-sep" />
          <button className="icon-btn" onClick={extract} disabled={!sel.length} aria-label="Save selected pages as a new PDF" data-tip="Extract selected pages">
            <FileOutput size={18} />
          </button>
          <button className={`icon-btn ${showSplit ? 'active' : ''}`} onClick={() => setShowSplit((s) => !s)} aria-label="Split into several PDFs" data-tip="Split">
            <Scissors size={18} />
          </button>
        </div>
        <div className="org-actions">
          <button className="btn ghost" onClick={onClose} disabled={!!busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={apply} disabled={!!busy || !items.length}>
            <Check size={16} /> {applyLabel}
          </button>
        </div>
      </header>

      {showSplit && (
        <div className="org-split">
          <span>Split into files of</span>
          <input type="number" min={1} max={Math.max(1, items.length)} value={splitEvery} onChange={(e) => setSplitEvery(Math.max(1, +e.target.value || 1))} aria-label="Pages per file" />
          <span>
            page{splitEvery === 1 ? '' : 's'} each: {Math.ceil(items.length / Math.max(1, splitEvery))} files
          </span>
          <button className="btn primary sm" onClick={split} disabled={!!busy}>
            Split and save
          </button>
        </div>
      )}

      {error && (
        <div className="org-error" role="alert">
          {error}
          <button className="icon-btn sm" onClick={() => setError(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="org-grid" onDragOver={(e) => dragId && e.preventDefault()} onDrop={onDrop}>
        {items.map((item, n) => (
          <Thumb
            key={item.id}
            item={item}
            number={n + 1}
            doc={item.blank ? null : sources[item.src]?.doc ?? null}
            sourceName={sources.length > 1 && !item.blank ? baseName(sources[item.src]?.name ?? '') : ''}
            selected={selected.has(item.id)}
            dropBefore={dropAt === n}
            dropAfter={dropAt === n + 1 && n === items.length - 1}
            onClick={(e) => click(item.id, e)}
            onCheck={() => toggleOne(item.id)}
            onDragStart={() => setDragId(item.id)}
            onDragEnd={() => (setDragId(null), setDropAt(null))}
            onDragOver={(e) => onDragOver(e, n)}
          />
        ))}
      </div>
      <p className="org-hint">Drag pages to reorder. Click to select, Ctrl or Shift + click to select several.</p>

      {busy && (
        <div className="org-busy">
          <div className="spinner" />
          {busy}
        </div>
      )}
    </div>
  );
}

interface ThumbProps {
  item: PageItem;
  number: number;
  doc: PDFDocumentProxy | null;
  sourceName: string;
  selected: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  onClick(e: React.MouseEvent): void;
  onCheck(): void;
  onDragStart(): void;
  onDragEnd(): void;
  onDragOver(e: React.DragEvent): void;
}

function Thumb(p: ThumbProps) {
  const { item } = p;
  const blankRatio = item.blank ? item.blank.height / item.blank.width : 0;
  return (
    <div
      className={`org-thumb ${p.selected ? 'selected' : ''} ${p.dropBefore ? 'drop-before' : ''} ${p.dropAfter ? 'drop-after' : ''}`}
      draggable
      onClick={p.onClick}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
        p.onDragStart();
      }}
      onDragEnd={p.onDragEnd}
      onDragOver={p.onDragOver}
    >
      <div className="org-page" style={{ width: THUMB_W, height: item.blank ? blankRatio * THUMB_W : undefined }}>
        {item.blank ? <div className="org-blank">Blank page</div> : p.doc && <PageCanvas doc={p.doc} n={item.index + 1} rotation={item.rotate} />}
        <button
          className={`org-check ${p.selected ? 'on' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            p.onCheck();
          }}
          aria-label={`Select page ${p.number}`}
          aria-pressed={p.selected}
        >
          {p.selected && <Check size={12} />}
        </button>
      </div>
      <span className="org-num">
        {p.number}
        {p.sourceName && <em title={p.sourceName}>{p.sourceName}</em>}
      </span>
    </div>
  );
}

function PageCanvas({ doc, n, rotation }: { doc: PDFDocumentProxy; n: number; rotation: number }) {
  const { ref, canvasRef, done } = usePageCanvas<HTMLDivElement>(doc, n, rotation, THUMB_W, '.org-grid');
  return (
    <div ref={ref} className={`org-canvas ${done ? 'done' : ''}`}>
      <canvas ref={canvasRef} />
    </div>
  );
}
