import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { useStore } from '../../lib/store';
import { LINE_HEIGHT, type El, type TextEl } from '../../lib/elements';
import { clampToPage, HANDLE_DIR, resizeBox, type Handle, type Point } from '../../lib/geometry';
import { uid } from '../../lib/files';
import { ElementView, Shape } from './ElementView';
import { family, reflow } from './text';
import type { Editor, State } from './state';

/** Only the page that owns a changed element should render again. */
function usePageElements(ed: Editor, page: number) {
  const last = useRef<El[]>([]);
  return useStore(ed.store, (s: State) => { const n = s.elements.filter((e) => e.page === page), p = last.current; if (n.length === p.length && n.every((e, i) => e === p[i])) return p; return (last.current = n); });
}
const SNAP = 5;

export function Overlay({ ed, page, zoom }: { ed: Editor; page: number; zoom: number }) {
  const size = ed.pages[page]!, svg = useRef<SVGSVGElement>(null), els = usePageElements(ed, page);
  const selectedId = useStore(ed.store, (s) => s.selected), editing = useStore(ed.store, (s) => s.editing), tool = useStore(ed.store, (s) => s.tool), guides = useStore(ed.store, (s) => (s.guides?.page === page ? s.guides : null));
  const [draft, setDraft] = useState<El | null>(null), stop = useRef<(() => void) | null>(null);
  const sel = els.find((e) => e.id === selectedId);
  useEffect(() => () => stop.current?.(), []);

  const at = (e: { clientX: number; clientY: number }): Point => { const r = svg.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h }; };
  /** Follow one pointer until it lifts. Escape or a system cancel puts everything back. */
  const track = (e: RPE, move: (e: PointerEvent) => void, end: (e: PointerEvent, cancelled: boolean) => void) => {
    e.preventDefault();
    const id = e.pointerId;
    const onMove = (m: PointerEvent) => { if (m.pointerId === id) move(m); };
    const finish = (u: PointerEvent, cancelled: boolean) => { clean(); end(u, cancelled); };
    const onUp = (u: PointerEvent) => { if (u.pointerId === id) finish(u, false); }, onCancel = (u: PointerEvent) => { if (u.pointerId === id) finish(u, true); };
    const onKey = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.stopPropagation(); finish(e.nativeEvent, true); } };
    const clean = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onCancel); removeEventListener('keydown', onKey, true); document.documentElement.classList.remove('dragging'); stop.current = null; };
    addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onCancel); addEventListener('keydown', onKey, true);
    document.documentElement.classList.add('dragging'); stop.current = clean;
  };

  const snap = (n: El, free: boolean): El => {
    if (free || n.rot % 90) { ed.store.set((s) => (s.guides ? { ...s, guides: null } : s)); return n; }
    const t = SNAP / zoom, xs = [size.w / 2], ys = [size.h / 2];
    for (const o of els) if (o.id !== n.id && !(o.rot % 90)) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
    const best = (own: number[], lines: number[]) => { let d = t, g: number | undefined; for (const l of lines) for (const v of own) if (Math.abs(l - v) < Math.abs(d)) { d = l - v; g = l; } return { d: g === undefined ? 0 : d, g }; };
    const x = best([n.x, n.x + n.w / 2, n.x + n.w], xs), y = best([n.y, n.y + n.h / 2, n.y + n.h], ys);
    ed.store.set((s) => ({ ...s, guides: x.g === undefined && y.g === undefined ? null : { page, x: x.g, y: y.g } }));
    return { ...n, x: n.x + x.d, y: n.y + y.d };
  };

  const startMove = (e: RPE, el: El) => {
    const before = ed.store.get().elements, p0 = at(e); let moved = false;
    ed.select(el.id);
    track(e, (m) => {
      const p = at(m), dx = p.x - p0.x, dy = p.y - p0.y;
      if (!moved && Math.hypot(dx, dy) * zoom < 3) return;
      moved = true;
      const lock = m.shiftKey ? (Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy }) : { x: dx, y: dy };
      const n = snap({ ...el, x: el.x + lock.x, y: el.y + lock.y }, m.altKey);
      ed.live((l) => l.map((x) => (x.id === el.id ? n : x)));
    }, (u, cancelled) => {
      if (cancelled) { ed.live(() => before); ed.store.set((s) => ({ ...s, guides: null })); return; }
      if (!moved) return;
      const cur = ed.byId(el.id)!;
      // Dropped on another page? Then it belongs to that page.
      const other = document.elementsFromPoint(u.clientX, u.clientY).find((n) => n instanceof SVGSVGElement && n.dataset.page) as SVGSVGElement | undefined;
      const to = other ? +other.dataset.page! : page;
      if (other && to !== page) {
        const r = other.getBoundingClientRect(), s2 = ed.pages[to]!, px = ((u.clientX - r.left) / r.width) * s2.w, py = ((u.clientY - r.top) / r.height) * s2.h;
        ed.live((l) => l.map((x) => (x.id === el.id ? clampToPage({ ...cur, page: to, x: px - (p0.x - el.x), y: py - (p0.y - el.y) }, s2) : x)));
      } else ed.live((l) => l.map((x) => (x.id === el.id ? clampToPage(cur, size) : x)));
      ed.settle(before); ed.store.set((s) => ({ ...s, guides: null }));
    });
  };
  const startResize = (e: RPE, el: El, h: Handle) => {
    e.stopPropagation();
    const before = ed.store.get().elements, p0 = at(e), corner = HANDLE_DIR[h][0] !== 0 && HANDLE_DIR[h][1] !== 0;
    track(e, (m) => {
      const p = at(m), ratio = el.type === 'image' || el.type === 'mark' ? !m.shiftKey : el.type === 'text' ? corner : m.shiftKey;
      const b = resizeBox(el, el.rot, h, p.x - p0.x, p.y - p0.y, ratio && (corner || el.type === 'text'));
      let n = { ...el, ...b } as El;
      if (el.type === 'text') {
        const t = el as TextEl;
        // Corners scale the type; the sides set the column width.
        n = corner ? reflow({ ...t, ...b, size: Math.max(4, (t.size * b.w) / t.w), w: b.w }) : reflow({ ...t, ...b, autoWidth: false, w: Math.max(t.size, b.w) });
        if (corner && t.autoWidth) n = { ...n, x: b.x, y: b.y } as El;
      }
      ed.live((l) => l.map((x) => (x.id === el.id ? n : x)));
    }, (_u, cancelled) => (cancelled ? ed.live(() => before) : ed.settle(before)));
  };
  const startRotate = (e: RPE, el: El) => {
    e.stopPropagation();
    const before = ed.store.get().elements, cx = el.x + el.w / 2, cy = el.y + el.h / 2, ang = (p: Point) => (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI, a0 = ang(at(e));
    track(e, (m) => {
      let r = el.rot + ang(at(m)) - a0;
      if (m.shiftKey) r = Math.round(r / 15) * 15; else { const q = Math.round(r / 90) * 90; if (Math.abs(r - q) < 3) r = q; }
      r = ((((r + 180) % 360) + 360) % 360) - 180;
      ed.live((l) => l.map((x) => (x.id === el.id ? ({ ...x, rot: r } as El) : x)));
    }, (_u, cancelled) => (cancelled ? ed.live(() => before) : ed.settle(before)));
  };

  const startDraw = (e: RPE) => {
    const p0 = at(e);
    if (tool === 'pen') {
      const pts = [p0];
      const build = (): El => {
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(1, Math.max(...xs) - x), h = Math.max(1, Math.max(...ys) - y);
        return { id: uid(), page, x, y, w, h, rot: 0, opacity: 1, type: 'pen', stroke: ed.style.stroke, strokeWidth: ed.style.strokeWidth, points: pts.map((p) => ({ x: (p.x - x) / w, y: (p.y - y) / h })) };
      };
      track(e, (m) => { for (const c of m.getCoalescedEvents?.() ?? [m]) { const p = at(c), l = pts.at(-1)!; if (Math.hypot(p.x - l.x, p.y - l.y) * zoom > 1.5) pts.push(p); } setDraft(build()); }, (_u, cancelled) => { setDraft(null); if (!cancelled) ed.add(build(), { keepTool: true }); });
      return;
    }
    const seed = ed.make(tool, page, p0);
    if (!seed) return;
    if (['text', 'note', 'check', 'cross', 'dot'].includes(tool)) { e.preventDefault(); ed.add(seed, { edit: tool === 'text', keepTool: seed.type === 'mark' }); return; }
    let cur: El | null = null;
    track(e, (m) => {
      const p = at(m); let w = p.x - p0.x, h = p.y - p0.y;
      if (Math.hypot(w, h) * zoom < 4) { cur = null; setDraft(null); return; }
      if (seed.type === 'line' || seed.type === 'arrow') {
        let a = (Math.atan2(h, w) * 180) / Math.PI; if (m.shiftKey) a = Math.round(a / 15) * 15;
        const len = Math.hypot(w, h), r = (a * Math.PI) / 180, cx = p0.x + (Math.cos(r) * len) / 2, cy = p0.y + (Math.sin(r) * len) / 2;
        cur = { ...seed, x: cx - len / 2, y: cy - seed.h / 2, w: len, rot: a };
      } else {
        if (m.shiftKey) { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w) * s; h = Math.sign(h) * s; }
        cur = { ...seed, x: Math.min(p0.x, p0.x + w), y: Math.min(p0.y, p0.y + h), w: Math.max(4, Math.abs(w)), h: Math.max(4, Math.abs(h)) };
      }
      setDraft(cur);
    }, (_u, cancelled) => { setDraft(null); if (!cancelled) ed.add(cur ?? seed); });
  };

  const down = (e: RPE<SVGSVGElement>) => {
    if (e.button !== 0) return;
    if (ed.store.get().editing) { ed.finishEditing(); if (tool === 'select' && !(e.target as Element).closest('.el')) { e.preventDefault(); return; } }
    if (tool !== 'select') { startDraw(e); return; }
    const id = (e.target as Element).closest<SVGGElement>('.el')?.dataset.el, el = id ? ed.byId(id) : undefined;
    if (el) { (e.target as Element).closest<SVGGElement>('.el')!.focus({ preventScroll: true }); startMove(e, el); } else ed.select(null);
  };
  const r = 1 / zoom, coarse = matchMedia('(pointer: coarse)').matches, hit = (coarse ? 22 : 11) * r;
  const handles: Handle[] = !sel ? [] : sel.type === 'line' || sel.type === 'arrow' ? ['w', 'e'] : sel.type === 'note' ? [] : sel.type === 'text' ? ['nw', 'ne', 'se', 'sw', 'e', 'w'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const small = sel ? Math.min(sel.w, sel.h) * zoom < 34 : false;

  return (
    <>
      <svg ref={svg} className="overlay" data-page={page} data-tool={tool} viewBox={`0 0 ${size.w} ${size.h}`} onPointerDown={down}
        onDoubleClick={(e) => { const id = (e.target as Element).closest<SVGGElement>('.el')?.dataset.el, el = id && ed.byId(id); if (el && el.type === 'text') ed.store.set((s) => ({ ...s, selected: el.id, editing: el.id })); }}>
        {els.map((el) => <ElementView key={el.id} el={el} ed={ed} selected={el.id === selectedId} editing={el.id === editing} active={tool === 'select'} />)}
        {draft ? <g transform={`translate(${draft.x} ${draft.y}) rotate(${draft.rot} ${draft.w / 2} ${draft.h / 2})`} style={{ pointerEvents: 'none', mixBlendMode: draft.type === 'highlight' ? 'multiply' : undefined }}><DraftShape el={draft} /></g> : null}
        {guides?.x !== undefined ? <line className="guide" x1={guides.x} x2={guides.x} y1={0} y2={size.h} strokeWidth={r} /> : null}
        {guides?.y !== undefined ? <line className="guide" y1={guides.y} y2={guides.y} x1={0} x2={size.w} strokeWidth={r} /> : null}
        {sel && sel.id !== editing ? (
          <g className="selection" transform={`translate(${sel.x} ${sel.y}) rotate(${sel.rot} ${sel.w / 2} ${sel.h / 2})`} aria-hidden>
            <rect className="frame" width={sel.w} height={sel.h} strokeWidth={1.5 * r} />
            {sel.type === 'note' ? null : <g className="spin" onPointerDown={(e) => startRotate(e, sel)}><line x1={sel.w / 2} x2={sel.w / 2} y1={sel.h} y2={sel.h + 20 * r} strokeWidth={1.5 * r} /><circle className="hit" cx={sel.w / 2} cy={sel.h + 26 * r} r={hit} /><circle cx={sel.w / 2} cy={sel.h + 26 * r} r={6.5 * r} strokeWidth={1.5 * r} /></g>}
            {handles.filter((h) => !small || h.length === 2 || sel.type === 'line' || sel.type === 'arrow' || (sel.type === 'text' && h === 'e')).map((h) => {
              const [hx, hy] = HANDLE_DIR[h], x = ((hx + 1) / 2) * sel.w, y = ((hy + 1) / 2) * sel.h, s = (h.length === 2 ? 5 : 4) * r;
              // On small items the grab areas reach outwards, so the middle stays free for moving.
              const ox = small ? hx * hit * 0.6 : 0, oy = small ? hy * hit * 0.6 : 0;
              return <g key={h} data-handle={h} onPointerDown={(e) => startResize(e, sel, h)} style={{ cursor: cursorFor(h, sel.rot) }}><circle className="hit" cx={x + ox} cy={y + oy} r={hit} /><rect x={x - s} y={y - s} width={s * 2} height={s * 2} rx={1.5 * r} strokeWidth={1.5 * r} /></g>;
            })}
          </g>
        ) : null}
      </svg>
      {sel && sel.type === 'text' && editing === sel.id ? <TextEditor key={sel.id} el={sel} ed={ed} zoom={zoom} /> : null}
    </>
  );
}
const DraftShape = ({ el }: { el: El }) => <Shape el={el} />;

const CURSORS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
const ANGLE: Record<Handle, number> = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 };
const cursorFor = (h: Handle, rot: number) => CURSORS[Math.round((((ANGLE[h] + rot) % 180) + 180) / 45) % 4]!;

/** A textarea laid exactly over the element, in the same font, so typing happens on the page. */
function TextEditor({ el, ed, zoom }: { el: TextEl; ed: Editor; zoom: number }) {
  const ref = useRef<HTMLTextAreaElement>(null), before = useRef({ els: ed.store.get().elements, fresh: !el.text });
  useLayoutEffect(() => {
    const t = ref.current!, b = before.current; t.focus({ preventScroll: true }); t.select();
    // A new text box was already recorded when it was added, so typing into it is part of the same step.
    return () => { if (!b.fresh && ed.store.get().elements !== b.els && ed.byId(el.id)) ed.settle(b.els); };
  }, [ed, el.id]);
  // iOS zooms the whole page when a field is set in less than 16 px, so type large and scale down.
  const k = Math.max(1, 16 / (el.size * zoom)), z = zoom * k;
  return (
    <div className="text-edit" style={{ left: el.x * zoom, top: el.y * zoom, width: el.w * zoom, height: el.h * zoom, rotate: `${el.rot}deg` }}>
      <textarea ref={ref} aria-label="Text on page" value={el.text} spellCheck={false} rows={1} placeholder="Type…"
        style={{ width: Math.max((el.w + (el.autoWidth ? el.size * 0.6 : 0.5)) * z, el.text ? 0 : el.size * 3 * z), height: (el.h + 1) * z, fontSize: el.size * z, lineHeight: LINE_HEIGHT, fontFamily: family(el.font), fontWeight: el.bold ? 700 : 400, fontStyle: el.italic ? 'italic' : 'normal', color: el.color, textAlign: el.align, whiteSpace: el.autoWidth ? 'pre' : 'pre-wrap', scale: String(1 / k) }}
        onChange={(e) => ed.live(ed.patchEl(el.id, { text: e.target.value }))} onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest('.editor-bars, [popover]')) ed.finishEditing(); }}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); ed.finishEditing(); } }} />
    </div>
  );
}
