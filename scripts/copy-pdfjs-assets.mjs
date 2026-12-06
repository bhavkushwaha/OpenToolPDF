// Copies the PDF.js runtime assets (CJK character maps, standard fonts, wasm
// decoders) into public/pdfjs so they ship with every build target.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const from = join(src, dir);
  if (existsSync(from)) cpSync(from, join(dest, dir), { recursive: true });
}
cpSync(join(src, 'web', 'images'), join(dest, 'images'), { recursive: true });
console.log('PDF.js assets copied to public/pdfjs');
