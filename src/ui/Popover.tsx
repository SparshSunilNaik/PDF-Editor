import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
/** Native popover: it sits above everything, closes on Escape or an outside press, and needs no focus trap. */
export function Popover({ label, button, children, className = 'btn' }: { label: string; button: ReactNode; children: ReactNode; className?: string }) {
  const id = useId(), pop = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  const place = () => {
    const b = btn.current!.getBoundingClientRect(), p = pop.current!, r = p.getBoundingClientRect(), below = innerHeight - b.bottom > r.height + 16 || b.top < r.height + 16;
    p.style.left = `${Math.max(10, Math.min(innerWidth - r.width - 10, b.left + b.width / 2 - r.width / 2))}px`;
    p.style.top = `${below ? Math.min(b.bottom + 8, innerHeight - r.height - 10) : b.top - r.height - 8}px`;
  };
  // Measured after the contents are in, so a menu near the bottom of a phone opens upwards.
  useLayoutEffect(() => { if (open) place(); }, [open]);
  return (
    <>
      <button ref={btn} type="button" className={className} popoverTarget={id} aria-label={label} title={label} aria-expanded={open}>{button}</button>
      <div ref={pop} id={id} popover="auto" className="pop" role="group" aria-label={label} onToggle={(e) => { const o = e.newState === 'open'; setOpen(o); }} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}>{open ? children : null}</div>
    </>
  );
}
