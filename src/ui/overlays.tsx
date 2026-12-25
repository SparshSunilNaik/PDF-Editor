import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CheckCircle, X } from '@phosphor-icons/react';
import { createStore, useStore } from '../lib/store';

/* ---------- Dialog ---------- */
export function Dialog({ title, onClose, children, foot, wide }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!; const back = document.activeElement as HTMLElement | null; if (!d.open) d.showModal(); return () => { d.close(); back?.focus?.({ preventScroll: true }); }; }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog-head"><h2 id={id}>{title}</h2><button type="button" className="btn icon" aria-label="Close" onClick={onClose}><X size={20} aria-hidden /></button></div>
      <div className="dialog-body">{children}</div>
      {foot ? <div className="dialog-foot">{foot}</div> : null}
    </dialog>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
const toasts = createStore<Toast[]>([]);
let n = 0;
const dismiss = (id: number) => toasts.set((t) => t.filter((x) => x.id !== id));
export function toast(text: string, action?: Toast['action']) {
  const id = ++n;
  toasts.set((t) => [...t.slice(-2), { id, text, action }]);
  setTimeout(() => dismiss(id), action ? 9000 : 5000);
}

/* ---------- Questions asked from anywhere ---------- */
type Ask =
  | { kind: 'password'; name: string; wrong: boolean; done: (v: string | null) => void }
  | { kind: 'confirm'; title: string; body: string; yes: string; no: string; danger?: boolean; done: (v: boolean) => void };
const ask = createStore<Ask | null>(null);
const pose = <T,>(make: (done: (v: T) => void) => Ask) => new Promise<T>((ok) => ask.set(make((v) => { ask.set(null); ok(v); })));
export const askPassword = (name: string, wrong = false) => pose<string | null>((done) => ({ kind: 'password', name, wrong, done }));
export const confirmAction = (q: { title: string; body: string; yes: string; no?: string; danger?: boolean }) => pose<boolean>((done) => ({ no: 'Cancel', ...q, kind: 'confirm', done }));

function PasswordDialog({ q }: { q: Extract<Ask, { kind: 'password' }> }) {
  const [v, set] = useState(''), id = useId();
  return (
    <Dialog title="This PDF needs a password" onClose={() => q.done(null)}
      foot={<><button type="button" className="btn" onClick={() => q.done(null)}>Skip this file</button><button type="submit" form={id} className="btn primary">Open PDF</button></>}>
      <form id={id} onSubmit={(e) => { e.preventDefault(); if (v) q.done(v); }} className="field">
        <label htmlFor={`${id}p`}>Password for “{q.name}”</label>
        <input id={`${id}p`} className="input" type="password" name="pdf-password" autoComplete="off" autoFocus value={v} onChange={(e) => set(e.target.value)} aria-invalid={q.wrong} aria-describedby={`${id}h`} />
        <p id={`${id}h`} className={q.wrong ? 'error-text' : 'hint'}>{q.wrong ? 'That password does not open this file. Check capitals and try again.' : 'It is used here in your browser and is not stored.'}</p>
      </form>
    </Dialog>
  );
}

export function Overlays() {
  const q = useStore(ask, (s) => s), list = useStore(toasts, (s) => s);
  return (
    <>
      {q?.kind === 'password' ? <PasswordDialog key={String(q.wrong) + q.name} q={q} /> : null}
      {q?.kind === 'confirm' ? (
        <Dialog title={q.title} onClose={() => q.done(false)}
          foot={<><button type="button" className="btn" onClick={() => q.done(false)}>{q.no}</button><button type="button" className={`btn ${q.danger ? 'danger line' : 'primary'}`} onClick={() => q.done(true)}>{q.yes}</button></>}>
          <p>{q.body}</p>
        </Dialog>
      ) : null}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div className="toast" key={t.id}>
            <CheckCircle size={19} weight="fill" aria-hidden /><span>{t.text}</span>
            {t.action ? <button type="button" className="btn" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button> : null}
            <button type="button" className="btn icon" aria-label="Dismiss" onClick={() => dismiss(t.id)}><X size={16} aria-hidden /></button>
          </div>
        ))}
      </div>
    </>
  );
}
