import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import type { ToolMeta } from '../../registry/tools';
import { ToolPage } from '../../flows/ToolPage';
import { Results } from '../../flows/Results';
import { Dropzone } from '../../ui/Dropzone';
import { NumberField, Notice, Segmented } from '../../ui/controls';
import { dimensions, rasterBytes } from '../../lib/images';
import { clearFiles, peekFiles } from '../../lib/handoff';
import { clamp, HANDLE_DIR, type Box, type Handle } from '../../lib/geometry';
import { toAppError } from '../../lib/errors';
import type { AppFile, OutFile } from '../../lib/files';
import { runImage, sameFormat } from './ImageTools';

const RATIOS = [{ value: 0, label: 'Free' }, { value: 1, label: 'Square' }, { value: 4 / 3, label: '4:3' }, { value: 16 / 9, label: '16:9' }, { value: 35 / 45, label: 'Passport' }];
type Loaded = { file: AppFile; url: string; w: number; h: number; bytes: Uint8Array };
export default function CropTool({ tool }: { tool: ToolMeta }) {
  const [im, setIm] = useState<Loaded | null>(null), [box, setBox] = useState<Box>({ x: 0, y: 0, w: 1, h: 1 }), [ratio, setRatio] = useState(0), [out, setOut] = useState<OutFile | null>(null), [err, setErr] = useState<string[]>([]), [busy, setBusy] = useState(false), ref = useRef<SVGSVGElement>(null);
  const open = async (f: AppFile) => { setErr([]); try { const bytes = await rasterBytes(f), d = await dimensions(bytes); setIm({ file: f, bytes, ...d, url: URL.createObjectURL(new Blob([bytes as BlobPart])) }); setBox({ x: d.w * 0.1, y: d.h * 0.1, w: d.w * 0.8, h: d.h * 0.8 }); setRatio(0); } catch (e) { setErr([toAppError(e).message]); } };
  useEffect(() => { const [f] = peekFiles(); clearFiles(); if (f) void open(f); }, []);
  useEffect(() => () => { if (im) URL.revokeObjectURL(im.url); }, [im]);
  if (!im) return <ToolPage tool={tool}><Dropzone accept={tool.accept} multiple={false} onFiles={([f]) => f && open(f)} errors={err} title="Drop your image on the sheet" /></ToolPage>;
  if (out) return <ToolPage tool={tool}><Results files={[out]} zipName="crop.zip" onAgain={() => { setOut(null); setIm(null); }} keepOptions={() => setOut(null)} /></ToolPage>;
  const fit = (b: Box): Box => { const w = clamp(b.w, 1, im.w), h = clamp(b.h, 1, im.h); return { w, h, x: clamp(b.x, 0, im.w - w), y: clamp(b.y, 0, im.h - h) }; };
  const setR = (r: number) => { setRatio(r); if (r) { const w = Math.min(box.w, im.w, im.h * r), h = w / r; setBox(fit({ x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h })); } };
  const start = (e: RPE, h: Handle | 'move') => {
    e.preventDefault(); e.stopPropagation(); const r = ref.current!.getBoundingClientRect(), k = im.w / r.width, b0 = box, x0 = e.clientX, y0 = e.clientY;
    const mv = (m: PointerEvent) => {
      const dx = (m.clientX - x0) * k, dy = (m.clientY - y0) * k;
      if (h === 'move') return setBox(fit({ ...b0, x: b0.x + dx, y: b0.y + dy }));
      const [hx, hy] = HANDLE_DIR[h], ax = hx < 0 ? b0.x + b0.w : b0.x, ay = hy < 0 ? b0.y + b0.h : b0.y;
      let w = clamp(b0.w + dx * hx, 8, hx < 0 ? ax : im.w - ax), ht = clamp(b0.h + dy * hy, 8, hy < 0 ? ay : im.h - ay);
      if (ratio) { if (!hx) w = ht * ratio; const mw = Math.min(hx < 0 ? ax : im.w - ax, (hy < 0 ? ay : im.h - ay) * ratio); w = Math.min(w, mw); ht = w / ratio; }
      setBox({ x: hx < 0 ? ax - w : ax, y: hy < 0 ? ay - ht : ay, w, h: ht });
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  const run = async () => { setBusy(true); const c = { x: Math.round(box.x), y: Math.round(box.y), w: Math.max(1, Math.round(box.w)), h: Math.max(1, Math.round(box.h)) }; try { setOut(await runImage({ ...im.file, bytes: im.bytes, kind: im.file.kind === 'svg' ? 'png' : im.file.kind }, { crop: c, format: sameFormat(im.file), quality: 0.94, background: '#ffffff' }, 'cropped')); } catch (e) { setErr([toAppError(e).message]); } setBusy(false); };
  const u = im.w / 100, set = (p: Partial<Box>) => { let b = { ...box, ...p }; if (ratio && p.w) b.h = p.w / ratio; if (ratio && p.h) b.w = p.h * ratio; setBox(fit(b)); };
  return (
    <ToolPage tool={tool}>
      <div className="bench wide-left">
        <div className="crop" style={{ aspectRatio: `${im.w} / ${im.h}`, maxWidth: `calc(66dvh * ${im.w / im.h})` }}><img src={im.url} alt={`Preview of ${im.file.name}`} width={im.w} height={im.h} />
          <svg ref={ref} viewBox={`0 0 ${im.w} ${im.h}`} aria-hidden><path fillRule="evenodd" className="shade" d={`M0 0H${im.w}V${im.h}H0ZM${box.x} ${box.y}V${box.y + box.h}H${box.x + box.w}V${box.y}Z`} /><rect className="crop-box" x={box.x} y={box.y} width={box.w} height={box.h} onPointerDown={(e) => start(e, 'move')} />
            {(Object.keys(HANDLE_DIR) as Handle[]).map((h) => { const [a, b] = HANDLE_DIR[h], x = box.x + ((a + 1) / 2) * box.w, y = box.y + ((b + 1) / 2) * box.h; return <g key={h} onPointerDown={(e) => start(e, h)} style={{ cursor: `${h}-resize` }}><circle cx={x} cy={y} r={u * 3.6} fill="transparent" /><rect className="crop-h" x={x - u} y={y - u} width={u * 2} height={u * 2} /></g>; })}</svg></div>
        <section className="bench-options" aria-label="Settings">
          <Segmented label="Shape" value={ratio} onChange={setR} options={RATIOS} />
          <div className="pos full"><NumberField compact label="Left" value={Math.round(box.x)} suffix="px" onChange={(x) => set({ x })} /><NumberField compact label="Top" value={Math.round(box.y)} suffix="px" onChange={(y) => set({ y })} /><NumberField compact label="Width" value={Math.round(box.w)} min={1} max={im.w} suffix="px" onChange={(w) => set({ w })} /><NumberField compact label="Height" value={Math.round(box.h)} min={1} max={im.h} suffix="px" onChange={(h) => set({ h })} /></div>
          <p className="hint num">The original is {im.w} × {im.h} px.</p>{err.map((e) => <Notice key={e} tone="bad">{e}</Notice>)}
          <div className="runbar"><button type="button" className="btn primary big" disabled={busy} onClick={run}>{busy ? 'Cropping…' : 'Crop'}</button><button type="button" className="btn big" onClick={() => setIm(null)}>Use another image</button></div>
        </section>
      </div>
    </ToolPage>
  );
}
