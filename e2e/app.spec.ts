import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** A page photo made in the browser: a JPEG with large printed words, or noise like a photo. */
async function picture(page: Page, kind: 'text' | 'photo', words = ''): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([kind, words]) => {
      const c = document.createElement('canvas');
      c.width = 1240;
      c.height = 1754;
      const g = c.getContext('2d')!;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      if (kind === 'text') {
        g.fillStyle = '#111';
        g.font = '64px Arial, sans-serif';
        words.split('\n').forEach((line, i) => g.fillText(line, 110, 260 + i * 120));
      } else {
        const img = g.createImageData(c.width, c.height);
        for (let i = 0; i < img.data.length; i += 4) {
          const p = i / 4;
          const x = p % c.width;
          const y = Math.floor(p / c.width);
          img.data[i] = (x * 255) / c.width;
          img.data[i + 1] = (y * 255) / c.height;
          img.data[i + 2] = Math.random() * 255;
          img.data[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
      }
      return c.toDataURL('image/jpeg', kind === 'text' ? 0.9 : 0.97).split(',')[1];
    },
    [kind, words] as const,
  );
  return Buffer.from(base64, 'base64');
}

/** Pictures to PDF from the welcome screen; the new PDF opens in a tab. */
async function pdfFromPicture(page: Page, image: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Pictures to PDF' }).click();
  await (await chooser).setFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer: image });
  await page.getByRole('button', { name: 'Create PDF' }).click();
  await expect(page.getByLabel('Page number')).toHaveValue('1');
}

async function openTools(page: Page) {
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByText('Convert & optimise…').click();
  return page.getByRole('dialog', { name: 'Convert and optimise' });
}

async function find(page: Page, text: string) {
  // Ctrl+F does nothing until the document has loaded (it reloads after a tool runs).
  const box = page.getByLabel('Find in document');
  await expect(async () => {
    await page.keyboard.press('Control+f');
    await expect(box).toBeVisible({ timeout: 1000 });
  }).toPass();
  await box.fill(text);
  await expect(page.locator('.viewer-container:not(.inactive) .textLayer .highlight').first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('opens the sample and finds text', async ({ page }) => {
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.getByLabel('Page number')).toHaveValue('1');
  await find(page, 'keyboard');
});

test('makes a scanned page searchable', async ({ page }) => {
  await pdfFromPicture(page, await picture(page, 'text', 'Quarterly report\nThe harvest was plentiful'));
  await expect(page.getByText('This looks like a scanned document')).toBeVisible();
  await page.locator('.scan-hint').getByRole('button', { name: 'Recognise text' }).click();
  const tools = page.getByRole('dialog', { name: 'Convert and optimise' });
  await tools.getByRole('button', { name: 'Recognise text' }).click();
  await expect(page.getByRole('alert')).toContainText('Text found on 1 page', { timeout: 90_000 });
  await find(page, 'harvest');
});

test('compresses a large picture and protects the file with a password', async ({ page }) => {
  await pdfFromPicture(page, await picture(page, 'photo'));
  const tools = await openTools(page);

  await tools.getByRole('button', { name: 'Compress' }).first().click();
  await tools.locator('.modal-actions').getByRole('button', { name: 'Compress' }).click();
  await expect(tools.locator('.tool-result')).toContainText('% smaller');

  await tools.getByRole('button', { name: 'Add a password' }).click();
  const fields = tools.locator('input[type=password]');
  await fields.nth(0).fill('open sesame');
  await fields.nth(1).fill('open sesame');
  const download = page.waitForEvent('download');
  await tools.getByRole('button', { name: 'Save protected copy' }).click();
  const saved = await (await download).path();
  const bytes = await readFile(saved);
  expect(bytes.toString('latin1')).toContain('/Encrypt');

  // The protected copy asks for its password, and opens with it.
  await page.keyboard.press('Escape');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open another PDF' }).click();
  await (await chooser).setFiles({ name: 'protected.pdf', mimeType: 'application/pdf', buffer: bytes });
  const ask = page.getByRole('dialog', { name: 'Password required' });
  await ask.getByLabel('Password').fill('open sesame');
  await ask.getByRole('button', { name: 'Unlock' }).click();
  await expect(ask).toBeHidden();
  await expect(page.getByRole('tab', { name: 'protected.pdf' })).toBeVisible();
});
