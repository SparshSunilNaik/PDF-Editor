import { useEffect, useState } from 'react';
import type { ToolMeta } from '../../registry/tools';
import { ToolPage } from '../../flows/ToolPage';
import { usePdf } from '../../flows/usePdf';
import { Results } from '../../flows/Results';
import { Dropzone } from '../../ui/Dropzone';
import { Notice } from '../../ui/controls';
import { call } from '../../engine/client';
import type { Metadata } from '../../engine/ops/metadata';
import { pdfBlob, stem, type OutFile } from '../../lib/files';
import { toAppError } from '../../lib/errors';

const FIELDS = [['title', 'Title'], ['author', 'Author'], ['subject', 'Subject'], ['keywords', 'Keywords, separated by commas']] as const;
export default function MetadataTool({ tool }: { tool: ToolMeta }) {
  const s = usePdf(), [m, setM] = useState<Metadata | null>(null), [out, setOut] = useState<OutFile | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setM(null); setOut(null); setErr(''); if (s.pdf) call('readMetadata', { bytes: s.pdf.bytes }).then(setM, (e) => setErr(toAppError(e).message)); }, [s.pdf]);
  const save = async (strip: boolean) => { setBusy(true); setErr(''); try { const b = await call('writeMetadata', { bytes: s.pdf!.bytes, set: strip ? null : m! }); setOut({ name: `${stem(s.pdf!.file.name)}-${strip ? 'clean' : 'details'}.pdf`, blob: pdfBlob(b), note: strip ? 'All document details erased' : 'Details updated' }); } catch (e) { setErr(toAppError(e).message); } setBusy(false); };
  const when = (d: string) => (d ? new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(d)) : 'Not recorded');
  if (!s.pdf) return <ToolPage tool={tool}>{s.busy ? <p className="loading" role="status">Opening your PDF…</p> : <Dropzone accept={['pdf']} multiple={false} onFiles={([f]) => f && s.open(f)} errors={s.error} title="Drop your PDF on the sheet" />}</ToolPage>;
  if (out) return <ToolPage tool={tool}><Results files={[out]} zipName="details.zip" onAgain={s.close} keepOptions={() => setOut(null)} /></ToolPage>;
  return (
    <ToolPage tool={tool} about="PDFs quietly carry the name of who made them, when, and with what.">
      <form className="bench" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
        <section className="bench-files" aria-label="Details you can change"><p className="filenames"><b>{s.pdf.file.name}</b></p>
          {m ? FIELDS.map(([k, l]) => <div className="field" key={k}><label htmlFor={`m-${k}`}>{l}</label><input id={`m-${k}`} name={`pdf-${k}`} className="input" autoComplete="off" value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} /></div>) : <p className="hint">Reading…</p>}</section>
        <section className="bench-options" aria-label="Recorded automatically">
          {m ? <dl className="facts"><div><dt>Made with</dt><dd>{m.creator || 'Not recorded'}</dd></div><div><dt>Written by</dt><dd>{m.producer || 'Not recorded'}</dd></div><div><dt>Created</dt><dd>{when(m.created)}</dd></div><div><dt>Last changed</dt><dd>{when(m.modified)}</dd></div></dl> : null}
          <Notice>Erasing clears these fields. It does not touch names written on the pages, or details inside embedded pictures.</Notice>
          {err ? <Notice tone="bad">{err}</Notice> : null}
          <div className="runbar"><button className="btn primary big" disabled={!m || busy}>Save details</button><button type="button" className="btn big line" disabled={!m || busy} onClick={() => save(true)}>Erase everything</button></div>
        </section>
      </form>
    </ToolPage>
  );
}
