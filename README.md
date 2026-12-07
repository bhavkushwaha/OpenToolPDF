<p align="center">
  <img src="public/icon.svg" width="96" alt="OpenToolPDF logo" />
</p>

<h1 align="center">OpenToolPDF</h1>

<p align="center">
  A fast, private and good looking PDF viewer for the web and the desktop.<br/>
  Free and open source. Android is next.
</p>

<p align="center">
  <img src="docs/screenshots/viewer-light.png" alt="OpenToolPDF viewing a document" width="900" />
</p>

OpenToolPDF is the first tool in the **OpenTools** family: open source
replacements for the closed, per seat tools organisations pay for every day.
Everything runs on your device. Files are never uploaded anywhere.

## Features

- **Tabs**: open several PDFs at once and switch between them; each keeps its own page and zoom
- **Picks up where you left off**: recent files on the welcome screen, and every document reopens at its last page and zoom
- **Page layouts**: continuous scroll, single page, two pages side by side, or book layout with the cover on its own
- **Presentation mode** (<kbd>F5</kbd>): full screen, one page at a time, arrow keys or click to advance
- **Document properties**: title, author, dates, PDF version and page size
- **Annotate** (<kbd>E</kbd>): highlight text, add text boxes, draw freehand and place images, in any colour; undo and redo; saved into the PDF with "Save a copy"
- **Organise pages**: drag pages to reorder, rotate, delete, insert blank pages or pages from other PDFs, extract a selection, or split a file into parts
- **Merge PDFs** into one, choosing the page order first
- **Convert & optimise**: compress a PDF (lossless, or by shrinking large pictures while text stays sharp), add a watermark, page numbers, or a header and footer, save pages as PNG or JPEG pictures, and add or remove a password (AES-256)
- **Searchable scans**: text recognition (OCR) reads scanned pages and adds the words invisibly over them, so you can search, select and copy text. It runs on your device (English for now); OpenToolPDF offers it when you open a scan
- **Pictures to PDF**: turn photos, scans or screenshots into one PDF, on A4, Letter or pages that fit each picture
- **Smooth reading**: continuous scrolling, lazy rendering, crisp text at any zoom (10% to 2500%), pinch to zoom on touch screens
- **Thumbnails and outline** sidebar to jump around long documents
- **Find in document** with live highlighting, match case and whole word options
- **Zoom presets**: fit to width, fit to page, automatic, or Ctrl + mouse wheel around the pointer
- **Rotate**, **full screen**, **print** and **save a copy**
- **Light and dark themes**, plus **night pages** that soften the page colours for reading in the dark
- **Selectable text and working links** (internal links jump, external links open in your browser)
- **Password protected PDFs**: open them, and page tools work on them too
- **Drag and drop** one or more files anywhere, **Ctrl + O**, or "Open with" from your file manager
- **Installable web app**: add it to your phone's home screen or your desktop, works offline, and accepts PDFs shared from other apps on Android
- **Keyboard first**: press <kbd>?</kbd> for every shortcut
- **Responsive** layout that already works on phones and tablets

| Welcome | Search | Night pages |
| --- | --- | --- |
| ![Welcome screen](docs/screenshots/welcome-dark.png) | ![Search](docs/screenshots/search-light.png) | ![Night pages](docs/screenshots/night-dark.png) |

## Install

Download **OpenToolPDF-Setup-x.y.z.exe** from the [latest release](https://github.com/bhavkushwaha/OpenToolPDF/releases/latest) and run it.
It installs for your Windows account only, so it never needs admin rights, and it updates itself quietly whenever a new version is released.

### Web app and phones

Open the web app in your browser and install it:

- **Android (Chrome)**: menu ⋮ → **Install app** (or **Add to Home screen**). Afterwards you can share a PDF from any app to OpenToolPDF.
- **iPhone / iPad (Safari)**: Share button → **Add to Home Screen**.
- **Desktop (Chrome / Edge)**: the install icon at the right of the address bar.

The installed web app works offline and updates itself when a new version is deployed.

> Installed 0.2.2 or earlier "for all users" (in Program Files)? Uninstall it once from Windows Settings, then install the latest version. Updates stop asking for permission after that.

> The installer isn't code signed yet, so Windows may show "Windows protected your PC". Click **More info → Run anyway**.

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install          # installs dependencies and copies the PDF.js assets
npm run dev          # web app at http://localhost:5173
npm run desktop:dev  # desktop app with live reload
```

### Build

```bash
npm run build        # production web build in dist/ (host it on any static server)
npm run preview      # serve that build at http://localhost:4173 (offline mode and install work here)
npm run desktop      # build and launch the desktop app
npm run dist         # Windows installer in release/ (not published)
```

### Test

End-to-end tests open the production build in a browser and check the main flows: opening and searching, text recognition, compressing and passwords. They run on every pull request.

```bash
npm run build
npx playwright install chromium   # once
npm test
```

On Windows you can use the installed Edge instead of downloading a browser: `$env:PW_CHANNEL="msedge"; npm test`.

## How it is built

One web code base, many shells:

```
src/                  React + TypeScript UI (shared by every platform)
  pdf/                PDF.js engine, viewer hook, printing, page tools and conversions
  platform/           the only place that knows which platform we run on
  components/         toolbar, sidebar, search, dialogs, welcome screen
electron/             desktop shell: window, native open/save dialogs, "Open with"
pwa/                  service worker for the installable web app (offline, updates, share target)
public/               icon, sample PDF, PDF.js and text recognition runtime assets
e2e/                  end-to-end tests (Playwright)
scripts/              asset copy, sample PDF generator, screenshot helper
docs/                 screenshots and the Android plan
```

- **Rendering**: [Mozilla PDF.js](https://mozilla.github.io/pdf.js/), the engine inside Firefox.
- **Text recognition**: [Tesseract](https://github.com/tesseract-ocr/tesseract) through [tesseract.js](https://github.com/naptha/tesseract.js) (WebAssembly). The engine and English data ship with the desktop app; the web app downloads them the first time they're used, then keeps them for offline use.
- **Editing and conversions**: [pdf-lib](https://github.com/cantoo-scribe/pdf-lib) (the maintained fork with encryption support), loaded only when a page tool is used.
- **UI**: React 19, Vite, TypeScript, [Lucide](https://lucide.dev) icons. No UI framework, just one stylesheet with design tokens in `src/styles.css`.
- **Desktop**: Electron. The UI is served from a private `app://` scheme so it behaves exactly like the web build.
- **Android**: planned with Capacitor, reusing the same `dist/` build. See [docs/ANDROID.md](docs/ANDROID.md).

The UI never calls Electron or Capacitor directly. It talks to `src/platform/index.ts`,
so adding a platform means implementing one small interface.

## Roadmap

- [x] Web and desktop viewer
- [x] Windows installer with automatic updates
- [x] Tabs for several documents
- [x] Installable web app (PWA) for phones and desktops
- [x] Recent files, reopen at the last page, page layouts, presentation mode
- [x] Highlights, text notes, drawing and images saved into the PDF
- [x] Merge, split and reorder pages
- [x] Convert and optimise: compress, watermark, page numbers, headers and footers, pictures to and from PDF, passwords
- [x] Scanned PDFs made searchable with offline text recognition (OCR)
- [x] Polish: pinch to zoom on phones, keyboard-friendly dialogs, automatic tests
- [ ] 1.0: stable release
- [ ] Later: macOS and Linux releases, form filling and signatures, editable text from scans, Android app

## Hosting the web app

Run `npm run build` and serve the `dist/` folder from any static host. It must be served over HTTPS, which installing and offline mode need.

## Releases

See [docs/RELEASING.md](docs/RELEASING.md) for how versions, branches, pull requests and releases work.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). PDF.js is licensed under Apache 2.0.
