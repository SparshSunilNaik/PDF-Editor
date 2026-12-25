import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import { call } from '../../engine/client';
import { pdfBlob } from '../../lib/files';
import type { NumberOptions } from '../../engine/ops/decorate';
import type { ToolMeta } from '../../registry/tools';
import { Check, ColorPicker, NumberField, Range, Segmented } from '../../ui/controls';

const SPOTS: NumberOptions['position'][] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
export default function PageNumbersTool({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions<NumberOptions>({ position: 'bottom-center', format: '{n}', start: 1, skipFirst: false, font: 'serif', size: 11, color: '#2b2320', margin: 32 });
  return (
    <BatchFlow tool={tool} action={() => 'Number the pages'}
      options={<>
        <fieldset className="field"><legend>Position</legend><div className="spots">{SPOTS.map((p) => <label key={p}><input type="radio" name="spot" checked={o.position === p} onChange={() => set({ position: p })} aria-label={p.replace('-', ' ')} /><span aria-hidden>{o.format.replaceAll('{n}', String(o.start)).replaceAll('{total}', '9')}</span></label>)}</div></fieldset>
        <Segmented label="Style" value={o.format} onChange={(format) => set({ format })} options={[{ value: '{n}', label: '1' }, { value: '{n} / {total}', label: '1 / 9' }, { value: 'Page {n}', label: 'Page 1' }, { value: 'Page {n} of {total}', label: 'Page 1 of 9' }]} />
        <Segmented label="Typeface" value={o.font} onChange={(font) => set({ font })} options={[{ value: 'serif', label: 'Serif' }, { value: 'sans', label: 'Sans' }, { value: 'mono', label: 'Mono' }]} />
        <div className="row"><NumberField label="Start at" value={o.start} min={0} max={99999} onChange={(v) => set({ start: Math.round(v) })} /><NumberField label="Text size" value={o.size} min={6} max={36} suffix="pt" onChange={(size) => set({ size })} /></div>
        <Range label="Distance from the edge" min={12} max={90} step={2} value={o.margin} onChange={(margin) => set({ margin })} format={(v) => `${v} pt`} />
        <ColorPicker label="Colour" value={o.color} onChange={(c) => set({ color: c ?? '#2b2320' })} />
        <Check checked={o.skipFirst} onChange={(skipFirst) => set({ skipFirst })} hint="Counting starts on the second page.">Leave the first page blank</Check>
      </>}
      run={{ each: async (f, c) => { const p = await openPdf(f); p.close(); return [{ name: outName(f, 'numbered'), blob: pdfBlob(await call('pageNumbers', { bytes: p.bytes, o }, { signal: c.signal, onProgress: c.progress })) }]; } }} />
  );
}
