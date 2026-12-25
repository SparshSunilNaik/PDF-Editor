import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { MagnifyingGlass, Trash } from '@phosphor-icons/react';
import type { ToolMeta } from '../../registry/tools';
import { ToolPage } from '../../flows/ToolPage';
import { usePdf } from '../../flows/usePdf';
import { Results } from '../../flows/Results';
import { Dropzone } from '../../ui/Dropzone';
import { PageCanvas } from '../../ui/PageCanvas';
import { Notice, ProgressBar, Segmented } from '../../ui/controls';
import { toast } from '../../ui/overlays';
import { pageText, type OpenPdf } from '../../lib/pdfjs';
import { findText, redact, type Mark } from '../../lib/redact';
import { pdfBlob, stem, uid, type OutFile } from '../../lib/files';
import { toAppError } from '../../lib/errors';
import { visualSize } from '../../lib/geometry';
import type { Progress } from '../../engine/client';

export default function RedactTool({ tool }: { tool: ToolMeta }) {
  const s = usePdf(), about = 'Marked areas are destroyed, not covered. Every page is rebuilt as a picture, so nothing underneath survives.';
  if (!s.pdf) return <ToolPage tool={tool} about={about}>{s.busy ? <p className="loading" role="status">Opening your PDF…</p> : <Dropzone accept={['pdf']} multiple={false} onFiles={([f]) => f && s.open(f)} errors={s.error} title="Drop the PDF to redact" />}</ToolPage>;
  return <Desk key={s.pdf.file.id} tool={tool} about={about} pdf={s.pdf} onReset={s.close} />;
}
function Desk({ tool, about, pdf, onReset }: { tool: ToolMeta; about: string; pdf: OpenPdf; onReset: () => void }) {
  const [marks, setMarks] = useState<Mark[]>([]), [sizes, setSizes] = useState<{ w: number; h: number }[]>([]), [dpi, setDpi] = useState(200), [find, setFind] = useState(''), [found, setFound] = useState(''), [sel, setSel] = useState<string | null>(null);
  const [job, setJob] = useState<{ p: Progress; ctl: AbortController } | null>(null), [out, setOut] = useState<OutFile | null>(null), [err, setErr] = useState(''), box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useEffect(() => { let on = true; (async () => { const l = []; for (let i = 1; i <= pdf.count; i++) { const p = await pdf.doc.getPage(i); l.push(visualSize(p.view as [number, number, number, number], p.rotate, p.userUnit)); } if (on) setSizes(l); })(); return () => { on = false; }; }, [pdf]);
  useEffect(() => { if (!box.current) return; const o = new ResizeObserver(([e]) => setWidth(e!.contentRect.width)); o.observe(box.current); return () => o.disconnect(); }, [out]);
  const search = async () => {
    const q = find.trim(); if (!q) return;
    const add: Mark[] = [];
    for (let i = 0; i < pdf.count; i++) for (const b of findText(await pageText(await pdf.doc.getPage(i + 1)), q)) add.push({ ...b, id: uid(), page: i });
    setMarks((m) => [...m, ...add]);
    setFound(add.length ? `Marked ${add.length} ${add.length === 1 ? 'place' : 'places'}. Check each box covers the whole word.` : 'Not found. Text split across lines or inside pictures cannot be found, so mark it by hand.');
  };
  const run = async () => {
    const ctl = new AbortController(); setErr(''); setJob({ p: { done: 0, total: 0 }, ctl });
    try { const b = await redact(pdf, marks, { dpi, signal: ctl.signal, progress: (p) => setJob({ p, ctl }) }); setOut({ name: `${stem(pdf.file.name)}-redacted.pdf`, blob: pdfBlob(b), note: 'Checked: no text, comments or attachments remain' }); }
    catch (e) { const x = toAppError(e); if (x.code !== 'cancelled' && !ctl.signal.aborted) setErr(x.message); }
    setJob(null);
  };
  if (out) return <ToolPage tool={tool} about={about}><Results files={[out]} zipName="redacted.zip" onAgain={onReset} keepOptions={() => setOut(null)} /></ToolPage>;
  const w = Math.min(width, 820);
  return (
    <ToolPage tool={tool} about={about}>
      <div className="bench wide-left">
        <div ref={box} className="redact-pages">{w ? sizes.map((s, i) => <RedactPage key={i} pdf={pdf} index={i} size={s} width={w} marks={marks.filter((m) => m.page === i)} sel={sel} onSel={setSel} onAdd={(m) => { setMarks((l) => [...l, m]); setSel(m.id); }} onMove={(m) => setMarks((l) => l.map((x) => (x.id === m.id ? m : x)))} onRemove={(id) => { setMarks((l) => l.filter((x) => x.id !== id)); setSel(null); }} />) : null}</div>
        <section className="bench-options" aria-label="Settings">
          <form className="field" onSubmit={(e) => { e.preventDefault(); void search(); }}><label htmlFor="find">Find and mark words</label><div className="row"><input id="find" name="find" className="input" style={{ flex: 1 }} autoComplete="off" placeholder="A name or number…" value={find} onChange={(e) => setFind(e.target.value)} /><button className="btn line" aria-label="Find and mark"><MagnifyingGlass size={18} aria-hidden /></button></div><p className="hint" role="status">{found || 'Or drag on a page to draw a box. With a box selected, arrow keys move it and Delete removes it.'}</p></form>
          <button type="button" className="btn line" onClick={() => { const m = { id: uid(), page: 0, x: 72, y: 72, w: 180, h: 24 }; setMarks((l) => [...l, m]); setSel(m.id); toast('Box added to page 1'); }}>Add a box to page 1</button>
          <Segmented label="Sharpness" value={dpi} onChange={setDpi} options={[{ value: 150, label: 'Smaller file' }, { value: 200, label: 'Clear' }, { value: 300, label: 'Print' }]} />
          <Notice tone="care">The new PDF is made of pictures. Its text cannot be selected or searched; run “Read scanned pages” on it if you need that back.</Notice>
          {marks.length ? <button type="button" className="btn" onClick={() => setMarks([])}><Trash size={18} aria-hidden />{marks.length === 1 ? 'Remove the box' : `Remove all ${marks.length} boxes`}</button> : null}
          {err ? <Notice tone="bad">{err}</Notice> : null}
          <div className="runbar">{job ? <><ProgressBar done={job.p.done} total={job.p.total} label={`${job.p.label ?? 'Starting'}…`} /><button type="button" className="btn line" onClick={() => { job.ctl.abort(); setJob(null); }}>Stop</button></> : <button type="button" className="btn primary big" disabled={!marks.length} onClick={run}>{marks.length ? `Redact ${marks.length} ${marks.length === 1 ? 'area' : 'areas'}` : 'Mark something first'}</button>}</div>
        </section>
      </div>
    </ToolPage>
  );
}
function RedactPage({ pdf, index, size, width, marks, sel, onSel, onAdd, onMove, onRemove }: { pdf: OpenPdf; index: number; size: { w: number; h: number }; width: number; marks: Mark[]; sel: string | null; onSel: (id: string | null) => void; onAdd: (m: Mark) => void; onMove: (m: Mark) => void; onRemove: (id: string) => void }) {
  const [draft, setDraft] = useState<Mark | null>(null), svg = useRef<SVGSVGElement>(null), start = useRef<{ x: number; y: number; hit: Mark | null } | null>(null), h = (width / size.w) * size.h;
  const at = (e: RPE) => { const r = svg.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h }; };
  return (
    <figure><div className="page-wrap" style={{ width, height: h }} role="group" aria-label={`Marked areas on page ${index + 1}`}>
      <PageCanvas doc={pdf.doc} index={index} width={width} height={h} label={`Page ${index + 1}`} />
      <svg ref={svg} viewBox={`0 0 ${size.w} ${size.h}`}
        onPointerDown={(e) => { if (e.button) return; const id = (e.target as SVGElement).dataset.m, hit = marks.find((m) => m.id === id) ?? null; start.current = { ...at(e), hit }; onSel(hit?.id ?? null); if (hit) (e.target as SVGElement).focus(); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const s = start.current; if (!s) return; const p = at(e); if (s.hit) onMove({ ...s.hit, x: s.hit.x + p.x - s.x, y: s.hit.y + p.y - s.y }); else setDraft({ id: 'draft', page: index, x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }); }}
        onPointerUp={() => { if (draft && draft.w > 3 && draft.h > 3) onAdd({ ...draft, id: uid() }); start.current = null; setDraft(null); }} onPointerCancel={() => { start.current = null; setDraft(null); }}>
        {[...marks, ...(draft ? [draft] : [])].map((m, i) => <rect key={m.id} data-m={m.id} x={m.x} y={m.y} width={m.w} height={m.h} className={m.id === sel ? 'on' : ''} role="button" tabIndex={0} aria-pressed={m.id === sel} aria-label={`Area ${i + 1} on page ${index + 1}`} onFocus={() => onSel(m.id)}
          onKeyDown={(e) => { const d = e.shiftKey ? 10 : 2, v = ({ ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] } as Record<string, number[]>)[e.key]; if (v) { e.preventDefault(); onMove(e.altKey ? { ...m, w: Math.max(4, m.w + v[0]!), h: Math.max(4, m.h + v[1]!) } : { ...m, x: m.x + v[0]!, y: m.y + v[1]! }); } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(m.id); } }} />)}
      </svg></div><figcaption className="hint num">Page {index + 1}</figcaption></figure>
  );
}
