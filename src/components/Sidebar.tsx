import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ChevronRight, LayoutGrid, ListTree } from 'lucide-react';
import type { ViewerApi } from '../pdf/useViewer';

interface Props {
  doc: PDFDocumentProxy;
  page: number;
  rotation: number;
  api: ViewerApi;
  open: boolean;
}

export function Sidebar({ doc, page, rotation, api, open }: Props) {
  const [tab, setTab] = useState<'thumbs' | 'outline'>('thumbs');
  return (
    <aside className={`side-panel ${open ? 'open' : ''}`} aria-hidden={!open}>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'thumbs'} className={tab === 'thumbs' ? 'on' : ''} onClick={() => setTab('thumbs')}>
          <LayoutGrid size={15} /> Pages
        </button>
        <button role="tab" aria-selected={tab === 'outline'} className={tab === 'outline' ? 'on' : ''} onClick={() => setTab('outline')}>
          <ListTree size={15} /> Outline
        </button>
      </div>
      {tab === 'thumbs' ? (
        <Thumbnails doc={doc} page={page} rotation={rotation} api={api} />
      ) : (
        <Outline doc={doc} api={api} />
      )}
    </aside>
  );
}

function Thumbnails({ doc, page, rotation, api }: Omit<Props, 'open'>) {
  const listRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    let live = true;
    doc.getPage(1).then((p) => {
      const vp = p.getViewport({ scale: 1, rotation: (p.rotate + rotation) % 360 });
      if (live) setRatio(vp.height / vp.width);
    });
    return () => {
      live = false;
    };
  }, [doc, rotation]);

  // Keep the current page's thumbnail in view.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-page="${page}"]`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [page]);

  return (
    <div className="thumbs" ref={listRef}>
      {Array.from({ length: doc.numPages }, (_, i) => (
        <Thumb key={`${i}-${rotation}`} doc={doc} n={i + 1} ratio={ratio} rotation={rotation} active={page === i + 1} onClick={() => api.goTo(i + 1)} />
      ))}
    </div>
  );
}

function Thumb({ doc, n, ratio, rotation, active, onClick }: { doc: PDFDocumentProxy; n: number; ratio: number; rotation: number; active: boolean; onClick(): void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const el = ref.current!;
    let cancelled = false;
    let task: { cancel(): void } | null = null;
    const io = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const p = await doc.getPage(n);
        if (cancelled) return;
        const rot = (p.rotate + rotation) % 360;
        const base = p.getViewport({ scale: 1, rotation: rot });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vp = p.getViewport({ scale: (150 / base.width) * dpr, rotation: rot });
        const c = canvasRef.current!;
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        const t = p.render({ canvas: c, viewport: vp });
        task = t;
        try {
          await t.promise;
          if (!cancelled) setDone(true);
        } catch {
          /* cancelled */
        }
      },
      { root: el.closest('.thumbs'), rootMargin: '400px 0px' },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
      task?.cancel();
    };
  }, [doc, n, rotation]);

  return (
    <button ref={ref} data-page={n} className={`thumb ${active ? 'active' : ''}`} onClick={onClick} aria-label={`Page ${n}`} aria-current={active ? 'page' : undefined}>
      <span className="thumb-frame" style={{ aspectRatio: `1 / ${ratio}` }}>
        <canvas ref={canvasRef} className={done ? 'ready' : ''} />
      </span>
      <span className="thumb-num">{n}</span>
    </button>
  );
}

interface OutlineItem {
  title: string;
  dest: unknown;
  url: string | null;
  items: OutlineItem[];
}

function Outline({ doc, api }: { doc: PDFDocumentProxy; api: ViewerApi }) {
  const [items, setItems] = useState<OutlineItem[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    doc.getOutline().then((o) => live && setItems((o as OutlineItem[] | null) ?? null));
    return () => {
      live = false;
    };
  }, [doc]);

  if (items === undefined) return <div className="side-empty">Loading…</div>;
  if (!items?.length)
    return (
      <div className="side-empty">
        <ListTree size={28} strokeWidth={1.5} />
        <p>This document has no outline.</p>
      </div>
    );
  return (
    <ul className="outline">
      {items.map((it, i) => (
        <OutlineNode key={i} item={it} api={api} depth={0} />
      ))}
    </ul>
  );
}

function OutlineNode({ item, api, depth }: { item: OutlineItem; api: ViewerApi; depth: number }) {
  const [open, setOpen] = useState(depth < 1);
  const has = item.items?.length > 0;
  return (
    <li>
      <div className="outline-row" style={{ paddingLeft: 8 + depth * 14 }}>
        {has ? (
          <button className={`twisty ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} aria-label={open ? 'Collapse' : 'Expand'}>
            <ChevronRight size={14} />
          </button>
        ) : (
          <span className="twisty-space" />
        )}
        <button
          className="outline-title"
          title={item.title}
          onClick={() => (item.url ? window.open(item.url, '_blank', 'noopener') : api.goToDest(item.dest))}
        >
          {item.title}
        </button>
      </div>
      {has && open && (
        <ul>
          {item.items.map((c, i) => (
            <OutlineNode key={i} item={c} api={api} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
