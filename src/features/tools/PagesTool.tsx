import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowClockwise, ArrowCounterClockwise, ArrowLeft, ArrowRight, Copy, FilePlus, Scissors, Trash } from '@phosphor-icons/react';
import type { ToolMeta } from '../../registry/tools';
import { ToolPage } from '../../flows/ToolPage';
import { usePdf } from '../../flows/usePdf';
import { Results } from '../../flows/Results';
import { Dropzone, FileButton, takeFiles } from '../../ui/Dropzone';
import { NumberField, Notice, ProgressBar } from '../../ui/controls';
import { PageCanvas } from '../../ui/PageCanvas';
import { toast } from '../../ui/overlays';
import { openPdf, type OpenPdf } from '../../lib/pdfjs';
import { formatPages, parsePages, pdfBlob, stem, uid, type OutFile } from '../../lib/files';
import { toAppError } from '../../lib/errors';
import { visualSize } from '../../lib/geometry';
import { call, type Progress } from '../../engine/client';
import type { PlanPage } from '../../engine/ops/pages';

type Mode = 'split' | 'organize' | 'extract' | 'delete' | 'rotate';
type Item = { id: string; src: number; page: number; rotate: number; w: number; h: number; blank?: boolean };
const MODE: Record<string, Mode> = { 'split-pdf': 'split', 'organize-pdf': 'organize', 'extract-pages': 'extract', 'delete-pages': 'delete', 'rotate-pdf': 'rotate' };
const HOW: Record<Mode, string> = {
  split: 'Press the scissors between pages to cut there. Each part becomes its own PDF.', organize: 'Drag pages into place, or use the arrows. You can add pages from another PDF too.',
  extract: 'Choose the pages to keep in a new PDF. Your original is not changed.', delete: 'Choose the pages to remove. Your original is not changed.', rotate: 'Press a page to turn it a quarter turn to the right.',
};
const pagesOf = async (p: OpenPdf, src: number): Promise<Item[]> => { const out: Item[] = []; for (let i = 0; i < p.count; i++) { const g = await p.doc.getPage(i + 1); out.push({ id: uid(), src, page: i, rotate: 0, ...visualSize(g.view as [number, number, number, number], g.rotate, g.userUnit) }); } return out; };

export default function PagesTool({ tool }: { tool: ToolMeta }) {
  const s = usePdf();
  if (!s.pdf) return <ToolPage tool={tool}>{s.busy ? <p className="loading" role="status">Opening your PDF…</p> : <Dropzone accept={['pdf']} multiple={false} onFiles={([f]) => f && s.open(f)} errors={s.error} title="Drop your PDF on the sheet" />}</ToolPage>;
  return <Board key={s.pdf.file.id} tool={tool} mode={MODE[tool.id]!} first={s.pdf} onReset={s.close} />;
}

function Board({ tool, mode, first, onReset }: { tool: ToolMeta; mode: Mode; first: OpenPdf; onReset: () => void }) {
  const [docs, setDocs] = useState([first]), [items, setItems] = useState<Item[]>([]), [picked, setPicked] = useState(new Set<string>()), [range, setRange] = useState(''), [rangeErr, setRangeErr] = useState('');
  const [cuts, setCuts] = useState(new Set<number>()), [every, setEvery] = useState(2), [drag, setDrag] = useState<string | null>(null), [job, setJob] = useState<{ p: Progress; ctl: AbortController } | null>(null), [out, setOut] = useState<OutFile[] | null>(null), [err, setErr] = useState('');
  const history = useRef<Item[][]>([]), extra = useRef<OpenPdf[]>([]);
  useEffect(() => { let on = true; pagesOf(first, 0).then((p) => { if (on) setItems(p); }, (e) => setErr(toAppError(e).message)); return () => { on = false; extra.current.forEach((d) => d.close()); }; }, [first]);
  const edit = (f: (i: Item[]) => Item[]) => setItems((i) => { history.current.push(i); return f(i); });
  const undo = () => { const p = history.current.pop(); if (p) setItems(p); };
  const pick = (next: Set<string>) => { setPicked(next); setRange(formatPages(items.flatMap((x, i) => (next.has(x.id) ? [i] : [])))); setRangeErr(''); };
  const toggle = (id: string) => { const n = new Set(picked); if (!n.delete(id)) n.add(id); pick(n); };
  const typeRange = (v: string) => { setRange(v); try { setPicked(new Set(parsePages(v, items.length).map((i) => items[i]!.id))); setRangeErr(''); } catch (e) { setRangeErr(toAppError(e).message); } };
  const move = (from: number, to: number) => { if (to >= 0 && to < items.length) edit((l) => { const c = [...l]; c.splice(to, 0, ...c.splice(from, 1)); return c; }); };
  const turn = (ids: (i: Item) => boolean, by: number) => edit((l) => l.map((x) => (ids(x) ? { ...x, rotate: x.rotate + by } : x)));
  const parts = useMemo(() => { const p: Item[][] = [[]]; items.forEach((x, i) => { p.at(-1)!.push(x); if (cuts.has(i) && i < items.length - 1) p.push([]); }); return p; }, [items, cuts]);
  const partOf = useMemo(() => { const m = new Map<string, number>(); parts.forEach((p, i) => p.forEach((x) => m.set(x.id, i))); return m; }, [parts]);
  const changed = mode === 'organize' ? items.some((x, i) => x.src !== 0 || x.page !== i || x.rotate % 360 !== 0) || items.length !== first.count : mode === 'rotate' ? items.some((x) => x.rotate % 360 !== 0) : true;
  const ready = mode === 'split' ? parts.length > 1 : mode === 'extract' ? picked.size > 0 : mode === 'delete' ? picked.size > 0 && picked.size < items.length : changed && items.length > 0;
  const label = mode === 'split' ? (parts.length > 1 ? `Split into ${parts.length} PDFs` : 'Choose where to cut') : mode === 'extract' ? `Extract ${picked.size || ''} ${picked.size === 1 ? 'page' : 'pages'}` : mode === 'delete' ? (picked.size === items.length && picked.size ? 'Keep at least one page' : `Delete ${picked.size || ''} ${picked.size === 1 ? 'page' : 'pages'}`) : mode === 'rotate' ? 'Save turned pages' : 'Save new order';

  const run = async () => {
    const plan = (l: Item[]): PlanPage[] => l.map((x) => (x.blank ? { blank: { w: x.w, h: x.h } } : { src: x.src, page: x.page, rotate: ((x.rotate % 360) + 360) % 360 }));
    const plans = mode === 'split' ? parts.map(plan) : [plan(mode === 'extract' ? items.filter((x) => picked.has(x.id)) : mode === 'delete' ? items.filter((x) => !picked.has(x.id)) : items)];
    const ctl = new AbortController(); setErr(''); setJob({ p: { done: 0, total: 0 }, ctl });
    try {
      const res = await call('assemble', { sources: docs.map((d) => d.bytes), plans }, { signal: ctl.signal, onProgress: (p) => setJob({ p, ctl }) }), base = stem(first.file.name);
      const suffix = { organize: 'reordered', extract: 'extract', delete: 'trimmed', rotate: 'rotated', split: '' }[mode];
      setOut(res.map((b, i) => ({ name: mode === 'split' ? `${base}-part-${String(i + 1).padStart(String(res.length).length, '0')}.pdf` : `${base}-${suffix}.pdf`, blob: pdfBlob(b), note: `${plans[i]!.length} ${plans[i]!.length === 1 ? 'page' : 'pages'}` })));
    } catch (e) { const x = toAppError(e); if (x.code !== 'cancelled') setErr(x.message); }
    setJob(null);
  };
  const addPdf = async (f: File[]) => { const { ok, errors } = await takeFiles(f, ['pdf']); if (errors[0]) toast(errors[0]); for (const a of ok) { try { const d = await openPdf(a); extra.current.push(d); const src = docs.length + extra.current.length - 1; setDocs((l) => [...l, d]); const p = await pagesOf(d, src); edit((l) => [...l, ...p]); toast(`Added ${p.length} ${p.length === 1 ? 'page' : 'pages'} at the end`); } catch (e) { toast(toAppError(e).message); } } };

  if (out) return <ToolPage tool={tool} about={HOW[mode]}><Results files={out} zipName={`${stem(first.file.name)}.zip`} onAgain={onReset} keepOptions={() => setOut(null)} /></ToolPage>;
  const selects = mode === 'extract' || mode === 'delete';
  return (
    <ToolPage tool={tool} about={HOW[mode]}>
      <div className="board-bar">
        <p className="filenames"><b>{first.file.name}</b> <span className="hint num">{items.length} {items.length === 1 ? 'page' : 'pages'}</span></p>
        {selects ? <><div className="board-range"><label htmlFor="range" className="label">Pages</label><input id="range" name="range" className="input" autoComplete="off" placeholder="1-3, 5…" value={range} aria-invalid={!!rangeErr} aria-describedby="range-e" onChange={(e) => typeRange(e.target.value)} /></div><button type="button" className="btn line" onClick={() => pick(picked.size === items.length ? new Set() : new Set(items.map((x) => x.id)))}>{picked.size === items.length ? 'Clear all' : 'Choose all'}</button></> : null}
        {mode === 'split' ? <><div className="board-range"><NumberField compact label="Pages in each part" value={every} min={1} max={Math.max(1, items.length)} onChange={(v) => setEvery(Math.round(v))} /></div><button type="button" className="btn line" onClick={() => setCuts(new Set(items.flatMap((_, i) => ((i + 1) % every === 0 ? [i] : []))))}><Scissors size={18} aria-hidden />Cut evenly</button><button type="button" className="btn" onClick={() => setCuts(new Set(items.keys()))}>Every page</button><button type="button" className="btn" disabled={!cuts.size} onClick={() => setCuts(new Set())}>Clear cuts</button></> : null}
        {mode === 'rotate' ? <><button type="button" className="btn line" onClick={() => turn(() => true, -90)}><ArrowCounterClockwise size={18} aria-hidden />Turn all left</button><button type="button" className="btn line" onClick={() => turn(() => true, 90)}><ArrowClockwise size={18} aria-hidden />Turn all right</button></> : null}
        {mode === 'organize' ? <><FileButton accept={['pdf']} multiple className="btn line" onFiles={addPdf}><FilePlus size={18} aria-hidden />Add another PDF</FileButton><button type="button" className="btn line" onClick={() => edit((l) => [...l, { id: uid(), src: -1, page: -1, rotate: 0, blank: true, w: l.at(-1)?.w ?? 595, h: l.at(-1)?.h ?? 842 }])}>Add blank page</button></> : null}
        {mode === 'organize' || mode === 'rotate' ? <button type="button" className="btn" disabled={!history.current.length} onClick={undo}>Undo</button> : null}
      </div>
      {rangeErr ? <p id="range-e" className="error-text" role="alert">{rangeErr}</p> : null}
      <ol className={`board ${mode}`}>
        {items.map((x, i) => {
          const k = Math.min(150 / x.w, 190 / x.h), w = x.w * k, h = x.h * k, on = picked.has(x.id), name = x.blank ? 'Blank page' : `Page ${i + 1}`, part = partOf.get(x.id)!;
          const pic = x.blank ? <span className="page-canvas" style={{ width: w, height: h }} /> : <PageCanvas doc={docs[x.src]!.doc} index={x.page} width={w} height={h} rotate={x.rotate} />;
          return (
            <li key={x.id} className="tile" data-on={on || undefined} data-dragging={drag === x.id || undefined} data-part={mode === 'split' ? part % 3 : undefined} draggable={mode === 'organize'}
              onDragStart={(e) => { history.current.push(items); setDrag(x.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); }} onDragOver={(e) => { if (drag) e.preventDefault(); }} onDragEnd={() => setDrag(null)}
              onDragEnter={() => { if (drag && drag !== x.id) setItems((l) => { const c = [...l], f = c.findIndex((q) => q.id === drag); c.splice(i, 0, ...c.splice(f, 1)); return c; }); }}>
              {selects ? <button type="button" className="tile-pic" aria-pressed={on} aria-label={`${name}${mode === 'delete' ? ', delete' : ''}`} onClick={() => toggle(x.id)}>{pic}<span className="tick" aria-hidden /></button>
                : mode === 'rotate' ? <button type="button" className="tile-pic" aria-label={`Turn page ${i + 1} right. Now ${((x.rotate % 360) + 360) % 360} degrees`} onClick={() => turn((q) => q.id === x.id, 90)}>{pic}</button>
                : <span className="tile-pic">{pic}</span>}
              <span className="tile-n num">{mode === 'split' ? `Page ${i + 1}, part ${part + 1}` : i + 1}</span>
              {mode === 'organize' ? <span className="tile-tools">
                <button type="button" className="btn icon" aria-label={`Move page ${i + 1} earlier`} disabled={!i} onClick={() => move(i, i - 1)}><ArrowLeft size={17} aria-hidden /></button><button type="button" className="btn icon" aria-label={`Move page ${i + 1} later`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}><ArrowRight size={17} aria-hidden /></button>
                <button type="button" className="btn icon" aria-label={`Turn page ${i + 1} right`} onClick={() => (x.blank ? edit((l) => l.map((q) => (q.id === x.id ? { ...q, w: q.h, h: q.w } : q))) : turn((q) => q.id === x.id, 90))}><ArrowClockwise size={17} aria-hidden /></button>
                <button type="button" className="btn icon" aria-label={`Duplicate page ${i + 1}`} onClick={() => edit((l) => l.flatMap((q) => (q.id === x.id ? [q, { ...q, id: uid() }] : [q])))}><Copy size={17} aria-hidden /></button><button type="button" className="btn icon danger" aria-label={`Remove page ${i + 1}`} disabled={items.length === 1} onClick={() => edit((l) => l.filter((q) => q.id !== x.id))}><Trash size={17} aria-hidden /></button></span> : null}
              {mode === 'split' && i < items.length - 1 ? <button type="button" className="cut" aria-pressed={cuts.has(i)} aria-label={`Cut after page ${i + 1}`} title={`Cut after page ${i + 1}`} onClick={() => setCuts((c) => { const n = new Set(c); if (!n.delete(i)) n.add(i); return n; })}><Scissors size={17} aria-hidden /></button> : null}
            </li>);
        })}
      </ol>
      {err ? <Notice tone="bad">{err}</Notice> : null}
      <div className="board-run">{job ? <><ProgressBar done={job.p.done} total={job.p.total} label="Building your PDF…" /><button type="button" className="btn line" onClick={() => job.ctl.abort()}>Stop</button></> : <><button type="button" className="btn primary big" disabled={!ready} onClick={run}>{label}</button><button type="button" className="btn big" onClick={onReset}>Use another file</button></>}</div>
    </ToolPage>
  );
}
