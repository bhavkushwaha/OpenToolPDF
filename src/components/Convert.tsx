import { useDialog } from '../lib/useDialog';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowUp,
  Droplets,
  FileImage,
  Gauge,
  Hash,
  Images,
  LockKeyhole,
  LockKeyholeOpen,
  PanelTop,
  Plus,
  ScanText,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { platform, type OpenedFile } from '../platform';
import { formatBytes } from './Properties';
import {
  compress,
  imagesToPdf,
  pagesToImages,
  protect,
  stamp,
  unlock,
  type CompressLevel,
  type Corner,
  type ImageFormat,
  type ImagePageSize,
} from '../pdf/convert';
import { makeSearchable, pagesWithoutText, type OcrJob, type OcrProgress } from '../pdf/ocr';

export type ToolId = 'ocr' | 'compress' | 'watermark' | 'numbers' | 'header' | 'images' | 'protect' | 'unlock';

interface ToolsProps {
  doc: PDFDocumentProxy;
  fileName: string;
  /** Current page, for "this page only". */
  page: number;
  /** The document as a file, with annotations. */
  getBytes(): Promise<Uint8Array | null>;
  /** The password it was opened with, if any. */
  password?: string;
  initial?: ToolId;
  /** Replace the open document with the result (the user saves it later). */
  onApply(bytes: Uint8Array, message: string): void;
  onClose(): void;
}

const baseName = (n: string) => n.replace(/\.pdf$/i, '');

/** Small segmented control used across the tools. */
function Choice<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div className="seg tool-seg" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={String(v)} className={v === value ? 'on' : ''} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="tool-field">
      <span className="tool-label">{label}</span>
      {children}
      {hint && <span className="tool-hint">{hint}</span>}
    </label>
  );
}

const CORNERS: [Corner, string][] = [
  ['tl', 'Top left'],
  ['tc', 'Top centre'],
  ['tr', 'Top right'],
  ['bl', 'Bottom left'],
  ['bc', 'Bottom centre'],
  ['br', 'Bottom right'],
];

/**
 * Convert and optimise the open document: compress, watermark, page numbers,
 * headers and footers, export pages as pictures, add or remove a password.
 */
export function ToolsDialog({ doc, fileName, page, getBytes, password, initial = 'compress', onApply, onClose }: ToolsProps) {
  const dialog = useDialog<HTMLDivElement>();
  const nav = useRef<HTMLElement>(null);
  const [tool, setTool] = useState<ToolId>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<number | null>(null);
  const locked = !!password;

  useEffect(() => {
    getBytes().then((b) => setSize(b?.byteLength ?? null), () => {});
  }, [getBytes]);

  const run = async (label: string, job: (src: { data: Uint8Array; password?: string }) => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      const data = await getBytes();
      if (!data) throw new Error('The document is not ready yet.');
      setSize(data.byteLength);
      await job({ data, password });
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  /* -------------------------------------------------------------- compress */
  const [level, setLevel] = useState<CompressLevel>('balanced');
  const [result, setResult] = useState<{ level: CompressLevel; bytes: Uint8Array } | null>(null);
  const doCompress = () =>
    run('Compressing…', async (src) => {
      const bytes = await compress(src, level, (d, t) => t > 1 && setBusy(`Compressing pictures… ${d} of ${t}`));
      setResult({ level, bytes });
    });

  /* ------------------------------------------------------------- watermark */
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmSize, setWmSize] = useState(60);
  const [wmOpacity, setWmOpacity] = useState(0.18);
  const [wmAngle, setWmAngle] = useState(45);
  const [wmColor, setWmColor] = useState('#e8335a');
  const doWatermark = () =>
    run('Adding the watermark…', async (src) => {
      if (!wmText.trim()) throw new Error('Type the watermark text first.');
      const bytes = await stamp(src, { watermark: { text: wmText, size: wmSize, opacity: wmOpacity, angle: wmAngle, color: wmColor } });
      onApply(bytes, 'Watermark added. Save a copy to keep it.');
    });

  /* ---------------------------------------------------------- page numbers */
  const [numFormat, setNumFormat] = useState('Page {page} of {pages}');
  const [numAt, setNumAt] = useState<Corner>('bc');
  const [numStart, setNumStart] = useState(1);
  const [numSkip, setNumSkip] = useState(false);
  const doNumbers = () =>
    run('Adding page numbers…', async (src) => {
      const bytes = await stamp(src, { lines: [{ text: numFormat, at: numAt, size: 10 }], startAt: numStart, skipFirst: numSkip });
      onApply(bytes, 'Page numbers added. Save a copy to keep them.');
    });

  /* -------------------------------------------------------- header, footer */
  const [header, setHeader] = useState('');
  const [headerAt, setHeaderAt] = useState<Corner>('tc');
  const [footer, setFooter] = useState('{file} · {date}');
  const [footerAt, setFooterAt] = useState<Corner>('bl');
  const [hfSkip, setHfSkip] = useState(false);
  const doHeader = () =>
    run('Adding header and footer…', async (src) => {
      if (!header.trim() && !footer.trim()) throw new Error('Type a header or a footer first.');
      const bytes = await stamp(src, {
        lines: [
          { text: header, at: headerAt, size: 9 },
          { text: footer, at: footerAt, size: 9 },
        ],
        skipFirst: hfSkip,
        fileName: baseName(fileName),
      });
      onApply(bytes, 'Header and footer added. Save a copy to keep them.');
    });

  /* ---------------------------------------------------------------- images */
  const [imgFormat, setImgFormat] = useState<ImageFormat>('png');
  const [dpi, setDpi] = useState(150);
  const [imgPages, setImgPages] = useState<'all' | 'current'>('all');
  const doImages = () =>
    run('Rendering pages…', async () => {
      const list = imgPages === 'all' ? Array.from({ length: doc.numPages }, (_, i) => i + 1) : [page];
      const files = await pagesToImages(doc, list, {
        format: imgFormat,
        dpi,
        name: fileName,
        onProgress: (d) => setBusy(`Rendering pages… ${d} of ${list.length}`),
      });
      setBusy('Saving…');
      const ok = files.length === 1 ? await platform.saveFile(files[0].name, files[0].data) : await platform.saveFiles(files);
      if (ok) onClose();
    });

  /* ------------------------------------------------------------------- OCR */
  const [blank, setBlank] = useState<number[] | null>(null);
  const [ocrPages, setOcrPages] = useState<'blank' | 'all'>('blank');
  const [ocr, setOcr] = useState<OcrProgress | null>(null);
  const ocrJob = useRef<OcrJob | null>(null);
  useEffect(() => {
    if (tool !== 'ocr' || blank) return;
    let live = true;
    pagesWithoutText(doc).then((p) => live && setBlank(p), () => live && setBlank([]));
    return () => {
      live = false;
    };
  }, [tool, blank, doc]);
  useEffect(() => () => ocrJob.current?.stop?.(), []);
  const doOcr = async () => {
    const list = ocrPages === 'all' || !blank?.length ? Array.from({ length: doc.numPages }, (_, i) => i + 1) : blank;
    const job: OcrJob = { cancelled: false };
    ocrJob.current = job;
    setError(null);
    setOcr({ index: 0, total: list.length, page: list[0], progress: 0, stage: 'loading' });
    try {
      const data = await getBytes();
      if (!data) throw new Error('The document is not ready yet.');
      const { bytes, words } = await makeSearchable(doc, { data, password }, list, setOcr, job);
      if (job.cancelled) return;
      if (!words) throw new Error('No text was found on these pages. Very faint or handwritten scans may not be readable.');
      onApply(bytes, `Text found on ${list.length === 1 ? '1 page' : `${list.length} pages`}. You can search and select it now. Save a copy to keep it.`);
    } catch (e) {
      if (!job.cancelled) setError(/fetch|load|network|import/i.test((e as Error).message)
        ? 'The text recognition engine could not be loaded. Connect to the internet once so the web app can download it, then try again.'
        : (e as Error).message || 'Something went wrong.');
    } finally {
      ocrJob.current = null;
      setOcr(null);
    }
  };
  // Escape and clicking outside close the window, except while it's working.
  const working = !!busy || !!ocr;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !working && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [working, onClose]);

  const cancelOcr = () => {
    ocrJob.current?.stop?.();
    if (ocrJob.current) ocrJob.current.cancelled = true;
    setOcr(null);
  };

  /* -------------------------------------------------------------- password */
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [allowPrint, setAllowPrint] = useState(true);
  const [allowCopy, setAllowCopy] = useState(true);
  const [allowEdit, setAllowEdit] = useState(false);
  const doProtect = () =>
    run('Locking…', async (src) => {
      if (pw.length < 4) throw new Error('Use a password of at least 4 characters.');
      if (pw !== pw2) throw new Error('The two passwords are different.');
      const bytes = await protect(src, { password: pw, allowPrinting: allowPrint, allowCopying: allowCopy, allowEditing: allowEdit });
      if (await platform.saveFile(`${baseName(fileName)} (protected).pdf`, bytes)) onClose();
    });
  const doUnlock = () =>
    run('Removing the password…', async (src) => {
      const bytes = await unlock(src);
      onApply(bytes, 'Password removed. Save a copy to keep the unlocked file.');
    });

  const tools: [ToolId, string, ReactNode][] = [
    ['ocr', 'Make searchable', <ScanText size={16} />],
    ['compress', 'Compress', <Gauge size={16} />],
    ['watermark', 'Watermark', <Droplets size={16} />],
    ['numbers', 'Page numbers', <Hash size={16} />],
    ['header', 'Header & footer', <PanelTop size={16} />],
    ['images', 'Save as pictures', <FileImage size={16} />],
    locked ? ['unlock', 'Remove password', <LockKeyholeOpen size={16} />] : ['protect', 'Add a password', <LockKeyhole size={16} />],
  ];
  const current = tool === 'unlock' && !locked ? 'protect' : tool === 'protect' && locked ? 'unlock' : tool;
  // Phones show the tools as a scrolling row: keep the chosen one in view.
  useEffect(() => {
    nav.current?.querySelector('.tools-tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current]);

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && !working && onClose()}>
      <div ref={dialog} className="modal tools" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Convert and optimise">
        <nav className="tools-nav" ref={nav}>
          <div className="tools-title">
            <Wand2 size={16} /> Convert &amp; optimise
          </div>
          {tools.map(([id, label, icon]) => (
            <button
              key={id}
              className={`tools-tab ${current === id ? 'on' : ''}`}
              onClick={() => {
                setTool(id);
                setError(null);
              }}
              disabled={!!busy || !!ocr}
            >
              {icon}
              {label}
            </button>
          ))}
        </nav>
        <section className="tools-body">
          <button className="icon-btn sm tools-close" onClick={onClose} aria-label="Close" disabled={!!busy || !!ocr}>
            <X size={16} />
          </button>

          {current === 'ocr' && (
            <>
              <h2>Make searchable</h2>
              <p className="muted">
                Scanned pages are pictures of text, so you can't search or copy them. Text recognition (OCR) reads the words and adds them
                invisibly over the scan. The pages look the same.
              </p>
              <Field label="Pages">
                <Choice<'blank' | 'all'>
                  value={blank && blank.length === 0 ? 'all' : ocrPages}
                  onChange={setOcrPages}
                  options={[
                    ['blank', blank ? `Pages without text (${blank.length})` : 'Pages without text…'],
                    ['all', `All ${doc.numPages} pages`],
                  ]}
                />
              </Field>
              <Field label="Language">
                <select value="eng" disabled>
                  <option value="eng">English</option>
                </select>
              </Field>
              <p className="tool-hint">
                {blank && blank.length === 0
                  ? 'Every page already has text. Reading them again adds a second copy of the text.'
                  : 'Runs on this device, about 5 to 15 seconds a page. Nothing is uploaded.'}
              </p>
              {ocr ? (
                <div className="ocr-progress">
                  <div className="ocr-status">
                    {ocr.stage === 'loading'
                      ? 'Starting the text recogniser…'
                      : `Reading page ${ocr.page} (${ocr.index} of ${ocr.total})… ${Math.round(ocr.progress * 100)}%`}
                  </div>
                  <div className="ocr-bar">
                    <span style={{ width: `${ocr.total ? ((ocr.index - 1 + ocr.progress) / ocr.total) * 100 : 0}%` }} />
                  </div>
                  <div className="modal-actions">
                    <button className="btn ghost" onClick={cancelOcr}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="modal-actions">
                  <button className="btn primary" onClick={doOcr} disabled={!!busy || !blank}>
                    Recognise text
                  </button>
                </div>
              )}
            </>
          )}

          {current === 'compress' && (
            <>
              <h2>Compress</h2>
              <p className="muted">Make the file smaller to share or upload. Text stays sharp and selectable.</p>
              <Choice<CompressLevel>
                value={level}
                onChange={(l) => (setLevel(l), setResult(null))}
                options={[
                  ['lossless', 'Lossless'],
                  ['balanced', 'Balanced'],
                  ['strong', 'Smallest'],
                ]}
              />
              <p className="tool-hint">
                {level === 'lossless' && 'Tidies the file structure only. Nothing changes on the pages.'}
                {level === 'balanced' && 'Also shrinks large pictures. Good for most documents.'}
                {level === 'strong' && 'Shrinks pictures further. Photos may look softer.'}
              </p>
              {result && size != null && (
                <div className="tool-result">
                  <b>{formatBytes(size)}</b> → <b>{formatBytes(result.bytes.byteLength)}</b>
                  <span className={result.bytes.byteLength < size ? 'good' : ''}>
                    {result.bytes.byteLength < size
                      ? `${Math.round((1 - result.bytes.byteLength / size) * 100)}% smaller`
                      : 'This file is already compact'}
                  </span>
                </div>
              )}
              <div className="modal-actions">
                {result && result.bytes.byteLength < (size ?? Infinity) ? (
                  <>
                    <button className="btn ghost" onClick={() => platform.saveFile(`${baseName(fileName)} (compressed).pdf`, result.bytes)}>
                      Save a copy
                    </button>
                    <button className="btn primary" onClick={() => onApply(result.bytes, 'Compressed. Save a copy to keep the smaller file.')}>
                      Use the smaller file
                    </button>
                  </>
                ) : (
                  <button className="btn primary" onClick={doCompress} disabled={!!busy}>
                    Compress
                  </button>
                )}
              </div>
            </>
          )}

          {current === 'watermark' && (
            <>
              <h2>Watermark</h2>
              <p className="muted">Write text across every page, such as DRAFT or CONFIDENTIAL.</p>
              <Field label="Text">
                <input value={wmText} onChange={(e) => setWmText(e.target.value)} maxLength={60} />
              </Field>
              <div className="tool-row">
                <Field label={`Size · ${wmSize}`}>
                  <input type="range" min={16} max={140} value={wmSize} onChange={(e) => setWmSize(+e.target.value)} />
                </Field>
                <Field label={`Opacity · ${Math.round(wmOpacity * 100)}%`}>
                  <input type="range" min={5} max={100} value={Math.round(wmOpacity * 100)} onChange={(e) => setWmOpacity(+e.target.value / 100)} />
                </Field>
              </div>
              <div className="tool-row">
                <Field label="Angle">
                  <Choice<number>
                    value={wmAngle}
                    onChange={setWmAngle}
                    options={[
                      [0, '0°'],
                      [30, '30°'],
                      [45, '45°'],
                      [90, '90°'],
                    ]}
                  />
                </Field>
                <Field label="Colour">
                  <div className="tool-swatches">
                    {['#e8335a', '#17181c', '#6a6e77', '#2563eb', '#16a34a'].map((c) => (
                      <button
                        key={c}
                        className={`swatch ${wmColor === c ? 'on' : ''}`}
                        style={{ background: c }}
                        onClick={() => setWmColor(c)}
                        aria-label={`Colour ${c}`}
                      />
                    ))}
                  </div>
                </Field>
              </div>
              <div className="wm-preview" aria-hidden>
                <span style={{ color: wmColor, opacity: wmOpacity, transform: `rotate(${-wmAngle}deg)`, fontSize: wmSize / 4 }}>{wmText}</span>
              </div>
              <div className="modal-actions">
                <button className="btn primary" onClick={doWatermark} disabled={!!busy}>
                  Add watermark
                </button>
              </div>
            </>
          )}

          {current === 'numbers' && (
            <>
              <h2>Page numbers</h2>
              <p className="muted">Number every page.</p>
              <Field label="Style">
                <Choice<string>
                  value={numFormat}
                  onChange={setNumFormat}
                  options={[
                    ['{page}', '1'],
                    ['Page {page}', 'Page 1'],
                    ['Page {page} of {pages}', 'Page 1 of 9'],
                    ['{page} / {pages}', '1 / 9'],
                  ]}
                />
              </Field>
              <Field label="Position">
                <select value={numAt} onChange={(e) => setNumAt(e.target.value as Corner)}>
                  {CORNERS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="tool-row">
                <Field label="First number">
                  <input type="number" min={0} max={9999} value={numStart} onChange={(e) => setNumStart(Math.max(0, +e.target.value || 0))} />
                </Field>
                <label className="tool-check">
                  <input type="checkbox" checked={numSkip} onChange={(e) => setNumSkip(e.target.checked)} /> Skip the cover page
                </label>
              </div>
              <div className="modal-actions">
                <button className="btn primary" onClick={doNumbers} disabled={!!busy}>
                  Add page numbers
                </button>
              </div>
            </>
          )}

          {current === 'header' && (
            <>
              <h2>Header &amp; footer</h2>
              <p className="muted">
                Add a line of text to the top or bottom of every page. Use <code>{'{page}'}</code>, <code>{'{pages}'}</code>,{' '}
                <code>{'{date}'}</code> and <code>{'{file}'}</code> to fill in details.
              </p>
              <div className="tool-row grow">
                <Field label="Header">
                  <input value={header} onChange={(e) => setHeader(e.target.value)} placeholder="e.g. Company name" maxLength={120} />
                </Field>
                <Field label="Position">
                  <select value={headerAt} onChange={(e) => setHeaderAt(e.target.value as Corner)}>
                    {CORNERS.filter(([v]) => v[0] === 't').map(([v, l]) => (
                      <option key={v} value={v}>
                        {l.replace('Top ', '')}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="tool-row grow">
                <Field label="Footer">
                  <input value={footer} onChange={(e) => setFooter(e.target.value)} placeholder="e.g. {file} · {date}" maxLength={120} />
                </Field>
                <Field label="Position">
                  <select value={footerAt} onChange={(e) => setFooterAt(e.target.value as Corner)}>
                    {CORNERS.filter(([v]) => v[0] === 'b').map(([v, l]) => (
                      <option key={v} value={v}>
                        {l.replace('Bottom ', '')}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <label className="tool-check">
                <input type="checkbox" checked={hfSkip} onChange={(e) => setHfSkip(e.target.checked)} /> Skip the cover page
              </label>
              <div className="modal-actions">
                <button className="btn primary" onClick={doHeader} disabled={!!busy}>
                  Add header &amp; footer
                </button>
              </div>
            </>
          )}

          {current === 'images' && (
            <>
              <h2>Save as pictures</h2>
              <p className="muted">Save pages as picture files, for slides, chats or websites.</p>
              <div className="tool-row">
                <Field label="Format">
                  <Choice<ImageFormat>
                    value={imgFormat}
                    onChange={setImgFormat}
                    options={[
                      ['png', 'PNG'],
                      ['jpg', 'JPEG'],
                    ]}
                  />
                </Field>
                <Field label="Pages">
                  <Choice<'all' | 'current'>
                    value={imgPages}
                    onChange={setImgPages}
                    options={[
                      ['all', `All ${doc.numPages}`],
                      ['current', `Page ${page}`],
                    ]}
                  />
                </Field>
              </div>
              <Field label="Quality" hint={dpi >= 300 ? 'Print quality, larger files.' : dpi <= 96 ? 'Screen quality, small files.' : 'Sharp on most screens.'}>
                <Choice<number>
                  value={dpi}
                  onChange={setDpi}
                  options={[
                    [96, 'Screen'],
                    [150, 'Standard'],
                    [300, 'Print'],
                  ]}
                />
              </Field>
              <div className="modal-actions">
                <button className="btn primary" onClick={doImages} disabled={!!busy}>
                  {imgPages === 'all' && doc.numPages > 1 ? `Save ${doc.numPages} pictures` : 'Save picture'}
                </button>
              </div>
            </>
          )}

          {current === 'protect' && (
            <>
              <h2>Add a password</h2>
              <p className="muted">Anyone opening the copy will need this password. It's locked with AES-256 encryption.</p>
              <div className="tool-row grow">
                <Field label="Password">
                  <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
                </Field>
                <Field label="Type it again">
                  <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
                </Field>
              </div>
              <div className="tool-checks">
                <label className="tool-check">
                  <input type="checkbox" checked={allowPrint} onChange={(e) => setAllowPrint(e.target.checked)} /> Allow printing
                </label>
                <label className="tool-check">
                  <input type="checkbox" checked={allowCopy} onChange={(e) => setAllowCopy(e.target.checked)} /> Allow copying text
                </label>
                <label className="tool-check">
                  <input type="checkbox" checked={allowEdit} onChange={(e) => setAllowEdit(e.target.checked)} /> Allow changes
                </label>
              </div>
              <p className="tool-hint">Keep the password safe: it can't be recovered. Your open document stays as it is.</p>
              <div className="modal-actions">
                <button className="btn primary" onClick={doProtect} disabled={!!busy}>
                  Save protected copy
                </button>
              </div>
            </>
          )}

          {current === 'unlock' && (
            <>
              <h2>Remove password</h2>
              <p className="muted">This document was opened with its password. Make a copy that opens without one.</p>
              <div className="modal-actions">
                <button className="btn primary" onClick={doUnlock} disabled={!!busy}>
                  Remove password
                </button>
              </div>
            </>
          )}

          {error && <div className="tool-error">{error}</div>}
          {busy && (
            <div className="tool-busy">
              <span className="spinner" />
              {busy}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ images → PDF */

interface ImagesProps {
  images: OpenedFile[];
  onCreate(bytes: Uint8Array, name: string): void;
  onClose(): void;
}

/** Turns pictures (photos, scans, screenshots) into one PDF. */
export function ImagesToPdfDialog({ images: first, onCreate, onClose }: ImagesProps) {
  const dialog = useDialog<HTMLDivElement>();
  const [images, setImages] = useState(first);
  const [size, setSize] = useState<ImagePageSize>('a4');
  const [margin, setMargin] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urls = useMemo(() => images.map((i) => URL.createObjectURL(new Blob([i.data as BlobPart]))), [images]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [busy, onClose]);

  const move = (i: number, d: -1 | 1) =>
    setImages((list) => {
      const out = [...list];
      [out[i], out[i + d]] = [out[i + d], out[i]];
      return out;
    });
  const add = async () => {
    const more = await platform.pickImages();
    if (more.length) setImages((list) => [...list, ...more]);
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const bytes = await imagesToPdf(images, { size, margin });
      const name = images.length === 1 ? `${images[0].name.replace(/\.[a-z0-9]+$/i, '')}.pdf` : 'Pictures.pdf';
      onCreate(bytes, name);
    } catch (e) {
      setError((e as Error).message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div ref={dialog} className="modal wide" role="dialog" aria-modal="true" tabIndex={-1} aria-label="Pictures to PDF">
        <div className="modal-head">
          <h2>
            <Images size={18} /> Pictures to PDF
          </h2>
          <button className="icon-btn sm" onClick={onClose} aria-label="Close" disabled={busy}>
            <X size={16} />
          </button>
        </div>
        <p className="muted">One page per picture, in this order.</p>
        <ul className="img-list">
          {images.map((img, i) => (
            <li key={`${img.name}-${i}`}>
              <img src={urls[i]} alt="" />
              <span className="mi-ellipsis">{img.name}</span>
              <button className="icon-btn sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                <ArrowUp size={15} />
              </button>
              <button className="icon-btn sm" onClick={() => move(i, 1)} disabled={i === images.length - 1} aria-label="Move down">
                <ArrowDown size={15} />
              </button>
              <button className="icon-btn sm" onClick={() => setImages((l) => l.filter((_, n) => n !== i))} aria-label="Remove">
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
        <button className="link-btn add-more" onClick={add}>
          <Plus size={14} /> Add more pictures
        </button>
        <div className="tool-row">
          <Field label="Page size">
            <Choice<ImagePageSize>
              value={size}
              onChange={setSize}
              options={[
                ['a4', 'A4'],
                ['letter', 'Letter'],
                ['image', 'Fit picture'],
              ]}
            />
          </Field>
          <Field label="Margin">
            <Choice<number>
              value={margin}
              onChange={setMargin}
              options={[
                [0, 'None'],
                [18, 'Small'],
                [42, 'Large'],
              ]}
            />
          </Field>
        </div>
        {error && <div className="tool-error">{error}</div>}
        <div className="modal-actions">
          <button className="btn ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={create} disabled={busy || !images.length}>
            {busy ? 'Creating…' : 'Create PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
