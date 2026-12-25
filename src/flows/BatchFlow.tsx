import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, DotsSixVertical, FilePdf, FileText, Image as ImageIcon, X } from '@phosphor-icons/react';
import type { ToolMeta } from '../registry/tools';
import { Dropzone, FileButton, takeFiles } from '../ui/Dropzone';
import { Notice, ProgressBar } from '../ui/controls';
import { formatBytes, RASTER, stem, type AppFile, type OutFile } from '../lib/files';
import { clearFiles, peekFiles } from '../lib/handoff';
import { toAppError } from '../lib/errors';
import type { Progress } from '../engine/client';
import { ToolPage } from './ToolPage';
import { Results } from './Results';

export type RunCtx = { signal: AbortSignal; progress: (p: Progress) => void };
type Props = {
  tool: ToolMeta; about?: ReactNode; title?: string;
  options?: ReactNode | ((files: AppFile[]) => ReactNode);
  /** Return a sentence when the settings cannot be used yet. */
  problem?: (files: AppFile[]) => string | null;
  action: (n: number) => string;
  /** "each": files are independent, and one bad file does not stop the rest. "all": files make one result. */
  run: { each: (f: AppFile, c: RunCtx) => Promise<OutFile[]> } | { all: (f: AppFile[], c: RunCtx) => Promise<OutFile[]> };
  ordered?: boolean; extraFiles?: ReactNode;
};

export function BatchFlow({ tool, about, title, options, problem, action, run, ordered, extraFiles }: Props) {
  const [files, setFiles] = useState<AppFile[]>(peekFiles), [errors, setErrors] = useState<string[]>([]);
  const [job, setJob] = useState<{ p: Progress; ctl: AbortController } | null>(null), [out, setOut] = useState<{ files: OutFile[]; errors: string[] } | null>(null), [warn, setWarn] = useState<string | null>(null);
  const live = useRef<AbortController | null>(null);
  useEffect(() => { clearFiles(); return () => live.current?.abort(); }, []);
  const add = (f: AppFile[]) => { setFiles((l) => (tool.multiple ? [...l, ...f] : f.slice(-1))); setOut(null); setWarn(null); };

  const start = async () => {
    const why = (files.length < (tool.min ?? 1) ? `Add at least ${tool.min} files.` : null) ?? problem?.(files) ?? null;
    setWarn(why);
    if (why) return;
    const ctl = new AbortController(); live.current = ctl;
    const set = (p: Progress) => { if (!ctl.signal.aborted) setJob({ p, ctl }); };
    set({ done: 0, total: 0, label: 'Starting' });
    const done: OutFile[] = [], bad: string[] = [];
    try {
      if ('all' in run) done.push(...(await run.all(files, { signal: ctl.signal, progress: set })));
      else for (const [i, f] of files.entries()) {
        const label = files.length > 1 ? `File ${i + 1} of ${files.length}` : 'Working';
        try { done.push(...(await run.each(f, { signal: ctl.signal, progress: (p) => set({ ...p, label: p.label ? `${label}: ${p.label}` : label }) }))); }
        catch (e) { if (ctl.signal.aborted) throw e; const m = toAppError(e).message; bad.push(m.includes(f.name) ? m : `${f.name}: ${m}`); }
      }
    } catch (e) { if (!ctl.signal.aborted) bad.push(toAppError(e).message); }
    live.current = null; setJob(null);
    if (!ctl.signal.aborted) setOut({ files: done, errors: bad });
  };
  const move = (from: number, to: number) => setFiles((l) => { const c = [...l]; c.splice(to, 0, ...c.splice(from, 1)); return c; });
  const reset = () => { setFiles([]); setOut(null); setErrors([]); setWarn(null); };

  if (!files.length) return (
    <ToolPage tool={tool} about={about}><Dropzone accept={tool.accept} multiple={tool.multiple} onFiles={add} errors={errors} title={title ?? (tool.multiple ? 'Drop your files on the sheet' : 'Drop your file on the sheet')} />{extraFiles}</ToolPage>
  );
  if (out) return <ToolPage tool={tool} about={about}><Results files={out.files} errors={out.errors} zipName={`${tool.id}.zip`} onAgain={reset} keepOptions={() => setOut(null)} /></ToolPage>;
  return (
    <ToolPage tool={tool} about={about}>
      <div className="bench">
        <section className="bench-files" aria-label="Files">
          <FileList files={files} ordered={ordered} disabled={!!job} onMove={move} onRemove={(id) => setFiles((l) => l.filter((f) => f.id !== id))} />
          {tool.multiple ? <FileButton accept={tool.accept} multiple className="btn line" onFiles={async (f) => { const r = await takeFiles(f, tool.accept); setErrors(r.errors); add(r.ok); }}>Add more files</FileButton> : null}
          {errors.map((e) => <p key={e} className="error-text" role="alert">{e}</p>)}
        </section>
        <section className="bench-options" aria-label="Settings">
          <fieldset disabled={!!job}>{typeof options === 'function' ? options(files) : options}</fieldset>
          {warn ? <Notice tone="care"><span role="alert">{warn}</span></Notice> : null}
          <div className="runbar">
            {job ? <><ProgressBar done={job.p.done} total={job.p.total} label={`${job.p.label ?? 'Working'}…`} /><button type="button" className="btn line" onClick={() => { job.ctl.abort(); setJob(null); }}>Stop</button></>
              : <button type="button" className="btn primary big" onClick={start}>{action(files.length)}</button>}
          </div>
        </section>
      </div>
    </ToolPage>
  );
}

export function FileList({ files, ordered, disabled, onMove, onRemove }: { files: AppFile[]; ordered?: boolean; disabled?: boolean; onMove: (a: number, b: number) => void; onRemove: (id: string) => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  return (
    <ul className="files">
      {files.map((f, i) => {
        const I = f.kind === 'pdf' ? FilePdf : RASTER.includes(f.kind) || f.kind === 'svg' ? ImageIcon : FileText;
        return (
          <li key={f.id} data-dragging={drag === i || undefined} draggable={ordered && !disabled} onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.name); }}
            onDragEnter={() => { if (drag !== null && drag !== i) { onMove(drag, i); setDrag(i); } }} onDragOver={(e) => { if (drag !== null) e.preventDefault(); }} onDragEnd={() => setDrag(null)}>
            {ordered ? <DotsSixVertical size={18} className="grip" aria-hidden /> : null}<I size={30} weight="duotone" aria-hidden />
            <div className="file-name"><b>{f.name}</b><span className="num">{formatBytes(f.size)}</span></div>
            {ordered && files.length > 1 ? <>
              <button type="button" className="btn icon" disabled={disabled || i === 0} aria-label={`Move ${f.name} up`} onClick={() => onMove(i, i - 1)}><ArrowUp size={18} aria-hidden /></button>
              <button type="button" className="btn icon" disabled={disabled || i === files.length - 1} aria-label={`Move ${f.name} down`} onClick={() => onMove(i, i + 1)}><ArrowDown size={18} aria-hidden /></button>
            </> : null}
            <button type="button" className="btn icon" disabled={disabled} aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}><X size={18} aria-hidden /></button>
          </li>
        );
      })}
    </ul>
  );
}

/** Options that remember themselves while the person moves between settings and results. */
export function useOptions<T extends object>(initial: T | (() => T)) {
  const [o, set] = useState(initial);
  return [o, (p: Partial<T>) => set((s) => ({ ...s, ...p }))] as const;
}
export const outName = (f: AppFile, suffix: string, ext = 'pdf') => `${stem(f.name)}${suffix ? `-${suffix}` : ''}.${ext}`;
