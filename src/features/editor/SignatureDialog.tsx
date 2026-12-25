import { useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwise, Eraser, Trash } from '@phosphor-icons/react';
import '@fontsource/mrs-saint-delafield/latin-400.css';
import '@fontsource/homemade-apple/latin-400.css';
import '@fontsource/la-belle-aurore/latin-400.css';
import '@fontsource/caveat/latin-500.css';
import '@fontsource/herr-von-muellerhoff/latin-400.css';
import { Dialog, toast } from '../../ui/overlays';
import { Check, ColorPicker, Notice, Range, Segmented } from '../../ui/controls';
import { FileButton, takeFiles } from '../../ui/Dropzone';
import { listSignatures, removeSignature, saveSignature, type SavedAsset, type SavedSignature } from '../../lib/db';
import { rasterBytes } from '../../lib/images';
import { RASTER, uid } from '../../lib/files';
import { AppError, toAppError } from '../../lib/errors';
import { drawStrokes, hasAlpha, liftInk, plain, toAsset, typedInk, type Stroke } from './ink';

const INK = [['Black', '#1d1a18'], ['Ink blue', '#1f3a7a'], ['Espresso', '#4a3426']] as const;
const HANDS = [['Herr Von Muellerhoff', 1.55], ['Mrs Saint Delafield', 1.5], ['La Belle Aurore', 1], ['Homemade Apple', 0.8], ['Caveat', 1.15]] as const;
type Tab = 'draw' | 'type' | 'upload' | 'saved';

export function SignatureDialog({ onClose, onUse }: { onClose: () => void; onUse: (a: SavedAsset) => void }) {
  const [tab, setTab] = useState<Tab>('draw'), [ink, setInk] = useState<string>(INK[1][1]), [keep, setKeep] = useState(false), [err, setErr] = useState(''), [saved, setSaved] = useState<SavedSignature[]>([]), [busy, setBusy] = useState(false);
  const source = useRef<(() => Promise<HTMLCanvasElement> | HTMLCanvasElement) | null>(null);
  useEffect(() => { listSignatures().then((s) => { setSaved(s); if (s.length) setTab('saved'); }, () => {}); }, []);
  const use = async () => {
    setErr(''); setBusy(true);
    try {
      if (!source.current) throw new AppError('empty', tab === 'upload' ? 'Choose a picture of your signature first.' : 'There is no ink here yet.');
      const a = await toAsset(await source.current());
      if (keep) await saveSignature({ ...a, id: uid(), created: Date.now() }).then(() => toast('Signature saved in this browser'), () => toast('Your browser refused to save it, but you can still use it now'));
      onUse(a);
    } catch (e) { setErr(toAppError(e).message); setBusy(false); }
  };
  const go = (t: Tab) => { setTab(t); setErr(''); source.current = null; };
  return (
    <Dialog title="Your signature" onClose={onClose} wide foot={tab === 'saved' ? undefined : <><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" onClick={use} disabled={busy}>Place signature</button></>}>
      <Segmented label="How to add it" hideLabel value={tab} onChange={go} options={[...(saved.length ? [{ value: 'saved' as const, label: 'Saved' }] : []), { value: 'draw', label: 'Draw' }, { value: 'type', label: 'Type' }, { value: 'upload', label: 'Upload' }]} />
      {tab === 'draw' ? <Draw ink={ink} source={source} /> : tab === 'type' ? <Type ink={ink} source={source} /> : tab === 'upload' ? <Upload source={source} onError={setErr} />
        : <ul className="saved-sigs">{saved.map((s, i) => <li key={s.id}><SavedPic s={s} label={`Use saved signature ${i + 1}`} onUse={() => onUse(s)} /><button type="button" className="btn icon danger" aria-label={`Delete saved signature ${i + 1}`} onClick={async () => { await removeSignature(s.id); const l = saved.filter((x) => x.id !== s.id); setSaved(l); toast('Signature deleted from this browser'); if (!l.length) go('draw'); }}><Trash size={18} aria-hidden /></button></li>)}</ul>}
      {err ? <p className="error-text" role="alert">{err}</p> : null}
      {tab === 'draw' || tab === 'type' ? <ColorPicker label="Ink" value={ink} onChange={(c) => setInk(c ?? INK[0][1])} colors={INK} /> : null}
      {tab === 'saved' ? null : <Check checked={keep} onChange={setKeep} hint="Off by default. It is stored only here, never sent, and you can delete it at any time. Leave this off on a shared computer.">Remember this signature in this browser</Check>}
    </Dialog>
  );
}
function SavedPic({ s, label, onUse }: { s: SavedAsset; label: string; onUse: () => void }) {
  const [u, set] = useState('');
  useEffect(() => { const x = URL.createObjectURL(new Blob([s.bytes as BlobPart], { type: 'image/png' })); set(x); return () => URL.revokeObjectURL(x); }, [s]);
  return <button type="button" className="saved-sig" aria-label={label} onClick={onUse}>{u ? <img src={u} alt="" width={s.w} height={s.h} /> : null}</button>;
}

type Source = { current: (() => Promise<HTMLCanvasElement> | HTMLCanvasElement) | null };
function Draw({ ink, source }: { ink: string; source: Source }) {
  const ref = useRef<HTMLCanvasElement>(null), [strokes, setStrokes] = useState<Stroke[]>([]), live = useRef<Stroke | null>(null), weight = 3;
  const paint = () => { const c = ref.current!; const r = c.getBoundingClientRect(), k = Math.min(3, devicePixelRatio || 1); if (c.width !== Math.round(r.width * k)) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); } const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); drawStrokes(g, live.current ? [...strokes, live.current] : strokes, ink, k, weight); };
  useEffect(paint);
  useEffect(() => { const o = new ResizeObserver(paint); o.observe(ref.current!); return () => o.disconnect(); });
  source.current = strokes.length ? () => { const r = ref.current!.getBoundingClientRect(), c = document.createElement('canvas'), k = 4; c.width = r.width * k; c.height = r.height * k; drawStrokes(c.getContext('2d')!, strokes, ink, k, weight); return c; } : null;
  const at = (e: { clientX: number; clientY: number; timeStamp: number; pressure: number; pointerType: string }) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp, p: e.pointerType === 'pen' ? e.pressure : 0 }; };
  return (
    <div className="pad">
      <canvas ref={ref} role="img" aria-label={strokes.length ? 'Your drawn signature' : 'Drawing area. To sign without drawing, choose Type or Upload.'}
        onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); live.current = [at(e)]; paint(); }}
        onPointerMove={(e) => { if (!live.current) return; for (const c of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) live.current.push(at(c)); paint(); }}
        onPointerUp={() => { const s = live.current; live.current = null; if (s) setStrokes((l) => [...l, s]); }} onPointerCancel={() => { live.current = null; paint(); }} />
      <span className="pad-line" aria-hidden />
      {strokes.length ? null : <p aria-hidden>Sign here with a finger, pen or mouse</p>}
      <div className="pad-tools"><button type="button" className="btn icon" aria-label="Undo last stroke" title="Undo last stroke" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))}><ArrowCounterClockwise size={18} aria-hidden /></button><button type="button" className="btn icon" aria-label="Clear" title="Clear" disabled={!strokes.length} onClick={() => setStrokes([])}><Eraser size={18} aria-hidden /></button></div>
    </div>
  );
}
function Type({ ink, source }: { ink: string; source: Source }) {
  const [text, setText] = useState(''), [hand, setHand] = useState<string>(HANDS[0][0]);
  source.current = text.trim() ? () => typedInk(text.trim(), hand, ink) : null;
  return (
    <>
      <div className="field"><label htmlFor="sig-name">Your name</label><input id="sig-name" name="signature-name" className="input" autoComplete="off" spellCheck={false} maxLength={60} value={text} onChange={(e) => setText(e.target.value)} /></div>
      <fieldset className="hands"><legend className="label">Handwriting</legend>
        {HANDS.map(([f, k]) => <label key={f}><input type="radio" name="hand" checked={hand === f} onChange={() => setHand(f)} aria-label={f} /><span style={{ fontFamily: `"${f}"`, fontSize: `calc(var(--hand, 30px) * ${k})`, color: ink }} aria-hidden>{text.trim() || 'Your name'}</span></label>)}</fieldset>
    </>
  );
}
function Upload({ source, onError }: { source: Source; onError: (s: string) => void }) {
  const [bmp, setBmp] = useState<ImageBitmap | null>(null), [clean, setClean] = useState(true), [strength, setStrength] = useState(0.6), [ink, setInk] = useState<string | null>(null), host = useRef<HTMLDivElement>(null);
  useEffect(() => () => bmp?.close(), [bmp]);
  useEffect(() => {
    if (!bmp) { source.current = null; return; }
    const c = clean ? liftInk(bmp, { strength, ink }) : plain(bmp, ink);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Your uploaded signature');
    host.current!.replaceChildren(c); source.current = () => c;
  }, [bmp, clean, strength, ink, source]);
  const take = async (files: File[]) => {
    onError('');
    const { ok, errors } = await takeFiles(files.slice(0, 1), [...RASTER, 'svg']);
    if (errors[0]) return onError(errors[0]);
    try { const b = await createImageBitmap(new Blob([(await rasterBytes(ok[0]!)) as BlobPart])); setClean(!hasAlpha(b)); setBmp(b); } catch (e) { onError(e instanceof AppError ? e.message : 'Your browser cannot read this image. Try a PNG or JPG.'); }
  };
  return (
    <>
      <div className="sig-preview" ref={host} hidden={!bmp} />
      <div className="row" style={{ alignItems: 'center' }}><FileButton accept={[...RASTER, 'svg']} multiple={false} onFiles={take} className={bmp ? 'btn line' : 'btn primary big'}>{bmp ? 'Choose another picture' : 'Choose a picture'}</FileButton>{bmp ? null : <p className="hint">A phone photo of your signature on white paper works well.</p>}</div>
      {bmp ? <>
        <Check checked={clean} onChange={setClean} hint="Keeps the ink and makes the paper clear.">Remove the paper</Check>
        {clean ? <Range label="Ink pickup" min={0} max={1} step={0.05} value={strength} onChange={setStrength} format={(v) => `${Math.round(v * 100)}%`} /> : null}
        <ColorPicker label="Ink colour" value={ink} onChange={setInk} none="Keep original" colors={INK} />
      </> : <Notice>The picture is read here in your browser. It is not uploaded.</Notice>}
    </>
  );
}
