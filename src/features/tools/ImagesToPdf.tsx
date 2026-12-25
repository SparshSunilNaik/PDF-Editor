import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { call } from '../../engine/client';
import { embeddable } from '../../lib/images';
import { pdfBlob } from '../../lib/files';
import type { ImagePage, ImagePageOptions } from '../../engine/ops/layout';
import type { ToolMeta } from '../../registry/tools';
import { Range, Segmented } from '../../ui/controls';

export default function ImagesToPdf({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions<ImagePageOptions>({ fit: 'a4', margin: 24, orientation: 'auto' });
  return (
    <BatchFlow tool={tool} ordered action={(n) => (n > 1 ? `Make a ${n}-page PDF` : 'Make a PDF')}
      options={<>
        <Segmented label="Page size" value={o.fit} onChange={(fit) => set({ fit })} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }, { value: 'image', label: 'Same as image' }]} />
        {o.fit === 'image' ? null : <Segmented label="Direction" value={o.orientation} onChange={(orientation) => set({ orientation })} options={[{ value: 'auto', label: 'Match image' }, { value: 'portrait', label: 'Portrait' }, { value: 'landscape', label: 'Landscape' }]} />}
        <Range label="Margin" min={0} max={72} step={4} value={o.margin} onChange={(margin) => set({ margin })} format={(v) => (v ? `${v} pt` : 'None')} />
      </>}
      run={{ all: async (files, c) => {
        const images: ImagePage[] = [];
        for (const [i, f] of files.entries()) { c.signal.throwIfAborted(); c.progress({ done: i, total: files.length, label: 'Reading images' }); images.push(await embeddable(f, 6000)); }
        const b = await call('imagesToPdf', { images, o }, { signal: c.signal, onProgress: (p) => c.progress({ ...p, label: 'Placing images' }) });
        return [{ name: files.length === 1 ? outName(files[0]!, '') : 'images.pdf', blob: pdfBlob(b), note: `${files.length} ${files.length === 1 ? 'page' : 'pages'}` }];
      } }} />
  );
}
