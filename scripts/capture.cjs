// Dev helper, run with Electron: renders the app icons from public/*.svg and,
// with --shots, captures README screenshots of the desktop app into docs/.
//   npx electron scripts/capture.cjs [--shots]
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const root = path.join(__dirname, '..');
const { registerScheme, serveBundle } = require('../electron/bundle.cjs');
registerScheme();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Renders an SVG from public/ to PNG files of the given sizes.
async function render(w, svgName, outputs) {
  const svg = fs.readFileSync(path.join(root, 'public', svgName), 'utf8');
  await w.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="512" height="512" ')}</body></html>`));
  await wait(300);
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  for (const [file, size] of outputs) {
    fs.mkdirSync(path.dirname(path.join(root, 'public', file)), { recursive: true });
    fs.writeFileSync(path.join(root, 'public', file), img.resize({ width: size, height: size, quality: 'best' }).toPNG());
    console.log(`${file} written`);
  }
}

async function icon() {
  const w = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  // Desktop window icon, plus the web app (PWA) icons.
  await render(w, 'icon.svg', [['icon.png', 512], ['icons/icon-192.png', 192], ['icons/icon-512.png', 512]]);
  // Android adaptive icons and iOS home screen icons need a full-bleed square.
  await render(w, 'icon-maskable.svg', [['icons/maskable-512.png', 512], ['icons/maskable-192.png', 192], ['icons/apple-touch-icon.png', 180]]);
  w.hide(); // destroying it trips an Electron bug on the next window's custom-protocol load
}

async function shots() {
  serveBundle();
  const out = path.join(root, 'docs', 'screenshots');
  fs.mkdirSync(out, { recursive: true });
  const w = new BrowserWindow({ width: 1440, height: 900, show: true, opacity: 0, skipTaskbar: true, focusable: false, useContentSize: true, webPreferences: { zoomFactor: 1, backgroundThrottling: false, preload: path.join(root, 'electron', 'preload.cjs'), sandbox: true, contextIsolation: true } });
  const js = (code) => w.webContents.executeJavaScript(code);
  const snap = async (name) => {
    await wait(900);
    fs.writeFileSync(path.join(out, name), (await w.webContents.capturePage()).toPNG());
    console.log('captured', name);
  };
  const theme = async (t, night = false) => {
    await w.loadURL('app://bundle/blank.html').catch(() => {});
    await w.webContents.session.clearStorageData({ storages: ['localstorage'] });
    await w.loadURL('app://bundle/index.html');
    await wait(600); // let the app's own effects write their defaults first
    await js(`localStorage.setItem('otp.theme','${t}'); localStorage.setItem('otp.sidebar','1'); localStorage.setItem('otp.night','${night ? 1 : 0}')`);
    await w.loadURL('app://bundle/index.html');
    await wait(800);
  };
  const toPage = (n) => js(`document.querySelector('.page[data-page-number="${n}"]').scrollIntoView()`);
  const clickText = (t) => js(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(t)})).click()`);
  const key = (keyCode, mods = []) => {
    w.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: mods });
    w.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: mods });
  };

  await w.loadURL('app://bundle/index.html');
  console.log('desktop bridge present:', await js('typeof window.openToolDesktop?.pickFiles'));
  for (const t of ['dark', 'light']) {
    await theme(t);
    await snap(`welcome-${t}.png`);
    await clickText('Try a sample');
    await wait(2000);
    await toPage(2);
    await wait(1500);
    await snap(`viewer-${t}.png`);
  }
  // Search (light theme, page 3)
  key('f', ['control']);
  await wait(300);
  for (const ch of 'ember') w.webContents.sendInputEvent({ type: 'char', keyCode: ch });
  await wait(2500);
  await snap('search-light.png');
  // Dark + night pages, page 5
  await theme('dark', true);
  await clickText('Try a sample');
  await wait(1500);
  await toPage(5);
  await wait(1500);
  await snap('night-dark.png');
  w.destroy();
}

app.whenReady().then(async () => {
  await icon();
  if (process.argv.includes('--shots')) await shots();
  app.quit();
});
