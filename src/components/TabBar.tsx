import { useEffect, useRef } from 'react';
import { FileText, LoaderCircle, Plus, X } from 'lucide-react';

export interface TabInfo {
  id: string;
  name: string;
  loading: boolean;
  modified: boolean;
}

interface Props {
  tabs: TabInfo[];
  activeId: string | null;
  onSelect(id: string): void;
  onClose(id: string): void;
  onOpen(): void;
}

/** A strip of open documents, like browser tabs. */
export function TabBar({ tabs, activeId, onSelect, onClose, onOpen }: Props) {
  const strip = useRef<HTMLDivElement>(null);

  // Keep the active tab in view when there are more tabs than fit.
  useEffect(() => {
    strip.current?.querySelector<HTMLElement>('.tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, tabs.length]);

  return (
    <div className="tabbar">
      <div className="tabs" role="tablist" aria-label="Open documents" ref={strip}>
        {tabs.map((t) => (
          <div
            key={t.id}
            role="tab"
            aria-selected={t.id === activeId}
            tabIndex={t.id === activeId ? 0 : -1}
            className={`tab ${t.id === activeId ? 'active' : ''}`}
            title={t.name}
            onClick={() => onSelect(t.id)}
            onAuxClick={(e) => e.button === 1 && (e.preventDefault(), onClose(t.id))}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(t.id))}
          >
            {t.loading ? <LoaderCircle size={14} className="spin" /> : <FileText size={14} />}
            <span className="tab-name">{t.name.replace(/\.pdf$/i, '')}</span>
            {t.modified && <span className="tab-dot" title="Unsaved changes" />}
            <button
              className="tab-close"
              aria-label={`Close ${t.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onClose(t.id);
              }}
            >
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
      <button className="icon-btn sm tab-new" onClick={onOpen} aria-label="Open another PDF" data-tip="Open another PDF">
        <Plus size={16} />
      </button>
    </div>
  );
}
