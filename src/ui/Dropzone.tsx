import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ACCEPT_ATTR, KIND_LABEL, readFile, type AppFile, type Kind } from '../lib/files';
import { toAppError } from '../lib/errors';

const list = new Intl.ListFormat('en', { type: 'disjunction' });
export const kindsText = (k: Kind[]) => list.format([...new Set(k)].map((x) => KIND_LABEL[x]));

/** Read, identify and filter files; anything unusable gets a sentence saying why. */
export async function takeFiles(files: Iterable<File>, accept: Kind[] | null) {
  const ok: AppFile[] = [], errors: string[] = [];
  for (const f of files) {
    try {
      const a = await readFile(f);
      if (a.kind === 'unknown' || (accept && !accept.includes(a.kind)))
        errors.push(`“${f.name}” ${a.kind === 'unknown' ? 'is a type this site does not recognise' : `is ${KIND_LABEL[a.kind]}`}.${accept ? ` This tool takes ${kindsText(accept)}.` : ''}`);
      else ok.push(a);
    } catch (e) { errors.push(toAppError(e).message); }
  }
  return { ok, errors };
}

export function useFileDrop(onFiles: (f: File[]) => void) {
  const [over, setOver] = useState(false), depth = useRef(0), cb = useRef(onFiles);
  cb.current = onFiles;
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (has(e)) { e.preventDefault(); if (++depth.current === 1) setOver(true); } };
    const move = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setOver(false); } };
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setOver(false); const f = [...e.dataTransfer!.files]; if (f.length) cb.current(f); };
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length && !(e.target as HTMLElement).closest('input,textarea,dialog')) cb.current(f); };
    addEventListener('dragenter', enter); addEventListener('dragover', move); addEventListener('dragleave', leave); addEventListener('drop', drop); addEventListener('paste', paste);
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragover', move); removeEventListener('dragleave', leave); removeEventListener('drop', drop); removeEventListener('paste', paste); };
  }, []);
  return over;
}

export function FileButton({ accept, multiple, onFiles, className = 'btn primary', children }: { accept: Kind[] | null; multiple: boolean; onFiles: (f: File[]) => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLInputElement>(null), id = useId();
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current!.click()}>{children}</button>
      <input ref={ref} id={id} type="file" className="sr" tabIndex={-1} aria-hidden="true" aria-label="Choose files" multiple={multiple} accept={accept?.map((k) => ACCEPT_ATTR[k]).filter(Boolean).join(',')}
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
    </>
  );
}

export const CropMarks = () => <span className="marks" aria-hidden><i /><i /><i /><i /></span>;

/** The upload surface used by every tool: a blank sheet with crop marks. */
export function Dropzone({ accept, multiple, onFiles, errors, title, children }: { accept: Kind[]; multiple: boolean; onFiles: (f: AppFile[]) => void; errors?: string[]; title: string; children?: ReactNode }) {
  const [bad, setBad] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const take = async (f: File[]) => {
    setBusy(true);
    const { ok, errors: e } = await takeFiles(multiple ? f : f.slice(0, 1), accept);
    setBusy(false); setBad(e);
    if (ok.length) onFiles(ok);
  };
  const over = useFileDrop(take), all = [...(errors ?? []), ...bad];
  return (
    <div className="dropwrap">
      <div className="drop" data-over={over || undefined}>
        <CropMarks />
        <p className="drop-title">{over ? 'Let go to add' : busy ? 'Reading…' : title}</p>
        <FileButton accept={accept} multiple={multiple} onFiles={take} className="btn primary big">{multiple ? 'Choose files' : 'Choose a file'}</FileButton>
        <p className="hint">Takes {kindsText(accept.filter((k) => k !== 'avif' && k !== 'heic'))}. {multiple ? 'Your files stay' : 'Your file stays'} on this device.</p>
        {children}
      </div>
      {all.length ? <ul className="error-list" role="alert">{all.map((e) => <li key={e} className="error-text">{e}</li>)}</ul> : null}
    </div>
  );
}
