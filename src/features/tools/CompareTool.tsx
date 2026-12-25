import { useEffect, useRef, useState } from 'react';
import { ArrowsLeftRight, DownloadSimple } from '@phosphor-icons/react';
import type { ToolMeta } from '../../registry/tools';
import { ToolPage } from '../../flows/ToolPage';
import { Dropzone, FileButton, takeFiles } from '../../ui/Dropzone';
import { Check, Notice, ProgressBar } from '../../ui/controls';
import { toast } from '../../ui/overlays';
import { openPdf, type OpenPdf } from '../../lib/pdfjs';
import { comparePage, report, type PageDiff } from '../../lib/compare';
import { clearFiles, peekFiles } from '../../lib/handoff';
import { download, type AppFile } from '../../lib/files';
import { toAppError } from '../../lib/errors';

export default function CompareTool({ tool }: { tool: ToolMeta }) {
  const [files, setFiles] = useState<AppFile[]>(() => peekFiles().slice(0, 2)), [res, setRes] = useState<PageDiff[] | null>(null), [job, setJob] = useState<{ done: number; total: number } | null>(null), [err, setErr] = useState(''), [only, setOnly] = useState(true), alive = useRef(true);
  useEffect(() => { alive.current = true; clearFiles(); return () => { alive.current = false; }; }, []);
  const [a, b] = files, add = (f: AppFile[]) => { setRes(null); setErr(''); setFiles((l) => [...l, ...f].slice(0, 2)); };
  const run = async () => {
    setErr(''); setJob({ done: 0, total: 0 }); const open: OpenPdf[] = [];
    try { for (const f of [a!, b!]) open.push(await openPdf(f)); const n = Math.max(open[0]!.count, open[1]!.count), out: PageDiff[] = []; for (let i = 0; i < n && alive.current; i++) { setJob({ done: i, total: n }); out.push(await comparePage(open[0]!, open[1]!, i)); } setRes(out); } catch (e) { setErr(toAppError(e).message); }
    open.forEach((p) => p.close()); setJob(null);
  };
  if (!files.length) return <ToolPage tool={tool}><Dropzone accept={['pdf']} multiple onFiles={add} title="Drop two PDFs, the older one first" /></ToolPage>;
  const diff = res?.filter((d) => d.textChanged || d.changed > 0.00002) ?? [], show = res ? (only ? diff : res) : [];
  return (
    <ToolPage tool={tool}>
      <div className="pair">{[a, b].map((f, i) => <div key={i} className="pair-file"><span className="hint">{i ? 'New version' : 'Old version'}</span>{f ? <b className="filenames">{f.name}</b> : <FileButton accept={['pdf']} multiple={false} className="btn line" onFiles={async (l) => { const r = await takeFiles(l, ['pdf']); if (r.errors[0]) setErr(r.errors[0]); add(r.ok); }}>Choose the other PDF</FileButton>}</div>)}
        <button type="button" className="btn icon" aria-label="Swap old and new" title="Swap old and new" disabled={!b || !!job} onClick={() => { setFiles([b!, a!]); setRes(null); }}><ArrowsLeftRight size={20} aria-hidden /></button></div>
      {err ? <Notice tone="bad">{err}</Notice> : null}
      {job ? <ProgressBar {...job} label={job.total ? `Comparing page ${job.done + 1} of ${job.total}…` : 'Opening both files…'} /> : !res ? <div className="actions"><button type="button" className="btn primary big" disabled={!b} onClick={run}>Compare</button><button type="button" className="btn big" onClick={() => setFiles([])}>Start again</button></div> : null}
      {res ? <section aria-label="Differences" className="results">
        <div role="status"><h2>{diff.length ? `${diff.length} of ${res.length} ${res.length === 1 ? 'page' : 'pages'} changed` : 'No differences found'}</h2></div>
        <div className="actions">{diff.length ? <button type="button" className="btn line" onClick={() => { download({ name: 'comparison.txt', blob: new Blob([report(res, a!.name, b!.name)], { type: 'text/plain;charset=utf-8' }) }); toast('Downloaded comparison.txt'); }}><DownloadSimple size={19} aria-hidden />Download the list</button> : null}<button type="button" className="btn" onClick={() => { setFiles([]); setRes(null); }}>Compare other files</button>{diff.length && diff.length < res.length ? <Check checked={only} onChange={setOnly}>Only show changed pages</Check> : null}</div>
        {diff.length ? <p className="legend"><del>Red was removed</del> <ins>Green was added</ins></p> : null}
        {show.map((d) => <article key={d.page} className="diff"><DiffPic d={d} /><div><h3>Page {d.page + 1}</h3>{d.only ? <p className="hint">Only in the {d.only} version.</p> : null}{d.textChanged ? <p className="diff-text">{d.words.map((c, i) => c.kind === 'added' ? <ins key={i}>{c.text}</ins> : c.kind === 'removed' ? <del key={i}>{c.text}</del> : <span key={i}>{c.text.length > 160 ? `${c.text.slice(0, 70)} … ${c.text.slice(-70)}` : c.text}</span>)}</p> : <p className="hint">{d.changed > 0.00002 ? 'The words are the same, but the page looks different.' : 'No changes.'}</p>}</div></article>)}
      </section> : null}
    </ToolPage>
  );
}
function DiffPic({ d }: { d: PageDiff }) { const [u, set] = useState(''); useEffect(() => { const x = URL.createObjectURL(d.image); set(x); return () => URL.revokeObjectURL(x); }, [d]); return u ? <img src={u} alt={`Page ${d.page + 1} with changes marked in red and green`} loading="lazy" /> : null; }
