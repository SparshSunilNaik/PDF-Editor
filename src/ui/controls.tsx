import { useEffect, useId, useState, type ReactNode } from 'react';
import { CheckCircle, Info, Palette, WarningCircle, WarningDiamond } from '@phosphor-icons/react';

export function Segmented<T extends string | number>({ label, value, onChange, options, hideLabel }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; aria?: string }[]; hideLabel?: boolean }) {
  const name = useId();
  return (
    <fieldset className="field">
      <legend className={hideLabel ? 'sr' : undefined}>{label}</legend>
      <div className="segmented">
        {options.map((o) => (
          <label key={String(o.value)}><input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} aria-label={o.aria} /><span>{o.label}</span></label>
        ))}
      </div>
    </fieldset>
  );
}

export function Check({ checked, onChange, children, hint }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; hint?: ReactNode }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{children}{hint ? <span className="hint">{hint}</span> : null}</span></label>;
}

export function Range({ label, value, onChange, min, max, step = 1, format = String }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => string }) {
  const id = useId();
  return (
    <div className="range">
      <div><label htmlFor={id} className="label">{label}</label><output htmlFor={id}>{format(value)}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={format(value)} onChange={(e) => onChange(+e.target.value)} />
    </div>
  );
}

/** Commits on blur, Enter or arrow keys, so half-typed numbers never reach the document. */
export function NumberField({ label, value, onChange, min = -Infinity, max = Infinity, step = 1, suffix, compact }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string; compact?: boolean }) {
  const id = useId(), shown = String(+value.toFixed(1)), [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = (raw: string) => { const n = parseFloat(raw); if (Number.isFinite(n)) { const c = Math.min(max, Math.max(min, n)); setDraft(String(c)); if (c !== +shown) onChange(c); } else setDraft(shown); };
  return (
    <div className={compact ? 'numfield compact' : 'field'}>
      <label htmlFor={id}>{label}</label>
      <div className={suffix ? 'suffix' : undefined}>
        <input id={id} className="input num" type="text" inputMode="decimal" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit(e.currentTarget.value);
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); commit(String((parseFloat(draft) || 0) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))); }
          }} />
        {suffix ? <span aria-hidden>{suffix}</span> : null}
      </div>
    </div>
  );
}

export const INKS = [['Espresso', '#2b2320'], ['Ink blue', '#1f3a7a'], ['Red', '#a3282e'], ['Green', '#3d6b45'], ['White', '#ffffff']] as const;
export function ColorPicker({ label, value, onChange, none, colors = INKS }: { label: string; value: string | null; onChange: (v: string | null) => void; none?: string; colors?: readonly (readonly [string, string])[] }) {
  const custom = value !== null && !colors.some(([, c]) => c === value);
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="label">{label}</span>
      <div className="swatches">
        {none ? <button type="button" className="swatch none" aria-label={none} title={none} aria-pressed={value === null} onClick={() => onChange(null)} /> : null}
        {colors.map(([name, c]) => <button key={c} type="button" className="swatch" style={{ '--c': c } as never} aria-label={name} title={name} aria-pressed={value === c} onClick={() => onChange(c)} />)}
        <label className="swatch custom" title="Another colour" style={custom ? { background: value, boxShadow: '0 0 0 2.5px var(--kiln)' } : undefined}>
          {custom ? null : <Palette size={16} aria-hidden />}
          <input type="color" aria-label={`${label}: another colour`} value={value ?? '#c56b4e'} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

const ICON = { info: Info, good: CheckCircle, care: WarningDiamond, bad: WarningCircle };
export function Notice({ tone = 'info', children }: { tone?: keyof typeof ICON; children: ReactNode }) {
  const I = ICON[tone];
  return <div className={`notice ${tone}`} role={tone === 'bad' ? 'alert' : undefined}><I size={20} weight="duotone" aria-hidden /><div>{children}</div></div>;
}

export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  const f = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <div className="field" role="status">
      <span className="label">{label}</span>
      <div className={`progress${total ? '' : ' wait'}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={total ? Math.round(f * 100) : undefined}><div style={total ? { transform: `scaleX(${f})` } : undefined} /></div>
    </div>
  );
}
