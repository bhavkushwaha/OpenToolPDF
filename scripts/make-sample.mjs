// Generates public/sample.pdf, the "Try a sample" document shown on the
// welcome screen. Run with `npm run sample`.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sample.pdf');
const doc = await PDFDocument.create();
doc.setTitle('Welcome to OpenToolPDF');
doc.setAuthor('OpenToolPDF contributors');
doc.setSubject('A short tour of the viewer');

const sans = await doc.embedFont(StandardFonts.Helvetica);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const W = 595, H = 842; // A4
const coral = rgb(1, 0.416, 0.302), rose = rgb(0.91, 0.2, 0.353);
const ink = rgb(0.09, 0.1, 0.13), muted = rgb(0.42, 0.45, 0.5), soft = rgb(0.96, 0.95, 0.94);

function wrap(text, font, size, width) {
  const words = text.split(' '); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (font.widthOfTextAtSize(t, size) > width) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function para(page, text, x, y, { size = 12, font = sans, color = ink, width = W - 2 * x, lh = 1.55 } = {}) {
  for (const l of wrap(text, font, size, width)) { page.drawText(l, { x, y, size, font, color }); y -= size * lh; }
  return y;
}
function chrome(page, n, title) {
  page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: coral });
  page.drawText('OpenToolPDF', { x: 56, y: H - 40, size: 10, font: bold, color: rose });
  page.drawText(title, { x: W - 56 - sans.widthOfTextAtSize(title, 10), y: H - 40, size: 10, font: sans, color: muted });
  page.drawLine({ start: { x: 56, y: 48 }, end: { x: W - 56, y: 48 }, thickness: 0.5, color: rgb(0.88, 0.88, 0.88) });
  page.drawText(`Page ${n}`, { x: W - 56 - sans.widthOfTextAtSize(`Page ${n}`, 9), y: 32, size: 9, font: sans, color: muted });
}
function heading(page, text, y) {
  page.drawText(text, { x: 56, y, size: 26, font: bold, color: ink });
  page.drawRectangle({ x: 56, y: y - 14, width: 48, height: 4, color: coral });
  return y - 48;
}

// 1. Cover
{
  const p = doc.addPage([W, H]);
  p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.06, 0.067, 0.083) });
  p.drawCircle({ x: W - 60, y: H - 80, size: 220, color: coral, opacity: 0.9 });
  p.drawCircle({ x: W - 10, y: H - 260, size: 140, color: rose, opacity: 0.85 });
  p.drawCircle({ x: 80, y: 120, size: 60, color: coral, opacity: 0.25 });
  p.drawText('OPEN SOURCE  ·  PDF VIEWER', { x: 56, y: 420, size: 11, font: bold, color: coral });
  p.drawText('Welcome to', { x: 56, y: 370, size: 40, font: sans, color: rgb(1, 1, 1) });
  p.drawText('OpenToolPDF', { x: 56, y: 320, size: 52, font: bold, color: rgb(1, 1, 1) });
  para(p, 'A fast, private and good looking way to read PDFs on the web and on your desktop. Everything happens on your device; your files never leave it.', 56, 270, { size: 14, color: rgb(0.78, 0.8, 0.84), width: 400 });
  p.drawText('Scroll down or press the right arrow to begin the tour  ->', { x: 56, y: 80, size: 11, font: sans, color: rgb(0.6, 0.62, 0.67) });
}

// 2. Getting around
{
  const p = doc.addPage([W, H]); chrome(p, 2, 'Getting around');
  let y = heading(p, 'Getting around', H - 110);
  y = para(p, 'OpenToolPDF keeps the tools you use most within one click, and every one of them has a keyboard shortcut. Press ? at any time to see the full list.', 56, y);
  y -= 20;
  const rows = [
    ['Open a file', 'Ctrl + O, or drop a PDF anywhere'],
    ['Find text', 'Ctrl + F, then Enter / Shift + Enter'],
    ['Zoom in / out', 'Ctrl + Plus / Ctrl + Minus'],
    ['Fit to width', 'Ctrl + 0'],
    ['Next / previous page', 'Right / Left arrow, Page Down / Up'],
    ['First / last page', 'Home / End'],
    ['Toggle sidebar', 'Ctrl + B'],
    ['Rotate pages', 'R'],
    ['Full screen', 'F11'],
  ];
  for (const [i, [a, b]] of rows.entries()) {
    if (i % 2 === 0) p.drawRectangle({ x: 56, y: y - 10, width: W - 112, height: 30, color: soft });
    p.drawText(a, { x: 72, y, size: 12, font: bold, color: ink });
    p.drawText(b, { x: 280, y, size: 12, font: sans, color: muted });
    y -= 30;
  }
  y -= 24;
  para(p, 'Tip: hold Ctrl and use the mouse wheel to zoom around the pointer, just like in your browser.', 56, y, { color: muted, size: 11 });
}

// 3. Search
{
  const p = doc.addPage([W, H]); chrome(p, 3, 'Search');
  let y = heading(p, 'Find anything, instantly', H - 110);
  y = para(p, 'Press Ctrl + F and start typing. Every match is highlighted across the whole document and the counter shows where you are. Try searching for the word "ember" on this page: it appears three times.', 56, y);
  y -= 16;
  y = para(p, 'The ember glow of the welcome page sets the colour theme for the whole app. Coral and rose accents keep the chrome warm while the page itself stays neutral, so your documents always look the way their authors intended. An ember is small, but it carries the whole fire.', 56, y, { color: muted });
  y -= 24;
  p.drawRectangle({ x: 56, y: y - 70, width: W - 112, height: 90, color: soft, borderColor: coral, borderWidth: 1 });
  para(p, 'Search options: match case and whole words are one click away in the search bar. Results update as you type.', 76, y - 6, { width: W - 152 });
}

// 4. Features
{
  const p = doc.addPage([W, H]); chrome(p, 4, 'Features');
  let y = heading(p, 'Built for reading', H - 110);
  const feats = [
    ['Thumbnails and outline', 'Jump around long documents with page previews or the table of contents.'],
    ['Smooth zoom', 'From 10% to 2500%, with fit to width and fit to page presets.'],
    ['Light, dark and night pages', 'Dark mode for the interface, and an optional night mode that softens the pages too.'],
    ['Text selection and links', 'Copy text straight from the page; internal and external links just work.'],
    ['Password protected files', 'Encrypted PDFs open after you enter their password, locally.'],
    ['Print and save', 'Send the document to your printer or save a copy with one click.'],
  ];
  for (const [t, d] of feats) {
    p.drawCircle({ x: 64, y: y + 4, size: 5, color: coral });
    p.drawText(t, { x: 80, y, size: 14, font: bold, color: ink });
    y = para(p, d, 80, y - 20, { color: muted, width: W - 136 }) - 14;
  }
}

// 5. Chart
{
  const p = doc.addPage([W, H]); chrome(p, 5, 'Rendering');
  let y = heading(p, 'Sharp at every zoom level', H - 110);
  y = para(p, 'Pages are rendered with Mozilla PDF.js, the same engine that powers Firefox. Vector art like this chart stays crisp however far you zoom in.', 56, y);
  const base = y - 300, vals = [42, 68, 55, 90, 74, 110, 96];
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  for (let i = 0; i <= 4; i++) p.drawLine({ start: { x: 56, y: base + i * 60 }, end: { x: W - 56, y: base + i * 60 }, thickness: 0.4, color: rgb(0.85, 0.85, 0.85) });
  vals.forEach((v, i) => {
    const x = 80 + i * 66, h = v * 2.2;
    p.drawRectangle({ x, y: base, width: 40, height: h, color: i === 5 ? rose : coral, opacity: i === 5 ? 1 : 0.75 });
    p.drawText(labels[i], { x: x + 8, y: base - 18, size: 10, font: sans, color: muted });
    p.drawText(String(v), { x: x + 10, y: base + h + 6, size: 10, font: bold, color: ink });
  });
  para(p, 'Pages opened per day in a typical week (illustrative data).', 56, base - 50, { size: 10, color: muted });
}

// 6. Open source
{
  const p = doc.addPage([W, H]); chrome(p, 6, 'Open source');
  let y = heading(p, 'Yours to use and improve', H - 110);
  y = para(p, 'OpenToolPDF is MIT licensed and part of a growing family of open source tools that replace closed, per seat software for everyday work. It runs as a web app and a desktop app today, and the same code base is ready to become an Android app.', 56, y);
  y -= 12;
  para(p, 'Found a bug or have an idea? Open an issue or a pull request. Contributions of every size are welcome.', 56, y, { color: muted });
  p.drawRectangle({ x: 56, y: 140, width: W - 112, height: 80, color: rgb(0.06, 0.067, 0.083) });
  p.drawText('Thanks for reading!', { x: 80, y: 186, size: 20, font: bold, color: rgb(1, 1, 1) });
  p.drawText('Now open one of your own PDFs with Ctrl + O.', { x: 80, y: 162, size: 12, font: sans, color: coral });
}

writeFileSync(out, await doc.save());
console.log('Wrote', out);
