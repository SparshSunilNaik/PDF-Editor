import { startTransition, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const subs = new Set<() => void>();
let guard: (() => boolean) | null = null;
/** Ask before leaving a screen with unsaved work. Returns a function that removes the guard. */
export const setLeaveGuard = (g: () => boolean) => { guard = g; return () => { if (guard === g) guard = null; }; };

export const href = (path: string) => `${BASE}${path}`;
export const currentPath = () => {
  const p = location.pathname;
  const inner = p.startsWith(BASE) ? p.slice(BASE.length) : p;
  return inner.replace(/\/index\.html$/, '/').replace(/(.)\/$/, '$1') || '/';
};
let path = currentPath();
let url = location.href;
const update = () => { path = currentPath(); url = location.href; startTransition(() => subs.forEach((f) => f())); };
addEventListener('popstate', () => {
  if (currentPath() !== path && guard && !guard()) { history.pushState(null, '', url); return; }
  update();
});
export function navigate(to: string, o: { force?: boolean } = {}) {
  if (!o.force && guard && !guard()) return;
  guard = null;
  history.pushState(null, '', href(to));
  update();
  if (!to.includes('#')) scrollTo(0, 0);
}
export const usePath = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => path);

export function Link({ to, onClick, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      {...rest}
      href={href(to)}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
        const id = to.split('#')[1];
        if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
      }}
    />
  );
}
