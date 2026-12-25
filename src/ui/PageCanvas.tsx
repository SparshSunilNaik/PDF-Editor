import { useEffect, useRef, useState } from 'react';
import { freeCanvas, renderPage, type PDFDocumentProxy } from '../lib/pdfjs';

/** One rendered page. It draws only while near the screen and gives its memory back afterwards. */
export function PageCanvas({ doc, index, width, height, rotate = 0, margin = '600px', label }: { doc: PDFDocumentProxy; index: number; width: number; height: number; rotate?: number; margin?: string; label?: string }) {
  const host = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(([e]) => setNear(e!.isIntersecting), { rootMargin: margin }); o.observe(host.current!); return () => o.disconnect(); }, [margin]);
  useEffect(() => {
    if (!near) { const c = host.current?.querySelector('canvas'); if (c) { freeCanvas(c); c.remove(); delete host.current!.dataset.ready; } return; }
    let job: ReturnType<typeof renderPage> | null = null;
    const has = !!host.current!.querySelector('canvas');
    // While zooming, stretch the old picture and redraw once the size settles.
    const t = setTimeout(() => {
      job = renderPage(doc, index, { width: Math.round(width * Math.min(devicePixelRatio || 1, 3)) });
      job.promise.then((c) => { const h = host.current; if (!h) return freeCanvas(c); const old = h.querySelector('canvas'); h.prepend(c); if (old) { freeCanvas(old); old.remove(); } h.dataset.ready = 'true'; setFailed(false); }, (e) => { if (e.code !== 'cancelled') setFailed(true); });
    }, has ? 160 : 0);
    return () => { clearTimeout(t); job?.cancel(); };
  }, [near, doc, index, width]);
  const turned = rotate % 180 !== 0, k = turned ? Math.min(width / height, height / width, 1) : 1;
  return <div ref={host} className="page-canvas" style={{ width, height, rotate: rotate ? `${rotate}deg` : undefined, scale: k !== 1 ? String(k) : undefined }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>{failed ? <p className="hint">This page could not be drawn.</p> : null}</div>;
}
