/**
 * Platform bridge.
 *
 * The UI only talks to this module, never to Electron / Capacitor directly,
 * so the same React code runs on the web, on desktop and (later) on Android.
 * To add a platform, implement `Platform` and pick it in `detect()`.
 */
import { setupPwa, takeSharedFiles } from './pwa';

export interface OpenedFile {
  name: string;
  data: Uint8Array;
  /** Where the file lives on disk (desktop only), used to reopen recent files. */
  path?: string;
}

export type UpdateStatus =
  | { state: 'checking' }
  | { state: 'downloading'; version?: string; percent?: number }
  | { state: 'ready'; version: string }
  /** A newer version exists but this install can't update itself (macOS, Linux .deb). */
  | { state: 'available'; version: string }
  | { state: 'latest'; version: string }
  | { state: 'error'; message: string }
  | { state: 'unsupported' };

/** Self-updating support, only where the app is installed (desktop). */
export interface Updates {
  info(): Promise<{ version: string; canUpdate: boolean }>;
  check(): Promise<void>;
  install(): Promise<void>;
  onStatus(cb: (s: UpdateStatus) => void): () => void;
}

export interface Platform {
  kind: 'web' | 'desktop' | 'mobile';
  /** Show a native "open" dialog. Returns no files if the user cancelled. */
  pickFiles(): Promise<OpenedFile[]>;
  /** Pick pictures to turn into a PDF. */
  pickImages(): Promise<OpenedFile[]>;
  /** Save a copy of the document. */
  saveFile(name: string, data: Uint8Array): Promise<boolean>;
  /** Save several files at once. Resolves false if the user cancelled. */
  saveFiles(files: OpenedFile[]): Promise<boolean>;
  /** Files handed to the app by the OS (double-click, "Open with", share sheet). */
  onExternalFile(cb: (file: OpenedFile) => void): () => void;
  /** Read a file again by its path (desktop only). */
  readFile?(path: string): Promise<OpenedFile>;
  toggleFullscreen(): Promise<void>;
  updates?: Updates;
}

interface DesktopBridge {
  pickFiles(): Promise<OpenedFile[]>;
  pickImages(): Promise<OpenedFile[]>;
  readFile(path: string): Promise<OpenedFile>;
  saveFile(name: string, data: Uint8Array): Promise<boolean>;
  saveFiles(files: OpenedFile[]): Promise<boolean>;
  onOpenFile(cb: (f: OpenedFile) => void): () => void;
  toggleFullscreen(): Promise<void>;
  appInfo(): Promise<{ version: string; canUpdate: boolean }>;
  checkForUpdates(): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdateStatus(cb: (s: UpdateStatus) => void): () => void;
}

declare global {
  interface Window {
    openToolDesktop?: DesktopBridge;
  }
}

function pickWithInput(accept = 'application/pdf,.pdf'): Promise<OpenedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = accept;
    input.onchange = async () => {
      const files = [...(input.files ?? [])];
      resolve(await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))));
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

const web: Platform = {
  kind: 'web',
  pickFiles: () => pickWithInput(),
  pickImages: () => pickWithInput('image/png,image/jpeg,image/webp,image/gif,image/bmp'),
  async saveFile(name, data) {
    const type = /\.png$/i.test(name) ? 'image/png' : /\.jpe?g$/i.test(name) ? 'image/jpeg' : 'application/pdf';
    const blob = new Blob([data as BlobPart], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  },
  async saveFiles(files) {
    // One download per file; browsers may ask once to allow several downloads.
    for (const f of files) {
      await web.saveFile(f.name, f.data);
      await new Promise((r) => setTimeout(r, 350));
    }
    return true;
  },
  onExternalFile(cb) {
    // PWA file handling (installed web app opened via "Open with").
    const lq = (window as unknown as { launchQueue?: { setConsumer(fn: (p: { files: FileSystemFileHandle[] }) => void): void } }).launchQueue;
    lq?.setConsumer(async ({ files }) => {
      for (const h of files) {
        const f = await h.getFile();
        cb({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
      }
    });
    // Installed app on Android: PDFs shared to it with "Share".
    takeSharedFiles().then((files) => files.forEach(cb));
    return () => {};
  },
  async toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  },
};

function desktop(bridge: DesktopBridge): Platform {
  return {
    kind: 'desktop',
    pickFiles: () => bridge.pickFiles(),
    pickImages: () => bridge.pickImages(),
    readFile: (p) => bridge.readFile(p),
    saveFile: (n, d) => bridge.saveFile(n, d),
    saveFiles: (files) => bridge.saveFiles(files),
    onExternalFile: (cb) => bridge.onOpenFile(cb),
    toggleFullscreen: () => bridge.toggleFullscreen(),
    updates: {
      info: () => bridge.appInfo(),
      check: () => bridge.checkForUpdates(),
      install: () => bridge.installUpdate(),
      onStatus: (cb) => bridge.onUpdateStatus(cb),
    },
  };
}

function detect(): Platform {
  if (window.openToolDesktop) return desktop(window.openToolDesktop);
  // Android (Capacitor) will plug in here, see docs/ANDROID.md.
  return { ...web, updates: setupPwa() };
}

export const platform = detect();
