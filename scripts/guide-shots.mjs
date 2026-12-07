// Dev helper: captures the screenshots used by the user guide in README.md.
// Build first, then serve the build and run this script:
//   npm run build
//   npx vite preview --port 4173
//   node scripts/guide-shots.mjs            (PW_CHANNEL=msedge to use Edge)
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..', 'docs', 'guide');
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function fresh({ dark = false, mobile = false } = {}) {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: dark ? 'dark' : 'light',
    acceptDownloads: true,
  });
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Try a sample' }).waitFor();
  return page;
}

const shot = async (page, name, clip) => {
  await wait(700);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), clip });
  console.log('captured', name);
};

async function zoom(page, label) {
  await page.getByRole('button', { name: 'Zoom level' }).click();
  await page.locator('.menu').getByText(label, { exact: true }).click();
  await wait(400);
}

async function sample(page, fit = 'Fit to page') {
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await page.locator('.viewer-container:not(.inactive) .page canvas').first().waitFor();
  if (fit) await zoom(page, fit);
  await wait(600);
}

const sidebar = (page) => page.getByRole('button', { name: 'Toggle sidebar (Ctrl+B)' }).click();

async function menu(page, item) {
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByText(item, { exact: true }).click();
}

/** A page photo made in the browser: printed words, or a colourful photo. */
async function picture(page, kind, words = '') {
  const b64 = await page.evaluate(
    ([kind, words]) => {
      const c = document.createElement('canvas');
      c.width = 1240;
      c.height = 1754;
      const g = c.getContext('2d');
      if (kind === 'text') {
        g.fillStyle = '#f4f1ea';
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#1b1b1b';
        g.font = 'bold 72px Georgia, serif';
        g.fillText(words.split('\n')[0], 110, 230);
        g.font = '44px Georgia, serif';
        words.split('\n').slice(1).forEach((line, i) => g.fillText(line, 110, 360 + i * 78));
      } else {
        const grad = g.createLinearGradient(0, 0, c.width, c.height);
        grad.addColorStop(0, '#ff6a4d');
        grad.addColorStop(0.5, '#e8335a');
        grad.addColorStop(1, '#3b2a7a');
        g.fillStyle = grad;
        g.fillRect(0, 0, c.width, c.height);
        for (let i = 0; i < 40; i++) {
          g.fillStyle = `hsla(${(i * 37) % 360}, 80%, 70%, 0.35)`;
          g.beginPath();
          g.arc((i * 211) % c.width, (i * 347) % c.height, 60 + ((i * 53) % 180), 0, Math.PI * 2);
          g.fill();
        }
      }
      return c.toDataURL('image/jpeg', 0.92).split(',')[1];
    },
    [kind, words],
  );
  return Buffer.from(b64, 'base64');
}

const LETTER = `Quarterly report
Sales grew in every region this quarter, led by
the new online store and strong repeat orders.
Costs stayed flat while delivery times improved.
Next quarter we open two new warehouses and
expand the support team to cover weekends.`;

async function picturesToPdf(page, files) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Pictures to PDF' }).first().click();
  await (await chooser).setFiles(files);
  await page.getByRole('dialog', { name: 'Pictures to PDF' }).waitFor();
}

// ---------------------------------------------------------------- Shots

{
  const page = await fresh();
  await wait(1500); // let the welcome animation finish
  await shot(page, 'welcome');
  await sample(page);

  // Sidebar with thumbnails (open by default on wide windows)
  await zoom(page, '100%');
  await page.keyboard.press('ArrowRight');
  await shot(page, 'sidebar');
  await page.getByRole('tab', { name: 'Outline' }).click();
  await shot(page, 'outline');
  await page.getByRole('tab', { name: 'Pages' }).click();

  // Zoom menu
  await page.getByRole('button', { name: 'Zoom level' }).click();
  await shot(page, 'zoom');
  await page.keyboard.press('Escape');
  await page.mouse.click(640, 500);

  // Search
  await page.keyboard.press('Control+f');
  await page.getByLabel('Find in document').fill('shortcut');
  await page.locator('.textLayer .highlight').first().waitFor();
  await shot(page, 'search');
  await page.keyboard.press('Escape');

  // Layout: two pages
  await menu(page, 'Two pages');
  await zoom(page, 'Fit to page');
  await shot(page, 'layout');
  await menu(page, 'Continuous scroll');
  await zoom(page, '100%');

  // More menu
  await page.getByRole('button', { name: 'More' }).click();
  await shot(page, 'menu');
  await page.keyboard.press('Escape');

  // Properties
  await menu(page, 'Document properties');
  await shot(page, 'properties');
  await page.keyboard.press('Escape');

  // Keyboard shortcuts
  await page.keyboard.press('Shift+?');
  await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
  await shot(page, 'shortcuts');
  await page.keyboard.press('Escape');


  // Annotate: highlight a line and draw on the page
  await page.keyboard.press('e');
  await page.getByRole('toolbar', { name: 'Annotation tools' }).waitFor();
  await page.getByRole('button', { name: 'Highlight text', exact: true }).click();
  await page.getByLabel('Page number').fill('2');
  await page.getByLabel('Page number').press('Enter');
  await wait(800);
  const line = page.locator('.viewer-container:not(.inactive) .page[data-page-number="2"] .textLayer span', { hasText: 'keeps the tools' }).first();
  const lb = await line.boundingBox();
  await page.mouse.move(lb.x + 2, lb.y + lb.height / 2);
  await page.mouse.down();
  await page.mouse.move(lb.x + lb.width - 2, lb.y + lb.height / 2, { steps: 12 });
  await page.mouse.up();
  await wait(400);
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  const x0 = lb.x + 380;
  const y0 = lb.y + 380;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 0; i <= 36; i++) await page.mouse.move(x0 + Math.cos((i / 36) * Math.PI * 2) * 150, y0 + Math.sin((i / 36) * Math.PI * 2) * 34, { steps: 2 });
  await page.mouse.up();
  await shot(page, 'annotate');
  await page.getByRole('button', { name: 'Done annotating' }).click();

  // Organise pages
  await menu(page, 'Organise pages');
  await page.locator('.organizer canvas').first().waitFor();
  await page.getByLabel('Select page 2').click();
  await page.getByLabel('Select page 3').click({ modifiers: ['Control'] });
  await shot(page, 'organise');
  await page.keyboard.press('Escape');

  // Tabs: open a second document
  await page.context().close();
}

{
  // Pictures to PDF, scans and text recognition
  const page = await fresh();
  const scan = await picture(page, 'text', LETTER);
  const photo = await picture(page, 'photo');
  await picturesToPdf(page, [
    { name: 'report-scan.jpg', mimeType: 'image/jpeg', buffer: scan },
    { name: 'holiday.jpg', mimeType: 'image/jpeg', buffer: photo },
  ]);
  await shot(page, 'pictures-to-pdf');
  await page.getByRole('dialog', { name: 'Pictures to PDF' }).locator('button[aria-label^="Remove"]').last().click().catch(() => {});
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await page.locator('.scan-hint').waitFor();
  await shot(page, 'scan-hint');
  await page.locator('.scan-hint').getByRole('button', { name: 'Recognise text' }).click();
  const tools = page.getByRole('dialog', { name: 'Convert and optimise' });
  await shot(page, 'ocr');
  await tools.getByRole('button', { name: 'Recognise text' }).click();
  await page.getByRole('alert').filter({ hasText: 'Text found' }).waitFor({ timeout: 120_000 });
  await page.getByRole('alert').waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {});
  await page.getByLabel('Page number').waitFor();
  await wait(800);
  await page.keyboard.press('Control+f');
  await page.getByLabel('Find in document').fill('warehouses');
  await page.locator('.textLayer .highlight').first().waitFor();
  await shot(page, 'ocr-search');
  await page.keyboard.press('Escape');

  // Tabs: open the sample as a second document
  const sampleBytes = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await (await fetch('sample.pdf')).arrayBuffer()))));
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open another PDF' }).click();
  await (await chooser).setFiles({ name: 'Welcome to OpenToolPDF.pdf', mimeType: 'application/pdf', buffer: sampleBytes });
  await page.locator('.viewer-container:not(.inactive) .page canvas').first().waitFor();
  await shot(page, 'tabs');
  await page.context().close();
}

{
  // Convert & optimise panels, on a picture-heavy file
  const page = await fresh();
  const photo = await picture(page, 'photo');
  await picturesToPdf(page, [{ name: 'brochure.jpg', mimeType: 'image/jpeg', buffer: photo }]);
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await page.locator('.viewer-container:not(.inactive) .page canvas').first().waitFor();
  await page.locator('.scan-hint').getByRole('button', { name: /dismiss|not now|close/i }).click().catch(() => {});
  await menu(page, 'Convert & optimise…');
  const tools = page.getByRole('dialog', { name: 'Convert and optimise' });
  await tools.getByRole('button', { name: 'Compress' }).first().click();
  await tools.locator('.modal-actions').getByRole('button', { name: 'Compress' }).click();
  await tools.locator('.tool-result').waitFor();
  await shot(page, 'compress');
  await tools.getByRole('button', { name: 'Watermark' }).click();
  await shot(page, 'watermark');
  await tools.getByRole('button', { name: 'Page numbers' }).click();
  await shot(page, 'page-numbers');
  await tools.getByRole('button', { name: 'Header & footer' }).click();
  await shot(page, 'header-footer');
  await tools.getByRole('button', { name: 'Save as pictures' }).click();
  await shot(page, 'save-as-pictures');
  await tools.getByRole('button', { name: 'Add a password' }).click();
  await shot(page, 'password');
  await page.context().close();
}

{
  // Watermark and page numbers applied to the sample
  const page = await fresh();
  await sample(page);
  await menu(page, 'Convert & optimise…');
  const tools = page.getByRole('dialog', { name: 'Convert and optimise' });
  await tools.getByRole('button', { name: 'Watermark' }).click();
  await tools.locator('.modal-actions').getByRole('button').last().click();
  await tools.waitFor({ state: 'hidden' });
  await page.locator('.viewer-container:not(.inactive) .page canvas').first().waitFor();
  await page.keyboard.press('ArrowRight');
  await shot(page, 'watermark-result');
  await page.context().close();
}

{
  // Merge two PDFs
  const page = await fresh();
  const sampleBytes = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await (await fetch('sample.pdf')).arrayBuffer()))));
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Merge PDFs' }).click();
  await (await chooser).setFiles([
    { name: 'Welcome to OpenToolPDF.pdf', mimeType: 'application/pdf', buffer: sampleBytes },
    { name: 'Appendix.pdf', mimeType: 'application/pdf', buffer: sampleBytes },
  ]);
  await page.locator('.organizer canvas').first().waitFor();
  await shot(page, 'merge');
  await page.context().close();
}

{
  // Presentation, dark theme, night pages
  const page = await fresh({ dark: true });
  await sample(page);
  await menu(page, 'Night pages');
  await shot(page, 'night');
  await menu(page, 'Night pages');
  await page.keyboard.press('F5');
  await wait(800);
  await page.keyboard.press('ArrowRight');
  await shot(page, 'presentation');
  await page.keyboard.press('Escape');
  await page.context().close();
}

{
  // Phone
  const page = await fresh({ mobile: true });
  await sample(page, null);
  await shot(page, 'phone');
  await page.context().close();
}

await browser.close();
