import { BatchFlow, outName, useOptions, type RunCtx } from '../../flows/BatchFlow';
import { call } from '../../engine/client';
import { rasterBytes } from '../../lib/images';
import { MIME, type ImageFormat, type ImageJob } from '../../engine/ops/image';
import { formatBytes, type AppFile, type OutFile } from '../../lib/files';
import type { ToolMeta } from '../../registry/tools';
import { Check, NumberField, Range, Segmented } from '../../ui/controls';

const FORMATS = [{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }, { value: 'webp', label: 'WebP' }] as const;
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** Keep the file's own type when we can write it; anything else becomes PNG, which loses nothing. */
export const sameFormat = (f: AppFile): ImageFormat => (f.kind === 'jpg' || f.kind === 'webp' || f.kind === 'png' ? f.kind : 'png');
export async function runImage(f: AppFile, job: ImageJob, suffix: string, c?: RunCtx): Promise<OutFile> {
  c?.progress({ done: 0, total: 0 });
  const r = await call('image', { bytes: await rasterBytes(f), job }, { signal: c?.signal });
  return { name: outName(f, suffix, job.format), blob: new Blob([r.bytes as BlobPart], { type: MIME[job.format] }), note: `${r.w} × ${r.h} px` };
}

function Convert({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ format: 'jpg' as ImageFormat, quality: 0.9 });
  return <BatchFlow tool={tool} action={(n) => `Convert ${n > 1 ? `${n} images` : 'image'} to ${o.format === 'webp' ? 'WebP' : o.format.toUpperCase()}`}
    options={<><Segmented label="Convert to" value={o.format} onChange={(format) => set({ format })} options={[...FORMATS]} />
      {o.format === 'png' ? <p className="hint">PNG keeps every pixel and transparency. Photos become large.</p> : <Range label="Quality" min={0.3} max={1} step={0.02} value={o.quality} onChange={(quality) => set({ quality })} format={pct} />}
      {o.format === 'jpg' ? <p className="hint">JPG has no transparency, so clear areas turn white. Animations keep their first frame.</p> : null}</>}
    run={{ each: async (f, c) => [await runImage(f, { format: o.format, quality: o.quality, background: '#ffffff' }, '', c)] }} />;
}
function Resize({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ mode: 'percent' as 'percent' | 'fit', percent: 50, w: 1200, h: 1200, enlarge: false });
  return <BatchFlow tool={tool} action={(n) => (n > 1 ? `Resize ${n} images` : 'Resize')}
    options={<><Segmented label="Resize by" value={o.mode} onChange={(mode) => set({ mode })} options={[{ value: 'percent', label: 'Percentage' }, { value: 'fit', label: 'Pixels' }]} />
      {o.mode === 'percent' ? <Range label="Scale" min={5} max={200} step={5} value={o.percent} onChange={(percent) => set({ percent })} format={(v) => `${v}%`} />
        : <><div className="row"><NumberField label="Widest" value={o.w} min={1} max={16000} suffix="px" onChange={(v) => set({ w: Math.round(v) })} /><NumberField label="Tallest" value={o.h} min={1} max={16000} suffix="px" onChange={(v) => set({ h: Math.round(v) })} /></div><p className="hint">Images are fitted inside this box. Proportions never change.</p><Check checked={o.enlarge} onChange={(enlarge) => set({ enlarge })}>Enlarge smaller images too</Check></>}</>}
    run={{ each: async (f, c) => [await runImage(f, { format: sameFormat(f), quality: 0.92, background: '#ffffff', resize: o.mode === 'percent' ? { mode: 'percent', percent: o.percent } : { mode: 'fit', w: o.w, h: o.h, enlarge: o.enlarge } }, 'resized', c)] }} />;
}
function Rotate({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ rotate: 90 as 0 | 90 | 180 | 270, flipH: false, flipV: false });
  return <BatchFlow tool={tool} action={(n) => (n > 1 ? `Turn ${n} images` : 'Apply')} problem={() => (!o.rotate && !o.flipH && !o.flipV ? 'Choose a turn or a flip.' : null)}
    options={<><Segmented label="Turn clockwise" value={o.rotate} onChange={(rotate) => set({ rotate })} options={([0, 90, 180, 270] as const).map((v) => ({ value: v, label: v ? `${v}°` : 'None' }))} /><Check checked={o.flipH} onChange={(flipH) => set({ flipH })}>Mirror left to right</Check><Check checked={o.flipV} onChange={(flipV) => set({ flipV })}>Flip top to bottom</Check></>}
    run={{ each: async (f, c) => [await runImage(f, { format: sameFormat(f), quality: 0.94, background: '#ffffff', rotate: o.rotate, flipH: o.flipH, flipV: o.flipV }, 'turned', c)] }} />;
}
function Compress({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ format: 'webp' as 'jpg' | 'webp', quality: 0.7, cap: true });
  return <BatchFlow tool={tool} action={(n) => (n > 1 ? `Compress ${n} images` : 'Compress')}
    options={<><Range label="Quality" min={0.2} max={0.95} step={0.05} value={o.quality} onChange={(quality) => set({ quality })} format={pct} /><Segmented label="Save as" value={o.format} onChange={(format) => set({ format })} options={[{ value: 'webp', label: 'WebP (smaller)' }, { value: 'jpg', label: 'JPG (opens anywhere)' }]} /><Check checked={o.cap} onChange={(cap) => set({ cap })} hint="Enough for a full screen.">Shrink anything over 2560 px</Check></>}
    run={{ each: async (f, c) => {
      const r = await runImage(f, { format: o.format, quality: o.quality, background: '#ffffff', resize: o.cap ? { mode: 'fit', w: 2560, h: 2560, enlarge: false } : undefined }, 'compressed', c);
      if (r.blob.size >= f.size) return [{ name: f.name, blob: new Blob([f.bytes as BlobPart], { type: f.kind === 'jpg' ? 'image/jpeg' : `image/${f.kind}` }), note: 'The original is already smaller, so it is unchanged' }];
      return [{ ...r, note: `${Math.round((1 - r.blob.size / f.size) * 100)}% smaller than ${formatBytes(f.size)}` }];
    } }} />;
}
const VIEWS = { 'convert-image': Convert, 'resize-image': Resize, 'rotate-image': Rotate, 'compress-image': Compress } as Record<string, typeof Convert>;
export default function ImageTools({ tool }: { tool: ToolMeta }) { const V = VIEWS[tool.id]!; return <V tool={tool} />; }
