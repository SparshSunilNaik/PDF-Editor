import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUUpLeft, ArrowUUpRight, DownloadSimple, FloppyDisk, Keyboard, MagnifyingGlassMinus, MagnifyingGlassPlus, X } from '@phosphor-icons/react';
import '../../styles/editor.css';
import type { ToolMeta } from '../../registry/tools';
import { ToolPage } from '../../flows/ToolPage';
import { Dropzone, takeFiles, useFileDrop } from '../../ui/Dropzone';
import { Dialog, toast } from '../../ui/overlays';
import { Notice } from '../../ui/controls';
import { Popover } from '../../ui/Popover';
import { openPdf, pageText } from '../../lib/pdfjs';
import { AppError, toAppError } from '../../lib/errors';
import { download, pdfBlob, stem, uid, type AppFile } from '../../lib/files';
import { clearFiles, peekFiles } from '../../lib/handoff';
import { getProject, removeProject, saveProject } from '../../lib/db';
import { embeddable } from '../../lib/images';
import { useStore } from '../../lib/store';
import { call } from '../../engine/client';
import { setLeaveGuard } from '../../app/router';
import { createEditor, readPages, type Editor, type Spot } from './state';
import { loadEditorFonts } from './text';
import { Filmstrip, Stage, type StageApi } from './Stage';
import { PropertyBar, SHORTCUTS, ToolStrip } from './Bars';
import { SignatureDialog } from './SignatureDialog';

type Session = { ed: Editor; projectId: string | null };
export default function EditorTool({ tool }: { tool: ToolMeta }) {
  const [session, setSession] = useState<Session | null>(null), [error, setError] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const live = useRef<Editor | null>(null);
  const open = useCallback(async (file: AppFile, project?: string) => {
    setBusy(true); setError([]);
    try {
      const [pdf] = await Promise.all([openPdf(file), loadEditorFonts()]), pages = await readPages(pdf);
      const saved = project ? await getProject(project) : undefined, ed = createEditor(pdf, pages, saved?.elements);
      if (saved) for (const [id, a] of Object.entries(saved.assets)) ed.addAsset(a, id);
      live.current = ed; setSession({ ed, projectId: project ?? null });
    } catch (e) { setError([toAppError(e).message]); }
    setBusy(false);
  }, []);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('project'), [f] = peekFiles(); clearFiles();
    if (id) void getProject(id).then((p) => (p ? open({ id: p.id, name: p.name, size: p.bytes.length, kind: 'pdf', bytes: p.bytes }, id) : setError(['That saved copy is no longer in this browser.'])), (e) => setError([toAppError(e).message]));
    else if (f) void open(f);
    return () => live.current?.dispose();
  }, [open]);
  if (session) return <Workspace key={session.ed.pdf.file.id} {...session} sign={tool.id === 'sign-pdf'} onClose={() => { session.ed.dispose(); live.current = null; setSession(null); }} />;
  return <ToolPage tool={tool}>{busy ? <p className="loading" role="status">Opening your PDF…</p> : <Dropzone accept={['pdf']} multiple={false} onFiles={([f]) => f && open(f)} errors={error} title={tool.id === 'sign-pdf' ? 'Drop the PDF you need to sign' : 'Drop a PDF to edit'} />}</ToolPage>;
}

/** Look for wording such as “Signature: ____” so a signature can be moved straight to it. */
async function findSpots(ed: Editor): Promise<Spot[]> {
  const out: Spot[] = [];
  for (let i = 0; i < Math.min(ed.pages.length, 60) && out.length < 12; i++) {
    const bits = await pageText(await ed.pdf.doc.getPage(i + 1));
    for (const [n, b] of bits.entries()) {
      const m = /\b(signature|signed(?: by)?|sign here|authori[sz]ed signatory)\b/i.exec(b.str);
      if (!m || b.str.length > 70 || b.h < 1 || Math.abs(b.dy ?? 0) > 0.1) continue;
      const line = b.str.indexOf('_'), next = bits.slice(n + 1, n + 4).find((x) => Math.abs(x.y - b.y) < 3 && /_{3,}/.test(x.str));
      const x = next ? next.x : line >= 0 ? b.x + (b.w * line) / b.str.length : /[:\s]$/.test(b.str) || b.str.length < 14 ? b.x + (/:\s*$/.test(b.str) ? b.w + 6 : 0) : b.x;
      const above = !next && line < 0 && !/:\s*$/.test(b.str);
      out.push({ page: i, x, y: above ? b.y - b.h * 1.3 : b.y + 3, label: b.str.replace(/[_\s:.]+$/g, '').trim().slice(0, 32) || 'Signature' });
    }
  }
  return out;
}

function Workspace({ ed, projectId, sign, onClose }: Session & { sign: boolean; onClose: () => void }) {
  const stage = useRef<StageApi | null>(null), [signing, setSigning] = useState(sign), [help, setHelp] = useState(false), [exporting, setExporting] = useState(false), [keep, setKeep] = useState(!!projectId), [notice, setNotice] = useState(ed.pdf.certified);
  const pid = useRef<string>(projectId ?? uid()), s = useStore(ed.store, (x) => x), dirty = s.elements !== s.saved, signed = s.elements.some((e) => e.type === 'image' && e.role === 'signature');
  useEffect(() => { let on = true; findSpots(ed).then((l) => { if (on) ed.spots = l; }, () => {}); return () => { on = false; }; }, [ed]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', warn);
    const off = keep ? () => {} : setLeaveGuard(() => confirm('Leave without downloading? The changes you made to this PDF will be lost.'));
    return () => { removeEventListener('beforeunload', warn); off(); };
  }, [dirty, keep]);
  useEffect(() => {
    if (!keep) return;
    const t = setTimeout(() => { const used = new Set(s.elements.flatMap((e) => (e.type === 'image' ? [e.asset] : [])));
      saveProject({ id: pid.current, name: ed.pdf.file.name, updated: Date.now(), bytes: ed.pdf.bytes, elements: s.elements, assets: Object.fromEntries([...ed.assets].filter(([k]) => used.has(k)).map(([k, { url: _url, ...a }]) => [k, a])) }).catch(() => { setKeep(false); toast('Your browser has no room to keep this file, so it is not being saved'); }); }, 700);
    return () => clearTimeout(t);
  }, [keep, s.elements, ed]);

  const place = (f: Promise<Parameters<Editor['placeImage']>[0]>) => f.then((a) => { const c = stage.current!.centre(); ed.placeImage(a, 'image', c.page, c); }, (e) => toast(toAppError(e).message));
  const addImage = async (files: File[]) => { const { ok, errors } = await takeFiles(files.slice(0, 1), ['png', 'jpg', 'webp', 'gif', 'bmp', 'avif', 'heic', 'svg']); if (errors[0]) toast(errors[0]); if (ok[0]) await place(embeddable(ok[0], 3000)); };
  const over = useFileDrop(addImage);

  const save = useCallback(async () => {
    ed.finishEditing(); setExporting(true);
    const { elements } = ed.store.get();
    try {
      const assets = Object.fromEntries([...ed.assets].map(([k, a]) => [k, { bytes: a.bytes, type: a.type }]));
      const bytes = await call('stamp', { bytes: ed.pdf.bytes, elements, assets }), isSigned = elements.some((e) => e.type === 'image' && e.role === 'signature');
      const name = `${stem(ed.pdf.file.name)}-${isSigned ? 'signed' : 'edited'}.pdf`;
      download({ name, blob: pdfBlob(bytes) });
      ed.markSaved(); toast(`Downloaded ${name}`);
    } catch (e) { const x = toAppError(e); if (!(x instanceof AppError && x.code === 'cancelled')) toast(x.message); }
    setExporting(false);
  }, [ed]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement, typing = !!t.closest('input:not([type=range]):not([type=radio]):not([type=checkbox]),textarea,select'), mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (document.querySelector('dialog[open]')) return;
      const run = (f: () => void) => { e.preventDefault(); f(); };
      if (mod && k === 's') return run(save);
      if (typing) return;
      if (mod && k === 'z') return run(e.shiftKey ? ed.redo : ed.undo);
      if (mod && k === 'y') return run(ed.redo);
      if (mod && (k === '=' || k === '+')) return run(() => ed.setZoom(ed.store.get().zoom.value * 1.2));
      if (mod && k === '-') return run(() => ed.setZoom(ed.store.get().zoom.value / 1.2));
      if (mod && k === '0') return run(() => ed.store.set((x) => ({ ...x, zoom: { ...x.zoom, mode: 'width' } })));
      const { selected, page } = ed.store.get();
      if (mod && k === 'd' && selected) return run(() => ed.duplicate(selected));
      if (mod || e.altKey) return;
      if (k === 'escape') { ed.setTool('select'); ed.select(null); return; }
      if (k === 'pagedown') return run(() => stage.current!.goTo(Math.min(ed.pages.length - 1, page + 1)));
      if (k === 'pageup') return run(() => stage.current!.goTo(Math.max(0, page - 1)));
      if (selected) {
        if (k === 'delete' || k === 'backspace') return run(() => ed.remove(selected));
        const d = e.shiftKey ? 10 : 1, m = ({ arrowleft: [-d, 0], arrowright: [d, 0], arrowup: [0, -d], arrowdown: [0, d] } as Record<string, [number, number]>)[k];
        if (m && !t.closest('.tools,.film,.editor-top,[popover]')) return run(() => ed.nudge(...m));
        if (k === 'enter' && t.closest('.el') && ed.byId(selected)?.type === 'text') return run(() => ed.store.set((x) => ({ ...x, editing: selected })));
      }
      if (k === 's') return run(() => setSigning(true));
      if (k === '?') return run(() => setHelp(true));
      const tool = SHORTCUTS.get(k); if (tool) run(() => ed.setTool(tool));
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [ed, save]);

  // Keyboard focus follows the selection: to a new copy after duplicating, back to the document after deleting.
  useEffect(() => {
    const a = document.activeElement, on = !a || a === document.body || a.closest('.el');
    if (!on || s.editing) return;
    if (s.selected) document.querySelector<SVGGElement>(`[data-el="${s.selected}"]`)?.focus({ preventScroll: true }); else if (a?.closest('.el')) document.querySelector<HTMLElement>('.stage')?.focus({ preventScroll: true });
  }, [s.selected, s.editing]);

  const pct = Math.round(s.zoom.value * 100);
  return (
    <div className="editor" data-over={over || undefined}>
      <h1 className="sr">Editing {ed.pdf.file.name}</h1>
      <div className="editor-bars">
        <div className="editor-top">
          <button type="button" className="btn icon" aria-label="Close this PDF" title="Close this PDF" onClick={() => { if (!ed.dirty() || keep || confirm('Close without downloading? The changes you made to this PDF will be lost.')) onClose(); }}><X size={20} aria-hidden /></button>
          <p className="doc-name" title={ed.pdf.file.name}>{ed.pdf.file.name}</p>
          <div className="hist"><button type="button" className="btn icon" aria-label="Undo" title="Undo" disabled={!s.past.length} onClick={ed.undo}><ArrowUUpLeft size={20} aria-hidden /></button><button type="button" className="btn icon" aria-label="Redo" title="Redo" disabled={!s.future.length} onClick={ed.redo}><ArrowUUpRight size={20} aria-hidden /></button></div>
          <div className="zoom"><button type="button" className="btn icon" aria-label="Zoom out" title="Zoom out" onClick={() => ed.setZoom(s.zoom.value / 1.2)}><MagnifyingGlassMinus size={20} aria-hidden /></button>
            <Popover label={`Zoom, ${pct}%`} button={<span className="num">{pct}%</span>}><div className="menu">
              {([['width', 'Fit width'], ['page', 'Fit whole page']] as const).map(([m, l]) => <button key={m} type="button" className="btn" aria-pressed={s.zoom.mode === m} onClick={() => ed.store.set((x) => ({ ...x, zoom: { ...x.zoom, mode: m } }))}>{l}</button>)}
              {[1, 1.5, 2, 3].map((z) => <button key={z} type="button" className="btn num" onClick={() => ed.setZoom(z)}>{z * 100}%</button>)}</div></Popover>
            <button type="button" className="btn icon" aria-label="Zoom in" title="Zoom in" onClick={() => ed.setZoom(s.zoom.value * 1.2)}><MagnifyingGlassPlus size={20} aria-hidden /></button></div>
          <button type="button" className="btn icon keep" aria-pressed={keep} aria-label="Keep a copy in this browser" title={keep ? 'A copy is kept in this browser' : 'Keep a copy in this browser'} onClick={async () => { if (keep) { setKeep(false); await removeProject(pid.current).catch(() => {}); toast('The copy in this browser was deleted'); } else { setKeep(true); toast('Your work is now kept in this browser until you turn this off'); } }}><FloppyDisk size={20} weight={keep ? 'fill' : 'regular'} aria-hidden /></button>
          <button type="button" className="btn icon help" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setHelp(true)}><Keyboard size={20} aria-hidden /></button>
          <button type="button" className="btn primary export" onClick={save} disabled={exporting}><DownloadSimple size={19} aria-hidden /><span>{exporting ? 'Saving…' : signed ? 'Download signed PDF' : 'Download PDF'}</span></button>
        </div>
        <ToolStrip ed={ed} onSign={() => setSigning(true)} onImage={addImage} />
        <PropertyBar ed={ed} centre={() => stage.current!.centre()} goTo={(p, y) => stage.current!.goTo(p, y)} />
      </div>
      {notice ? <div className="editor-note"><Notice tone="care">This PDF already has a certificate-based signature. Any change, including yours, makes readers report that signature as invalid. If the sender relies on it, ask them how they want it signed.</Notice><button type="button" className="btn" onClick={() => setNotice(false)}>Got it</button></div> : null}
      <Stage ed={ed} api={stage} />
      {ed.pages.length > 1 ? <Filmstrip ed={ed} onGo={(p) => stage.current!.goTo(p)} /> : null}
      {signing ? <SignatureDialog onClose={() => setSigning(false)} onUse={(a) => { const c = stage.current!.centre(); ed.placeImage(a, 'signature', c.page, c); setSigning(false); requestAnimationFrame(() => document.querySelector<SVGGElement>(`[data-el="${ed.store.get().selected}"]`)?.focus({ preventScroll: true })); }} /> : null}
      {help ? <Shortcuts onClose={() => setHelp(false)} /> : null}
    </div>
  );
}

const MOD = /mac|iphone|ipad/i.test(navigator.platform) ? '⌘' : 'Ctrl';
function Shortcuts({ onClose }: { onClose: () => void }) {
  const rows = [['Add a signature', 'S'], ['Text, highlight, draw', 'T, H, P'], ['Rectangle, ellipse, line, arrow', 'R, O, L, A'], ['Check, cross, dot, comment', 'K, X, ., N'], ['Select', 'V or Esc'], ['Move the selection', 'Arrows, Shift for 10 pt'], ['Next item, previous item', 'Tab, Shift Tab'], ['Edit selected text', 'Enter'], ['Delete', 'Delete'], ['Duplicate', `${MOD} D`], ['Undo, redo', `${MOD} Z, ${MOD} Shift Z`], ['Zoom', `${MOD} + and ${MOD} −`], ['Fit width', `${MOD} 0`], ['Change page', 'Page Up, Page Down'], ['Download', `${MOD} S`], ['Move without snapping', 'Hold Alt'], ['Keep a straight line, or 15° steps', 'Hold Shift']];
  return <Dialog title="Keyboard shortcuts" onClose={onClose}><dl className="keys">{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd><kbd>{b}</kbd></dd></div>)}</dl></Dialog>;
}
