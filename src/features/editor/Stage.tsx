import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { clamp } from '../../lib/geometry';
import { PageCanvas } from '../../ui/PageCanvas';
import { Overlay } from './Overlay';
import type { Editor } from './state';

const GAP = 28, PAD = 28;
export type StageApi = { goTo: (page: number, y?: number) => void; centre: () => { page: number; x: number; y: number } };

export function Stage({ ed, api }: { ed: Editor; api: { current: StageApi | null } }) {
  const box = useRef<HTMLDivElement>(null), [view, setView] = useState({ w: 0, h: 0 }), zoomState = useStore(ed.store, (s) => s.zoom), current = useStore(ed.store, (s) => s.page);
  const { pages } = ed;
  useLayoutEffect(() => { const e = box.current!, o = new ResizeObserver(() => setView({ w: e.clientWidth, h: e.clientHeight })); o.observe(e); setView({ w: e.clientWidth, h: e.clientHeight }); return () => o.disconnect(); }, []);

  const pad = view.w < 640 ? 10 : PAD, widest = useMemo(() => Math.max(...pages.map((p) => p.w)), [pages]), pg = pages[current]!;
  const fitW = Math.min((view.w - pad * 2) / widest, 1.4), fitP = Math.min((view.h - pad * 2) / pg.h, (view.w - pad * 2) / pg.w);
  const zoom = view.w ? clamp(zoomState.mode === 'width' ? fitW : zoomState.mode === 'page' ? fitP : zoomState.value, 0.1, 5) : 0;
  const tops = useMemo(() => { let y = pad; return pages.map((p) => { const t = y; y += p.h * zoom + GAP; return t; }); }, [pages, zoom, pad]);
  useEffect(() => { if (zoom && zoomState.mode !== 'free' && zoomState.value !== zoom) ed.store.set((s) => ({ ...s, zoom: { ...s.zoom, value: zoom } })); }, [zoom, zoomState, ed]);

  const pageAt = (y: number) => { let i = 0; while (i < tops.length - 1 && tops[i + 1]! <= y) i++; return i; };
  // Zooming keeps the same point of the document under the pointer, or in the middle of the view.
  const last = useRef({ zoom: 0, tops }), focus = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const e = box.current!, p = last.current, f = focus.current ?? { x: e.clientWidth / 2, y: e.clientHeight / 2 };
    if (p.zoom && zoom && p.zoom !== zoom) {
      let i = 0; const y = e.scrollTop + f.y; while (i < p.tops.length - 1 && p.tops[i + 1]! <= y) i++;
      e.scrollTop = tops[i]! + ((y - p.tops[i]!) / p.zoom) * zoom - f.y;
      e.scrollLeft = ((e.scrollLeft + f.x) / p.zoom) * zoom - f.x;
    }
    last.current = { zoom, tops }; focus.current = null;
  }, [zoom, tops]);
  useEffect(() => {
    const e = box.current!;
    const wheel = (w: WheelEvent) => { if (!w.ctrlKey && !w.metaKey) return; w.preventDefault(); const r = e.getBoundingClientRect(); focus.current = { x: w.clientX - r.left, y: w.clientY - r.top }; ed.setZoom(ed.store.get().zoom.value * Math.exp(-clamp(w.deltaY, -50, 50) * 0.01)); };
    e.addEventListener('wheel', wheel, { passive: false });
    return () => e.removeEventListener('wheel', wheel);
  }, [ed]);

  api.current = {
    goTo: (page, y) => { box.current!.scrollTo({ top: y === undefined ? tops[page]! - pad : tops[page]! + y * zoom - view.h / 2, behavior: 'instant' }); ed.store.set((s) => ({ ...s, page })); },
    centre: () => {
      const e = box.current!, page = ed.store.get().page, p = pages[page]!, top = Math.max(tops[page]!, e.scrollTop), bottom = Math.min(tops[page]! + p.h * zoom, e.scrollTop + e.clientHeight);
      const left = Math.max(0, (Math.max(e.scrollWidth, e.clientWidth) - p.w * zoom) / 2);
      return { page, x: clamp((e.scrollLeft + e.clientWidth / 2 - left) / zoom, 0, p.w), y: clamp(((top + bottom) / 2 - tops[page]!) / zoom, 0, p.h) };
    },
  };
  const frame = useRef(0);
  const onScroll = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => { const e = box.current; if (!e) return; const n = e.scrollTop + e.clientHeight >= e.scrollHeight - 2 && tops.at(-1)! < e.scrollTop + e.clientHeight ? pages.length - 1 : pageAt(e.scrollTop + e.clientHeight * 0.4); if (n !== ed.store.get().page) ed.store.set((s) => ({ ...s, page: n })); }); };
  const [from, to] = [Math.max(0, current - 4), Math.min(pages.length - 1, current + 4)];

  return (
    <div className="stage" ref={box} onScroll={onScroll} tabIndex={0} role="region" aria-label="Document pages" onPointerDown={(e) => { if (e.target === e.currentTarget || (e.target as Element).classList.contains('stage-in')) { ed.finishEditing(); ed.select(null); } }}>
      {zoom ? (
        <div className="stage-in" style={{ height: tops.at(-1)! + pages.at(-1)!.h * zoom + pad, minWidth: widest * zoom + pad * 2 }}>
          {pages.map((p, i) => i < from || i > to ? null : (
            <div key={i} className="page" role="group" aria-label={`Page ${i + 1} and its items`} style={{ top: tops[i], width: p.w * zoom, height: p.h * zoom, marginLeft: (-p.w * zoom) / 2 }}>
              <PageCanvas doc={ed.pdf.doc} index={i} width={p.w * zoom} height={p.h * zoom} label={`Page ${i + 1} of ${pages.length}`} />
              <Overlay ed={ed} page={i} zoom={zoom} />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Filmstrip({ ed, onGo }: { ed: Editor; onGo: (page: number) => void }) {
  const page = useStore(ed.store, (s) => s.page), elements = useStore(ed.store, (s) => s.elements), row = useRef<HTMLDivElement>(null);
  const counts = useMemo(() => { const m = new Map<number, number>(); for (const e of elements) m.set(e.page, (m.get(e.page) ?? 0) + 1); return m; }, [elements]);
  useEffect(() => { const e = row.current?.children[page] as HTMLElement | undefined; if (e) row.current!.scrollTo({ left: e.offsetLeft - row.current!.clientWidth / 2 + e.offsetWidth / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [page]);
  return (
    <nav className="film" aria-label="Pages"><div className="film-row" ref={row}>
      {ed.pages.map((p, i) => { const h = 74, w = Math.max(30, Math.min(120, (p.w / p.h) * h)), n = counts.get(i); return (
        <button key={i} type="button" className="frame-btn" aria-current={i === page ? 'page' : undefined} aria-label={`Page ${i + 1}${n ? `, ${n} added` : ''}`} onClick={() => onGo(i)}>
          <span className="frame-pic" style={{ width: w, height: h }}><PageCanvas doc={ed.pdf.doc} index={i} width={w} height={h} margin="200px" />{n ? <i className="badge num" aria-hidden>{n}</i> : null}</span><span className="num" aria-hidden>{i + 1}</span>
        </button>); })}
    </div></nav>
  );
}
