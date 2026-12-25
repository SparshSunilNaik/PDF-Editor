import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUUpLeft, DownloadSimple, FileArchive, FilePdf, FileText, ArrowBendUpRight } from '@phosphor-icons/react';
import { download, formatBytes, uid, uniqueNames, zipFiles, type OutFile, sniff } from '../lib/files';
import { toast } from '../ui/overlays';
import { Notice } from '../ui/controls';
import { giveFiles } from '../lib/handoff';
import { navigate } from '../app/router';
import { toAppError } from '../lib/errors';

function Thumb({ f }: { f: OutFile }) {
  const [url, set] = useState('');
  const pic = f.blob.type.startsWith('image/');
  useEffect(() => { if (!pic) return; const u = URL.createObjectURL(f.blob); set(u); return () => URL.revokeObjectURL(u); }, [f, pic]);
  if (pic) return url ? <img src={url} alt="" width={48} height={48} loading="lazy" className="thumb" /> : <span className="thumb" />;
  const I = f.blob.type === 'application/pdf' ? FilePdf : FileText;
  return <I size={30} weight="duotone" aria-hidden />;
}

export function Results({ files, errors = [], zipName, onAgain, againLabel = 'Start again', keepOptions, headline }: { files: OutFile[]; errors?: string[]; zipName: string; onAgain: () => void; againLabel?: string; keepOptions?: () => void; headline?: string }) {
  const list = useMemo(() => uniqueNames(files), [files]), head = useRef<HTMLHeadingElement>(null), [zipping, setZipping] = useState(false);
  useEffect(() => { head.current?.focus(); head.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const save = (f: OutFile) => { download(f); toast(`Downloaded ${f.name}`); };
  const all = async () => { setZipping(true); try { save(await zipFiles(list, zipName)); } catch (e) { toast(toAppError(e).message); } setZipping(false); };
  const next = async () => { const f = list[0]!, bytes = new Uint8Array(await f.blob.arrayBuffer()); giveFiles([{ id: uid(), name: f.name, size: bytes.length, bytes, kind: sniff(bytes, f.name) }]); navigate('/tools/edit-pdf'); };
  const one = list.length === 1 ? list[0]! : null;
  return (
    <section className="results" aria-label="Results">
      {errors.length ? <Notice tone="bad"><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></Notice> : null}
      {list.length ? (
        <>
          <h2 ref={head} tabIndex={-1}>{headline ?? (one ? 'Your file is ready' : `${list.length} files are ready`)}</h2>
          <ul className="files">
            {list.slice(0, 200).map((f) => (
              <li key={f.name}><Thumb f={f} /><div className="file-name"><b>{f.name}</b><span className="num">{formatBytes(f.blob.size)}{f.note ? `. ${f.note}` : ''}</span></div>
                {one ? null : <button type="button" className="btn icon" aria-label={`Download ${f.name}`} onClick={() => save(f)}><DownloadSimple size={20} aria-hidden /></button>}</li>
            ))}
          </ul>
          <div className="actions">
            {one ? <button type="button" className="btn primary big" onClick={() => save(one)}><DownloadSimple size={20} aria-hidden />Download</button>
              : <button type="button" className="btn primary big" onClick={all} disabled={zipping}><FileArchive size={20} aria-hidden />{zipping ? 'Packing…' : 'Download all as ZIP'}</button>}
            {one?.blob.type === 'application/pdf' && !/encrypted/i.test(one.note ?? '') ? <button type="button" className="btn big line" onClick={next}><ArrowBendUpRight size={20} aria-hidden />Open in the editor</button> : null}
            {keepOptions ? <button type="button" className="btn big" onClick={keepOptions}>Change settings</button> : null}
            <button type="button" className="btn big" onClick={onAgain}><ArrowUUpLeft size={20} aria-hidden />{againLabel}</button>
          </div>
        </>
      ) : <div className="actions">{keepOptions ? <button type="button" className="btn primary" onClick={keepOptions}>Change settings</button> : null}<button type="button" className="btn line" onClick={onAgain}>{againLabel}</button></div>}
    </section>
  );
}
