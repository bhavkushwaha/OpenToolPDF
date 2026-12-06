/**
 * Page operations (reorder, rotate, delete, insert, merge, split), done on
 * the device with pdf-lib. pdf-lib is loaded only when these tools are used.
 */

/** One page in the organiser: a page of one of the source files, or a blank page. */
export interface PageItem {
  id: string;
  /** Index into the list of source files. */
  src: number;
  /** Zero-based page index in that source (ignored for blank pages). */
  index: number;
  /** Extra clockwise rotation in degrees (0, 90, 180, 270). */
  rotate: number;
  blank?: { width: number; height: number };
}

const A4: [number, number] = [595.28, 841.89];

let counter = 0;
export const newItemId = () => `p${Date.now().toString(36)}${counter++}`;

export async function lib() {
  return import('@cantoo/pdf-lib');
}

/** A PDF to read, with the password it was opened with if it has one. */
export type Source = Uint8Array | { data: Uint8Array; password?: string };

export async function loadPdf(source: Source, label = 'This file') {
  const { PDFDocument } = await lib();
  const { data, password } = source instanceof Uint8Array ? { data: source, password: undefined } : source;
  try {
    return await PDFDocument.load(data, { updateMetadata: false, password });
  } catch (e) {
    const msg = (e as Error).message || '';
    if (/encrypt|password/i.test(msg)) throw new Error(`${label} is password protected. Open it with its password first.`);
    throw e;
  }
}

async function loadSources(sources: Source[]) {
  return Promise.all(sources.map((s, i) => loadPdf(s, sources.length > 1 ? `File ${i + 1}` : 'This file')));
}

/** Builds a new PDF with the pages in the given order. */
export async function buildPdf(sources: Source[], items: PageItem[]): Promise<Uint8Array> {
  const { PDFDocument, degrees } = await lib();
  const docs = await loadSources(sources);
  const out = await PDFDocument.create();
  for (const item of items) {
    if (item.blank) {
      out.addPage([item.blank.width, item.blank.height]);
      continue;
    }
    const [page] = await out.copyPages(docs[item.src], [item.index]);
    if (item.rotate) page.setRotation(degrees((page.getRotation().angle + item.rotate) % 360));
    out.addPage(page);
  }
  return out.save();
}

/** Size of a page in points, used to make blank pages match their neighbours. */
export async function pageSize(source: Source, index: number): Promise<{ width: number; height: number }> {
  try {
    const [doc] = await loadSources([source]);
    const p = doc.getPage(index);
    return p.getSize();
  } catch {
    return { width: A4[0], height: A4[1] };
  }
}

/** Splits a list of pages into groups of `every` pages. */
export function chunk<T>(list: T[], every: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += every) out.push(list.slice(i, i + every));
  return out;
}
