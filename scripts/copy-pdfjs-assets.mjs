// Copies runtime assets into public/ so they ship with every build target:
// - PDF.js: CJK character maps, standard fonts, wasm decoders, editor icons
// - Text recognition (OCR): the tesseract.js worker, its engine and English data
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');

const src = join(modules, 'pdfjs-dist');
const dest = join(root, 'public', 'pdfjs');
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  const from = join(src, dir);
  if (existsSync(from)) cpSync(from, join(dest, dir), { recursive: true });
}
cpSync(join(src, 'web', 'images'), join(dest, 'images'), { recursive: true });
console.log('PDF.js assets copied to public/pdfjs');

const ocr = join(root, 'public', 'ocr');
mkdirSync(ocr, { recursive: true });
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // The engine in the three builds tesseract.js picks from, by CPU support.
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];
for (const [from, to] of files) {
  const file = join(modules, from);
  if (existsSync(file)) cpSync(file, join(ocr, to));
  else console.warn(`OCR asset missing: ${from}`);
}
console.log('OCR assets copied to public/ocr');
