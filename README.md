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

- **Smooth reading**: continuous scrolling, lazy rendering, crisp text at any zoom (10% to 2500%)
- **Thumbnails and outline** sidebar to jump around long documents
- **Find in document** with live highlighting, match case and whole word options
- **Zoom presets**: fit to width, fit to page, automatic, or Ctrl + mouse wheel around the pointer
- **Rotate**, **full screen**, **print** and **save a copy**
- **Light and dark themes**, plus **night pages** that soften the page colours for reading in the dark
- **Selectable text and working links** (internal links jump, external links open in your browser)
- **Password protected PDFs**
- **Drag and drop** anywhere, **Ctrl + O**, or "Open with" from your file manager (desktop)
- **Keyboard first**: press <kbd>?</kbd> for every shortcut
- **Responsive** layout that already works on phones and tablets

| Welcome | Search | Night pages |
| --- | --- | --- |
| ![Welcome screen](docs/screenshots/welcome-dark.png) | ![Search](docs/screenshots/search-light.png) | ![Night pages](docs/screenshots/night-dark.png) |

## Install

Download **OpenToolPDF-Setup-x.y.z.exe** from the [latest release](https://github.com/bhavkushwaha/OpenToolPDF/releases/latest) and run it.
It installs for your Windows account only, so it never needs admin rights, and it updates itself quietly whenever a new version is released.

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
npm run desktop      # build and launch the desktop app
npm run dist         # Windows installer in release/ (not published)
```

## How it is built

One web code base, many shells:

```
src/                  React + TypeScript UI (shared by every platform)
  pdf/                PDF.js engine, viewer hook, printing
  platform/           the only place that knows which platform we run on
  components/         toolbar, sidebar, search, dialogs, welcome screen
electron/             desktop shell: window, native open/save dialogs, "Open with"
public/               icon, sample PDF, PDF.js runtime assets
scripts/              asset copy, sample PDF generator, screenshot helper
docs/                 screenshots and the Android plan
```

- **Rendering**: [Mozilla PDF.js](https://mozilla.github.io/pdf.js/), the engine inside Firefox.
- **UI**: React 19, Vite, TypeScript, [Lucide](https://lucide.dev) icons. No UI framework, just one stylesheet with design tokens in `src/styles.css`.
- **Desktop**: Electron. The UI is served from a private `app://` scheme so it behaves exactly like the web build.
- **Android**: planned with Capacitor, reusing the same `dist/` build. See [docs/ANDROID.md](docs/ANDROID.md).

The UI never calls Electron or Capacitor directly. It talks to `src/platform/index.ts`,
so adding a platform means implementing one small interface.

## Roadmap

- [x] Web and desktop viewer
- [x] Windows installer with automatic updates
- [ ] Android app (Capacitor)
- [ ] Recent files
- [ ] Two page (book) layout
- [ ] Highlights, notes and form filling
- [ ] Merge, split and reorder pages

## Releases

See [docs/RELEASING.md](docs/RELEASING.md) for how versions, branches, pull requests and releases work.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). PDF.js is licensed under Apache 2.0.
