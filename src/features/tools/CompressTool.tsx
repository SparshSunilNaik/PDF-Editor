import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import { call } from '../../engine/client';
import { formatBytes, pdfBlob } from '../../lib/files';
import type { CompressLevel } from '../../engine/ops/compress';
import type { ToolMeta } from '../../registry/tools';
import { Segmented } from '../../ui/controls';

const ABOUT: Record<CompressLevel, string> = {
  lossless: 'Repacks the file without touching pictures or text. Nothing changes on the page.',
  balanced: 'Also recompresses large pictures. Fine for screens and ordinary printing.',
  small: 'Shrinks pictures firmly. You may see softness when you zoom in.',
};
export default function CompressTool({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ level: 'balanced' as CompressLevel });
  return (
    <BatchFlow tool={tool} action={(n) => (n > 1 ? `Compress ${n} PDFs` : 'Compress')}
      options={<><Segmented label="How small?" value={o.level} onChange={(level) => set({ level })} options={[{ value: 'lossless', label: 'No loss' }, { value: 'balanced', label: 'Balanced' }, { value: 'small', label: 'Smallest' }]} /><p>{ABOUT[o.level]}</p><p className="hint">Text always stays sharp and selectable. PDFs that are mostly text are often as small as they can be.</p></>}
      run={{ each: async (f, c) => {
        const p = await openPdf(f); p.close();
        const r = await call('compress', { bytes: p.bytes, level: o.level }, { signal: c.signal, onProgress: c.progress });
        const saved = 1 - r.bytes.length / f.size;
        if (!r.changed || saved < 0.01) return [{ name: f.name, blob: pdfBlob(p.bytes), note: 'Already as small as this setting can make it, so it is unchanged' }];
        return [{ name: outName(f, 'compressed'), blob: pdfBlob(r.bytes), note: `${Math.round(saved * 100)}% smaller than ${formatBytes(f.size)}` }];
      } }} />
  );
}
