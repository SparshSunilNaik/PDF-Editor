import { PDFName, PDFDict } from '@cantoo/pdf-lib';
import { loadPdf, savePdf } from '../pdf';

export type Metadata = { title: string; author: string; subject: string; keywords: string; creator: string; producer: string; created: string; modified: string; hasXmp: boolean };
const iso = (d: Date | undefined) => (d && !isNaN(+d) ? d.toISOString() : '');
const quiet = <T>(f: () => T): T | undefined => { try { return f(); } catch { return undefined; } };

export async function readMetadata({ bytes }: { bytes: Uint8Array }): Promise<Metadata> {
  const d = await loadPdf(bytes);
  return {
    title: quiet(() => d.getTitle()) ?? '', author: quiet(() => d.getAuthor()) ?? '', subject: quiet(() => d.getSubject()) ?? '',
    keywords: quiet(() => d.getKeywords()) ?? '', creator: quiet(() => d.getCreator()) ?? '', producer: quiet(() => d.getProducer()) ?? '',
    created: iso(quiet(() => d.getCreationDate())), modified: iso(quiet(() => d.getModificationDate())), hasXmp: d.catalog.has(PDFName.of('Metadata')),
  };
}

/** The XMP packet repeats the same facts in XML; leaving it would contradict or leak what was just changed. */
export async function writeMetadata({ bytes, set }: { bytes: Uint8Array; set: Pick<Metadata, 'title' | 'author' | 'subject' | 'keywords'> | null }) {
  const d = await loadPdf(bytes);
  const { context } = d;
  const xmp = d.catalog.get(PDFName.of('Metadata'));
  d.catalog.delete(PDFName.of('Metadata'));
  if (xmp && 'objectNumber' in xmp) context.delete(xmp as never);
  if (set) {
    d.setTitle(set.title); d.setAuthor(set.author); d.setSubject(set.subject);
    d.setKeywords(set.keywords.split(/[,;]/).map((s) => s.trim()).filter(Boolean));
    d.setModificationDate(new Date());
  } else {
    const info = context.trailerInfo.Info;
    if (info) { const dict = context.lookup(info); if (dict instanceof PDFDict) for (const k of dict.keys()) dict.delete(k); }
    for (const p of d.getPages()) for (const k of ['Metadata', 'PieceInfo', 'LastModified']) p.node.delete(PDFName.of(k));
    d.catalog.delete(PDFName.of('PieceInfo'));
  }
  return savePdf(d);
}
