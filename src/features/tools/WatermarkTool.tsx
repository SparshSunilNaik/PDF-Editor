import { useState } from 'react';
import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import { call } from '../../engine/client';
import { embeddable, type Embeddable } from '../../lib/images';
import { parsePages, pdfBlob, RASTER } from '../../lib/files';
import { toAppError } from '../../lib/errors';
import type { WatermarkOptions } from '../../engine/ops/decorate';
import type { ToolMeta } from '../../registry/tools';
import { FileButton, takeFiles } from '../../ui/Dropzone';
import { ColorPicker, Range, Segmented } from '../../ui/controls';

export default function WatermarkTool({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions<Omit<WatermarkOptions, 'pages' | 'image'>>({ text: 'DRAFT', font: 'sans', size: 72, color: '#a3282e', opacity: 0.18, angle: -45, layout: 'center', imageScale: 0.4 });
  const [kind, setKind] = useState<'text' | 'image'>('text'), [pages, setPages] = useState(''), [logo, setLogo] = useState<(Embeddable & { name: string }) | null>(null), [err, setErr] = useState('');
  return (
    <BatchFlow tool={tool} about="Your own words or logo, on the pages you choose. We never add one of ours." action={() => 'Add watermark'}
      problem={() => (kind === 'image' && !logo ? 'Choose a logo image first.' : kind === 'text' && !o.text.trim() ? 'Type the watermark text first.' : null)}
      options={<>
        <Segmented label="Watermark" value={kind} onChange={setKind} options={[{ value: 'text', label: 'Text' }, { value: 'image', label: 'Logo' }]} />
        {kind === 'text' ? <>
          <div className="field"><label htmlFor="wm">Text</label><input id="wm" name="watermark" className="input" autoComplete="off" value={o.text} maxLength={80} onChange={(e) => set({ text: e.target.value })} /></div>
          <Range label="Size" min={14} max={180} step={2} value={o.size} onChange={(size) => set({ size })} format={(v) => `${v} pt`} />
          <ColorPicker label="Colour" value={o.color} onChange={(c) => set({ color: c ?? '#a3282e' })} />
        </> : <>
          <div className="row" style={{ alignItems: 'center' }}><FileButton accept={[...RASTER, 'svg']} multiple={false} className="btn line" onFiles={async (f) => { setErr(''); try { const r = await takeFiles(f, [...RASTER, 'svg']); if (r.ok[0]) setLogo({ ...(await embeddable(r.ok[0], 2000)), name: r.ok[0].name }); else setErr(r.errors[0] ?? ''); } catch (e) { setErr(toAppError(e).message); } }}>{logo ? 'Change logo' : 'Choose logo'}</FileButton><span className="hint filenames">{logo?.name}</span></div>
          {err ? <p className="error-text" role="alert">{err}</p> : null}
          <Range label="Width" min={0.05} max={1} step={0.05} value={o.imageScale} onChange={(imageScale) => set({ imageScale })} format={(v) => `${Math.round(v * 100)}% of page`} />
        </>}
        <Range label="Strength" min={0.05} max={1} step={0.01} value={o.opacity} onChange={(opacity) => set({ opacity })} format={(v) => `${Math.round(v * 100)}%`} />
        <Range label="Angle" min={-90} max={90} step={5} value={o.angle} onChange={(angle) => set({ angle })} format={(v) => `${v}°`} />
        <Segmented label="Layout" value={o.layout} onChange={(layout) => set({ layout })} options={[{ value: 'center', label: 'Once, centred' }, { value: 'tile', label: 'Repeated' }]} />
        <div className="field"><label htmlFor="wp">Pages</label><input id="wp" name="pages" className="input" autoComplete="off" placeholder="All pages, or 1-3, 5…" value={pages} onChange={(e) => setPages(e.target.value)} /></div>
      </>}
      run={{ each: async (f, c) => {
        const p = await openPdf(f); p.close();
        const b = await call('watermark', { bytes: p.bytes, o: { ...o, image: kind === 'image' ? logo : null, pages: pages.trim() ? parsePages(pages, p.count) : null } }, { signal: c.signal, onProgress: c.progress });
        return [{ name: outName(f, 'watermarked'), blob: pdfBlob(b) }];
      } }} />
  );
}
