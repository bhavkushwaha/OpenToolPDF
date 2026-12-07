import { useDialog } from '../lib/useDialog';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, FileText, FolderOpen, Lock, ShieldCheck, Sparkles, X, Zap, Search } from 'lucide-react';
import type { RecentFile } from '../lib/library';
import type { FindOptions, PasswordRequest, ViewerApi, ViewerState } from '../pdf/useViewer';
import { platform } from '../platform';
import { Logo } from './Logo';

/* ---------------------------------------------------------------- Search */

export function SearchBar({ api, state, onClose }: { api: ViewerApi; state: ViewerState; onClose(): void }) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState<FindOptions>({ caseSensitive: false, entireWord: false });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    if (q) api.find(q, opts);
    else api.closeFind();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, opts]);

  const { current, total } = state.matches;
  return (
    <div className="searchbar" role="search">
      <Search size={16} className="sb-icon" />
      <input
        ref={input}
        value={q}
        placeholder="Find in document"
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && q) api.find(q, opts, 'again', e.shiftKey);
          if (e.key === 'Escape') onClose();
        }}
        aria-label="Find in document"
      />
      <span className="sb-count">{q ? (state.findPending && !total ? '…' : total ? `${current} of ${total}` : 'No results') : ''}</span>
      <button className={`chip ${opts.caseSensitive ? 'on' : ''}`} onClick={() => setOpts((o) => ({ ...o, caseSensitive: !o.caseSensitive }))} title="Match case">
        Aa
      </button>
      <button className={`chip ${opts.entireWord ? 'on' : ''}`} onClick={() => setOpts((o) => ({ ...o, entireWord: !o.entireWord }))} title="Whole words">
        <u>ab</u>
      </button>
      <span className="sb-sep" />
      <button className="icon-btn sm" aria-label="Previous match" disabled={!total} onClick={() => api.find(q, opts, 'again', true)}>
        <ChevronUp size={16} />
      </button>
      <button className="icon-btn sm" aria-label="Next match" disabled={!total} onClick={() => api.find(q, opts, 'again')}>
        <ChevronDown size={16} />
      </button>
      <button className="icon-btn sm" aria-label="Close search" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
}

/* ----------------------------------------------------------- Welcome */

export function timeAgo(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString();
}

interface EmptyProps {
  onOpen(): void;
  onSample(): void;
  recent: RecentFile[];
  onOpenRecent(r: RecentFile): void;
  onForget(key: string): void;
  onClearRecent(): void;
  onMerge(): void;
  onPictures(): void;
}

export function EmptyState({ onOpen, onSample, recent, onOpenRecent, onForget, onClearRecent, onMerge, onPictures }: EmptyProps) {
  return (
    <div className="empty">
      <div className="empty-bg">
        <div className="empty-glow" />
      </div>
      <div className="empty-card">
        <div className="empty-logo">
          <Logo size={72} />
        </div>
        <h1>
          Read PDFs, <span className="grad">beautifully.</span>
        </h1>
        <p className="lede">A fast, private, open source PDF viewer. Drop a file anywhere on this window, or pick one to get started.</p>
        <div className="empty-actions">
          <button className="btn primary lg" onClick={onOpen}>
            <FolderOpen size={18} /> Open a PDF
          </button>
          <button className="btn ghost lg" onClick={onSample}>
            <FileText size={18} /> Try a sample
          </button>
        </div>
        <p className="hint">
          <span className="keys-hint">
            or press <kbd>Ctrl</kbd> + <kbd>O</kbd> ·{' '}
          </span>
          <button className="link-btn" onClick={onMerge}>
            Merge PDFs
          </button>{' '}
          ·{' '}
          <button className="link-btn" onClick={onPictures}>
            Pictures to PDF
          </button>
        </p>
        {recent.length > 0 && (
          <section className="recent" aria-label="Recent files">
            <div className="recent-head">
              <span>
                <Clock size={14} /> Recent
              </span>
              <button className="link-btn" onClick={onClearRecent}>
                Clear
              </button>
            </div>
            <ul>
              {recent.slice(0, 6).map((r) => (
                <li key={r.key}>
                  <button className="recent-item" onClick={() => onOpenRecent(r)} title={r.path ?? r.name}>
                    <FileText size={16} />
                    <span className="recent-name">{r.name}</span>
                    <span className="recent-meta">{timeAgo(r.openedAt)}</span>
                  </button>
                  <button className="icon-btn sm recent-x" onClick={() => onForget(r.key)} aria-label={`Remove ${r.name} from recent files`}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ul className="features">
          <li>
            <ShieldCheck size={18} />
            <div>
              <b>Private</b>
              <span>Files never leave your device</span>
            </div>
          </li>
          <li>
            <Zap size={18} />
            <div>
              <b>Fast</b>
              <span>Powered by Mozilla PDF.js</span>
            </div>
          </li>
          <li>
            <Sparkles size={18} />
            <div>
              <b>Free forever</b>
              <span>MIT licensed, open source</span>
            </div>
          </li>
        </ul>
      </div>
      <footer className="empty-foot">
        OpenToolPDF v{__APP_VERSION__} · part of the OpenTools family
      </footer>
    </div>
  );
}

/* ----------------------------------------------------------- Dialogs */

export function PasswordDialog({ req }: { req: PasswordRequest }) {
  const [pw, setPw] = useState('');
  const dialog = useDialog<HTMLFormElement>();
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && req.cancel()}>
      <form
        ref={dialog}
        className="modal"
        role="dialog" aria-modal="true"
        tabIndex={-1}
        aria-label="Password required"
        onKeyDown={(e) => e.key === 'Escape' && req.cancel()}
        onSubmit={(e) => {
          e.preventDefault();
          req.submit(pw);
        }}
      >
        <div className="modal-icon">
          <Lock size={22} />
        </div>
        <h2>Password required</h2>
        <p>{req.incorrect ? 'That password was not right. Please try again.' : 'This document is protected. Enter its password to open it.'}</p>
        <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" aria-label="Password" className={req.incorrect ? 'bad' : ''} />
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={req.cancel}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!pw}>
            Unlock
          </button>
        </div>
      </form>
    </div>
  );
}

const SHORTCUTS: [string, string[]][] = [
  ['Open a file', ['Ctrl', 'O']],
  ['Save a copy', ['Ctrl', 'S']],
  ['Print', ['Ctrl', 'P']],
  ['Find in document', ['Ctrl', 'F']],
  ['Next / previous match', ['Enter', 'Shift + Enter']],
  ['Zoom in / out', ['Ctrl', '+ / −']],
  ['Zoom with the mouse', ['Ctrl', 'Wheel']],
  ['Fit to width', ['Ctrl', '0']],
  ['Next / previous page', ['→', '←']],
  ['First / last page', ['Home', 'End']],
  ['Toggle sidebar', ['Ctrl', 'B']],
  ['Rotate', ['R']],
  ['Full screen', ['F11']],
  ['Presentation mode', ['F5']],
  ['Annotate', ['E']],
  ['Undo / redo an annotation', ['Ctrl', 'Z / Y']],
  ['Show shortcuts', ['?']],
  // Browsers keep these keys for their own tabs, so only the desktop app has them.
  ...(platform.kind === 'desktop'
    ? ([
        ['Next / previous tab', ['Ctrl', 'Tab / Shift + Tab']],
        ['Close tab', ['Ctrl', 'W']],
      ] as [string, string[]][])
    : []),
];

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const dialog = useDialog<HTMLDivElement>();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="modal wide" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Keyboard shortcuts">
        <div className="modal-head">
          <h2>Keyboard shortcuts</h2>
          <button className="icon-btn sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <ul className="shortcuts">
          {SHORTCUTS.map(([label, keys]) => (
            <li key={label}>
              <span>{label}</span>
              <span>
                {keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function Toast({ message, onClose }: { message: string; onClose(): void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [message, onClose]);
  return (
    <div className="toast" role="alert">
      <span>{message}</span>
      <button className="icon-btn sm" onClick={onClose} aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  );
}
