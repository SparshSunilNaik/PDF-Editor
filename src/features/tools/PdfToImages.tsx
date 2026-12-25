import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { freeCanvas, canvasBlob, openPdf, renderPage } from '../../lib/pdfjs';
import { parsePages, stem, type OutFile } from '../../lib/files';
import { MIME, type ImageFormat } from '../../engine/ops/image';
import { call } from '../../engine/client';
import type { ToolMeta } from '../../registry/tools';
import { Range, Segmented } from '../../ui/controls';

export default function PdfToImages({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ format: 'png' as ImageFormat, dpi: 150, quality: 0.88, pages: '' });
  return (
    <BatchFlow tool={tool} action={(n) => (n > 1 ? `Convert ${n} PDFs` : 'Convert to images')}
      options={<>
        <Segmented label="Format" value={o.format} onChange={(format) => set({ format })} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }, { value: 'webp', label: 'WebP' }]} />
        <Segmented label="Detail" value={o.dpi} onChange={(dpi) => set({ dpi })} options={[{ value: 96, label: 'Screen' }, { value: 150, label: 'Sharp' }, { value: 300, label: 'Print' }]} />
        <p className="hint">{o.dpi} dots per inch. {o.dpi === 300 ? 'Large files; long documents may take a while.' : 'An A4 page is about ' + Math.round(8.27 * o.dpi) + ' pixels wide.'}</p>
        {o.format === 'png' ? null : <Range label="Quality" min={0.4} max={1} step={0.02} value={o.quality} onChange={(quality) => set({ quality })} format={(v) => `${Math.round(v * 100)}%`} />}
        <div className="field"><label htmlFor="pages">Pages</label><input id="pages" className="input" name="pages" autoComplete="off" value={o.pages} placeholder="All pages, or 1-3, 5…" onChange={(e) => set({ pages: e.target.value })} /></div>
      </>}
      run={{ each: async (f, c) => {
        const pdf = await openPdf(f), out: OutFile[] = [];
        try {
          const pages = o.pages.trim() ? parsePages(o.pages, pdf.count) : Array.from({ length: pdf.count }, (_, i) => i), pad = String(pdf.count).length;
          for (const [i, n] of pages.entries()) {
            c.signal.throwIfAborted();
            c.progress({ done: i, total: pages.length, label: `page ${n + 1}` });
            const canvas = await renderPage(pdf.doc, n, { scale: o.dpi / 72, maxPixels: 40_000_000 }).promise;
            let blob = await canvasBlob(canvas, MIME[o.format], o.quality);
            if (blob.type !== MIME[o.format]) { // Safari cannot write WebP by itself
              const png = new Uint8Array(await (await canvasBlob(canvas, 'image/png')).arrayBuffer());
              blob = new Blob([(await call('image', { bytes: png, job: { format: o.format, quality: o.quality, background: '#ffffff' } })).bytes as BlobPart], { type: MIME[o.format] });
            }
            out.push({ name: pdf.count === 1 ? outName(f, '', o.format) : `${stem(f.name)}-page-${String(n + 1).padStart(pad, '0')}.${o.format}`, blob, note: `${canvas.width} × ${canvas.height} px` });
            freeCanvas(canvas);
          }
        } finally { pdf.close(); }
        return out;
      } }} />
  );
}
