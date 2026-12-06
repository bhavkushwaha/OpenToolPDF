/**
 * Recent files and per-document reading positions, kept on this device only.
 *
 * Desktop remembers where each file lives and reads it again from disk. The
 * web app cannot reopen a file by path, so it keeps a copy of recent files in
 * the browser's IndexedDB storage (never uploaded anywhere).
 */
import { platform, type OpenedFile } from '../platform';

export interface RecentFile {
  key: string;
  name: string;
  size: number;
  openedAt: number;
  path?: string;
}

export interface Position {
  page: number;
  scale: string;
}

const RECENT_KEY = 'otp.recent';
const POSITIONS_KEY = 'otp.positions';
const MAX_RECENT = 12;
const MAX_POSITIONS = 300;
const MAX_STORED_BYTES = 150 * 1024 * 1024;

/** Identifies a document by name and size: stable across opens, cheap to compute. */
export const docKey = (f: { name: string; data?: Uint8Array; size?: number }) => `${f.name}|${f.size ?? f.data?.byteLength ?? 0}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------ IndexedDB */

let dbPromise: Promise<IDBDatabase> | null = null;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('opentoolpdf', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const store = (await db()).transaction('files', mode).objectStore('files');
  return new Promise((resolve, reject) => {
    const req = run(store);
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

/* --------------------------------------------------------------- Recent */

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((cb) => cb());

export function onRecentChange(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function recentFiles(): RecentFile[] {
  return readJson<RecentFile[]>(RECENT_KEY, []);
}

function saveRecent(list: RecentFile[]) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  changed();
}

/** Puts a file at the top of the recent list. */
export async function rememberFile(file: OpenedFile) {
  const key = docKey(file);
  const entry: RecentFile = { key, name: file.name, size: file.data.byteLength, openedAt: Date.now(), path: file.path };
  const list = [entry, ...recentFiles().filter((r) => r.key !== key)];
  const kept = list.slice(0, MAX_RECENT);
  saveRecent(kept);
  try {
    if (!file.path && file.data.byteLength <= MAX_STORED_BYTES) await idb('readwrite', (s) => s.put(file.data, key));
    for (const gone of list.slice(MAX_RECENT)) await idb('readwrite', (s) => s.delete(gone.key));
  } catch {
    // Storage full or unavailable (private browsing): the list still works on desktop.
  }
}

/** Reads a recent file again. Throws if it moved or was removed. */
export async function openRecent(r: RecentFile): Promise<OpenedFile> {
  if (r.path && platform.readFile) {
    return platform.readFile(r.path).catch(() => {
      throw new Error(`"${r.name}" was moved or deleted, so it was removed from recent files.`);
    });
  }
  const data = await idb<Uint8Array | undefined>('readonly', (s) => s.get(r.key)).catch(() => undefined);
  if (!data) throw new Error(`"${r.name}" is no longer stored in this browser, so it was removed from recent files.`);
  return { name: r.name, data };
}

export async function forgetFile(key: string) {
  saveRecent(recentFiles().filter((r) => r.key !== key));
  await idb('readwrite', (s) => s.delete(key)).catch(() => {});
}

export async function clearRecent() {
  saveRecent([]);
  await idb('readwrite', (s) => s.clear()).catch(() => {});
}

/* ------------------------------------------------------------ Positions */

export function lastPosition(key: string): Position | undefined {
  return readJson<Record<string, Position & { t: number }>>(POSITIONS_KEY, {})[key];
}

export function savePosition(key: string, pos: Position) {
  const all = readJson<Record<string, Position & { t: number }>>(POSITIONS_KEY, {});
  all[key] = { ...pos, t: Date.now() };
  const keys = Object.keys(all);
  if (keys.length > MAX_POSITIONS) {
    keys.sort((a, b) => all[a].t - all[b].t);
    for (const k of keys.slice(0, keys.length - MAX_POSITIONS)) delete all[k];
  }
  localStorage.setItem(POSITIONS_KEY, JSON.stringify(all));
}
