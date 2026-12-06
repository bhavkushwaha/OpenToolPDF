import { useCallback, useEffect, useState } from 'react';
import { FileUp } from 'lucide-react';
import { useViewer } from './pdf/useViewer';
import { printDocument } from './pdf/print';
import { platform } from './platform';
import { Toolbar } from './components/Toolbar';
import { PrintPreview } from './components/PrintPreview';
import { UpdateBanner, useUpdates } from './components/UpdateBanner';
import { Sidebar } from './components/Sidebar';
import { EmptyState, PasswordDialog, SearchBar, ShortcutsDialog, Toast } from './components/Panels';

type Theme = 'light' | 'dark';

function initialTheme(): Theme {
  const saved = localStorage.getItem('otp.theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const { state, containerRef, viewerDivRef, open, close, api } = useViewer();
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [night, setNight] = useState(() => localStorage.getItem('otp.night') === '1');
  const [sidebar, setSidebar] = useState(() => window.innerWidth > 900 && localStorage.getItem('otp.sidebar') !== '0');
  const [search, setSearch] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [drag, setDrag] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const has = !!state.doc;
  const updates = useUpdates();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('otp.theme', theme);
  }, [theme]);
  useEffect(() => localStorage.setItem('otp.night', night ? '1' : '0'), [night]);
  useEffect(() => localStorage.setItem('otp.sidebar', sidebar ? '1' : '0'), [sidebar]);

  const openPicker = useCallback(async () => {
    const f = await platform.pickFile();
    if (f) open(f.name, f.data);
  }, [open]);

  const openSample = useCallback(async () => {
    const res = await fetch(new URL('./sample.pdf', document.baseURI));
    open('Welcome to OpenToolPDF.pdf', new Uint8Array(await res.arrayBuffer()));
  }, [open]);

  const save = useCallback(async () => {
    const b = api.bytes();
    if (b) await platform.saveFile(state.fileName || 'document.pdf', b);
  }, [api, state.fileName]);

  // Desktop: the OS print dialog can't preview Electron windows, so show our
  // own preview first. Browsers already have a print preview of their own.
  const [printing, setPrinting] = useState(false);
  const print = useCallback(async () => {
    if (!state.doc) return;
    if (platform.kind !== 'web') return setPrinting(true);
    setNotice('Preparing pages for printing…');
    try {
      await printDocument(state.doc, state.rotation);
    } finally {
      setNotice(null);
    }
  }, [state.doc, state.rotation]);

  const closeDoc = useCallback(() => {
    setSearch(false);
    close();
  }, [close]);

  // Files handed over by the OS ("Open with", double click, share sheet).
  useEffect(() => platform.onExternalFile((f) => open(f.name, f.data)), [open]);

  // Drag and drop anywhere.
  useEffect(() => {
    let depth = 0;
    const isFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!isFile(e)) return;
      e.preventDefault();
      depth++;
      setDrag(true);
    };
    const over = (e: DragEvent) => isFile(e) && e.preventDefault();
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDrag(false);
    };
    const drop = async (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDrag(false);
      const f = [...(e.dataTransfer?.files ?? [])].find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
      if (f) open(f.name, new Uint8Array(await f.arrayBuffer()));
      else if (e.dataTransfer?.files.length) setNotice('That does not look like a PDF file.');
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [open]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const typing = (e.target as Element | null)?.closest?.('input, textarea, [contenteditable]');
      const k = e.key.toLowerCase();
      if (mod && k === 'o') return e.preventDefault(), openPicker();
      if (e.key === 'F11') return e.preventDefault(), platform.toggleFullscreen();
      if (!has) return;
      if (mod && k === 'f') return e.preventDefault(), setSearch(true);
      if (mod && k === 's') return e.preventDefault(), save();
      if (mod && k === 'p') return e.preventDefault(), print();
      if (mod && k === 'b') return e.preventDefault(), setSidebar((s) => !s);
      if (mod && (k === '=' || k === '+')) return e.preventDefault(), api.zoomIn();
      if (mod && k === '-') return e.preventDefault(), api.zoomOut();
      if (mod && k === '0') return e.preventDefault(), api.setScale('page-width');
      if (typing || mod || e.altKey) return;
      if (e.key === '?') return setShortcuts(true);
      if (k === 'r') return api.rotate(e.shiftKey ? -90 : 90);
      if (e.key === 'Home') return e.preventDefault(), api.goTo(1);
      if (e.key === 'End') return e.preventDefault(), api.goTo(state.pages);
      // Arrow keys page only when the page fits horizontally.
      const c = containerRef.current;
      const noHScroll = c ? c.scrollWidth <= c.clientWidth : true;
      if (noHScroll && e.key === 'ArrowRight') return e.preventDefault(), api.next();
      if (noHScroll && e.key === 'ArrowLeft') return e.preventDefault(), api.prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [has, api, openPicker, save, print, state.pages, containerRef]);

  // '?' should also work on the welcome screen.
  useEffect(() => {
    if (has) return;
    const k = (e: KeyboardEvent) => e.key === '?' && setShortcuts(true);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [has]);

  // Ctrl + wheel zooms around the pointer; pinch on trackpads too.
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
      api.zoomSteps(steps, [e.clientX, e.clientY]);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [api, containerRef]);

  return (
    <div className={`app ${has ? 'has-doc' : ''} ${night ? 'night' : ''}`}>
      <Toolbar
        state={state}
        api={api}
        sidebarOpen={sidebar}
        onToggleSidebar={() => setSidebar((s) => !s)}
        onSearch={() => setSearch((s) => !s)}
        searchOpen={search}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        nightPages={night}
        onToggleNight={() => setNight((n) => !n)}
        onOpen={openPicker}
        onSave={save}
        onPrint={print}
        onFullscreen={() => platform.toggleFullscreen()}
        onShortcuts={() => setShortcuts(true)}
        onClose={closeDoc}
        onCheckUpdates={updates.supported ? updates.check : undefined}
      />
      <div className="body">
        {has && <Sidebar doc={state.doc!} page={state.page} rotation={state.rotation} api={api} open={sidebar} />}
        {has && sidebar && <div className="sidebar-scrim" onClick={() => setSidebar(false)} />}
        <main className="stage">
          {search && has && (
            <SearchBar
              api={api}
              state={state}
              onClose={() => {
                setSearch(false);
                api.closeFind();
              }}
            />
          )}
          <div ref={containerRef} className="viewer-container" tabIndex={-1} hidden={!has}>
            <div ref={viewerDivRef} className="pdfViewer" />
          </div>
          {!has && <EmptyState onOpen={openPicker} onSample={openSample} />}
          {has && (
            <div className="page-pill" aria-live="polite">
              Page {state.page} of {state.pages}
            </div>
          )}
        </main>
      </div>
      {drag && (
        <div className="drop-overlay">
          <div className="drop-box">
            <FileUp size={40} strokeWidth={1.5} />
            <b>Drop to open</b>
            <span>Release your PDF anywhere</span>
          </div>
        </div>
      )}
      {state.password && <PasswordDialog key={String(state.password.incorrect)} req={state.password} />}
      {printing && state.doc && (
        <PrintPreview doc={state.doc} fileName={state.fileName} page={state.page} rotation={state.rotation} onClose={() => setPrinting(false)} />
      )}
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      {(state.error || notice) && (
        <Toast
          message={state.error ?? notice!}
          onClose={() => {
            api.dismissError();
            setNotice(null);
          }}
        />
      )}
      <UpdateBanner u={updates} />
      <div id="print-root" />
    </div>
  );
}
