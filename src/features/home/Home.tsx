import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { ArrowUUpLeft, FilePdf, LockSimple, MagnifyingGlass, PenNib, Trash, X } from '@phosphor-icons/react';
import { Link, navigate } from '../../app/router';
import { GROUPS, searchTools, TOOLS, toolsFor, type Group, type ToolMeta } from '../../registry/tools';
import { CropMarks, FileButton, takeFiles, useFileDrop } from '../../ui/Dropzone';
import { Dialog, confirmAction, toast } from '../../ui/overlays';
import { Notice } from '../../ui/controls';
import { formatBytes, type AppFile } from '../../lib/files';
import { giveFiles } from '../../lib/handoff';
import { eraseAll, listProjects, removeProject, type ProjectInfo } from '../../lib/db';

const ERASED = 'pdf-editor:erased';

export function Home() {
  const [files, setFiles] = useState<AppFile[]>([]), [errors, setErrors] = useState<string[]>([]);
  const take = async (f: File[]) => { const r = await takeFiles(f, null); setErrors(r.errors); if (r.ok.length) setFiles(r.ok); };
  const over = useFileDrop(take);
  return (
    <>
      <Hero over={over} onFiles={take} errors={errors} />
      <Projects />
      <Catalogue />
      <Privacy />
      {files.length ? <NextStep files={files} onClose={() => setFiles([])} /> : null}
    </>
  );
}

function Hero({ over, onFiles, errors }: { over: boolean; onFiles: (f: File[]) => void; errors: string[] }) {
  return (
    <section className="hero">
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <h1><span>Sign the letter.</span> <span>Skip the ads.</span></h1>
          <p className="lede">A free PDF editor and converter that works entirely inside your browser. No upload, no account, no watermark.</p>
          <div className="hero-actions">
            <FileButton accept={null} multiple onFiles={onFiles} className="btn primary big">Open a file</FileButton>
            <Link to="/tools/sign-pdf" className="btn big line"><PenNib size={20} aria-hidden />Sign a PDF</Link>
          </div>
          {errors.length ? <ul className="error-list" role="alert">{errors.map((e) => <li key={e} className="error-text">{e}</li>)}</ul> : null}
        </div>
        <div className="table" data-over={over || undefined}>
          <div className="letter">
            <CropMarks />
            <div className="letter-text" aria-hidden>
              <p className="letter-head">Paperkite Studio</p>
              <p>Dear Asha,</p>
              <p>We loved meeting you, and we would like you to join us as a design intern this summer. You will work with a small team on books, posters and one very large map.</p>
              <p>If the terms on the next page suit you, sign below and send this back by Friday.</p>
              <div className="letter-sign"><span className="ink">Asha Verma</span></div>
            </div>
            <div className="letter-over" aria-hidden><p>Let go to open it</p></div>
          </div>
          <p className="table-note">Drop any file here. It opens on your device and goes nowhere else.</p>
        </div>
      </div>
    </section>
  );
}

function NextStep({ files, onClose }: { files: AppFile[]; onClose: () => void }) {
  const tools = toolsFor(files.map((f) => f.kind)), lead = tools.filter((t) => t.featured), rest = tools.filter((t) => !t.featured);
  const go = (t: ToolMeta) => { giveFiles(files); navigate(`/tools/${t.id}`); };
  const row = (t: ToolMeta) => <li key={t.id}><button type="button" className="entry" onClick={() => go(t)}><t.icon size={26} weight="duotone" aria-hidden /><span><b>{t.name}</b><span>{t.blurb}</span></span></button></li>;
  return (
    <Dialog title={files.length === 1 ? 'What should we do with it?' : `What should we do with ${files.length} files?`} onClose={onClose} wide>
      <p className="hint filenames">{files.slice(0, 4).map((f) => f.name).join(', ')}{files.length > 4 ? ` and ${files.length - 4} more` : ''} ({formatBytes(files.reduce((a, f) => a + f.size, 0))})</p>
      {tools.length ? <><ul className="entries">{lead.map(row)}</ul>{rest.length ? <ul className="entries rest">{rest.map(row)}</ul> : null}</>
        : <Notice tone="care">No tool takes this combination. Open files of one type at a time.</Notice>}
    </Dialog>
  );
}

function Projects() {
  const [list, set] = useState<ProjectInfo[]>([]);
  useEffect(() => { const read = () => void listProjects().then(set, () => {}); read(); addEventListener(ERASED, read); return () => removeEventListener(ERASED, read); }, []);
  if (!list.length) return null;
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <section className="wrap projects" aria-labelledby="projects">
      <h2 id="projects">Pick up where you left off</h2>
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <Link to={`/tools/edit-pdf?project=${p.id}`} className="project"><FilePdf size={28} weight="duotone" aria-hidden /><span><b>{p.name}</b><span>Saved {when.format(p.updated)}</span></span></Link>
            <button type="button" className="btn icon danger" aria-label={`Delete saved copy of ${p.name}`} onClick={async () => {
              if (await confirmAction({ title: 'Delete this saved copy?', body: `Your unfinished changes to “${p.name}” will be erased from this browser. Files you downloaded are not affected.`, yes: 'Delete copy', danger: true })) { await removeProject(p.id); set((l) => l.filter((x) => x.id !== p.id)); }
            }}><Trash size={18} aria-hidden /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const readParams = () => { const p = new URLSearchParams(location.search), g = p.get('group'); return { q: p.get('q') ?? '', group: (GROUPS.some((x) => x.id === g) ? g : 'all') as Group | 'all' }; };

function Catalogue() {
  const [{ q, group }, set] = useState(readParams), dq = useDeferredValue(q), input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const p = new URLSearchParams(); if (q) p.set('q', q); if (group !== 'all') p.set('group', group);
    history.replaceState(null, '', `${location.pathname}${p.size ? `?${p}` : ''}${location.hash}`);
  }, [q, group]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,select,dialog')) { e.preventDefault(); input.current?.focus(); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const found = searchTools(dq).filter((t) => group === 'all' || t.group === group);
  const sections = GROUPS.map((g) => ({ ...g, tools: found.filter((t) => t.group === g.id) })).filter((g) => g.tools.length);
  return (
    <section id="tools" className="catalogue wrap" aria-labelledby="tools-h">
      <div className="cat-head">
        <h2 id="tools-h">Everything on the bench</h2>
        <div className="search">
          <MagnifyingGlass size={20} aria-hidden />
          <input ref={input} type="search" name="q" className="input" aria-label="Search tools" placeholder="Try “signature” or “word”…" autoComplete="off" value={q} onChange={(e) => set((s) => ({ ...s, q: e.target.value }))} />
          {q ? <button type="button" className="btn icon" aria-label="Clear search" onClick={() => { set((s) => ({ ...s, q: '' })); input.current?.focus(); }}><X size={17} aria-hidden /></button> : null}
        </div>
      </div>
      <div className="tabs" role="group" aria-label="Filter by category">
        {[{ id: 'all' as const, name: 'All' }, ...GROUPS].map((g) => <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => set((s) => ({ ...s, group: g.id }))}>{g.name}</button>)}
      </div>
      <p className="sr" role="status">{found.length} {found.length === 1 ? 'tool' : 'tools'} shown</p>
      {sections.map((g) => (
        <section key={g.id} className="cat" aria-labelledby={`g-${g.id}`}>
          <div className="cat-title"><h3 id={`g-${g.id}`}>{g.name}</h3><p>{g.blurb}</p></div>
          <ul className="entries">
            {g.tools.map((t) => <li key={t.id}><Link to={`/tools/${t.id}`} className="entry"><t.icon size={26} weight="duotone" aria-hidden /><span><b>{t.name}{t.caveat ? <em>{t.caveat}</em> : null}</b><span>{t.blurb}</span></span></Link></li>)}
          </ul>
        </section>
      ))}
      {found.length ? null : <div className="cat-none"><p>Nothing here matches “{q}”{group === 'all' ? '' : ' in this category'}.</p><button type="button" className="btn line" onClick={() => set({ q: '', group: 'all' })}><ArrowUUpLeft size={18} aria-hidden />Show all {TOOLS.length} tools</button></div>}
    </section>
  );
}

/** Not a slogan: the browser's own log of what this page has requested. */
function RequestLog() {
  const [r, set] = useState({ total: 0, other: 0 });
  useEffect(() => {
    const read = () => { const l = performance.getEntriesByType('resource').filter((e) => /^https?:/.test(e.name)); set({ total: l.length, other: l.filter((e) => new URL(e.name).origin !== location.origin).length }); };
    read(); const t = setInterval(read, 3000); return () => clearInterval(t);
  }, []);
  return (
    <dl className="log">
      <div><dt>Requests this page has made</dt><dd className="num">{r.total}</dd></div>
      <div><dt>Of those, sent to anyone else</dt><dd className="num">{r.other}</dd></div>
    </dl>
  );
}

function Privacy() {
  return (
    <section id="privacy" className="privacy" aria-labelledby="privacy-h">
      <div className="wrap privacy-grid">
        <div>
          <h2 id="privacy-h">Your file never leaves. Here is how to check.</h2>
          <p className="lede">This site is a folder of static files. There is no server program behind it that could receive a document, and your browser is told to block any connection to another address.</p>
          <RequestLog />
          <p className="small">Counted live by your browser. Every request is for a piece of the app itself, such as a font or a tool you opened.</p>
        </div>
        <ul className="proofs">
          <li><h3>Go offline</h3><p>Open a tool, switch off your connection, then sign and export. It still works.</p></li>
          <li><h3>Watch the network</h3><p>Open your browser’s developer tools, choose Network, and export a file. Nothing is sent.</p></li>
          <li><h3>Read the rules</h3><p>The page’s security policy allows connections to this site only. It is in the first lines of the page source.</p></li>
          <li>
            <h3>Clear what you kept</h3><p>Signatures and unfinished work are saved only if you ask, and only in this browser.</p>
            <button type="button" className="btn" onClick={async () => { if (await confirmAction({ title: 'Erase everything saved here?', body: 'Saved signatures and unfinished projects will be removed from this browser. This cannot be undone.', yes: 'Erase everything', danger: true })) { await eraseAll(); dispatchEvent(new Event(ERASED)); toast('Everything saved in this browser is erased'); } }}><LockSimple size={17} aria-hidden />Erase saved data</button>
          </li>
        </ul>
      </div>
    </section>
  );
}
