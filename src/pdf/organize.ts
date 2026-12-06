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

async function lib() {
  return import('pdf-lib');
}

async function loadSources(sources: Uint8Array[]) {
  const { PDFDocument } = await lib();
  return Promise.all(
    sources.map(async (bytes, i) => {
      try {
        return await PDFDocument.load(bytes, { updateMetadata: false });
      } catch (e) {
        const msg = (e as Error).message || '';
        if (/encrypt/i.test(msg)) throw new Error(`File ${i + 1} is password protected. Page tools can't change protected PDFs yet.`);
        throw e;
      }
    }),
  );
}

/** Builds a new PDF with the pages in the given order. */
export async function buildPdf(sources: Uint8Array[], items: PageItem[]): Promise<Uint8Array> {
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
export async function pageSize(source: Uint8Array, index: number): Promise<{ width: number; height: number }> {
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
