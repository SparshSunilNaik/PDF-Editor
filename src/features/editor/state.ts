import { createStore } from '../../lib/store';
import type { El, FontId, TextEl } from '../../lib/elements';
import { clamp, clampToPage, visualSize, type Point } from '../../lib/geometry';
import { uid } from '../../lib/files';
import type { SavedAsset } from '../../lib/db';
import type { OpenPdf } from '../../lib/pdfjs';
import { reflow } from './text';

export type ToolId = 'select' | 'text' | 'rect' | 'ellipse' | 'line' | 'arrow' | 'pen' | 'highlight' | 'check' | 'cross' | 'dot' | 'note' | 'cover';
export type Zoom = { mode: 'width' | 'page' | 'free'; value: number };
export type State = {
  elements: El[]; selected: string | null; editing: string | null; tool: ToolId; page: number; zoom: Zoom;
  past: El[][]; future: El[][]; saved: El[]; guides: { x?: number; y?: number; page: number } | null;
};
export type Style = { ink: string; stroke: string; strokeWidth: number; fill: string | null; highlight: string; font: FontId; size: number };
export type PageInfo = { w: number; h: number };
export type Asset = SavedAsset & { url: string };
/** A place on the page that looks like it wants a signature. */
export type Spot = { page: number; x: number; y: number; label: string };

export type Editor = ReturnType<typeof createEditor>;
export function createEditor(pdf: OpenPdf, pages: PageInfo[], initial: El[] = []) {
  const store = createStore<State>({ elements: initial, selected: null, editing: null, tool: 'select', page: 0, zoom: { mode: 'width', value: 1 }, past: [], future: [], saved: initial, guides: null });
  const assets = new Map<string, Asset>();
  const style: Style = { ink: '#2b2320', stroke: '#a3282e', strokeWidth: 2, fill: null, highlight: '#ffdf6b', font: 'sans', size: 14 };
  let lastKey = '', lastAt = 0;

  const get = store.get;
  const byId = (id: string | null) => get().elements.find((e) => e.id === id);
  /** Record one undo step. Repeated changes with the same key (a slider, held arrow keys) become a single step. */
  function change(fn: (els: El[]) => El[], key = '') {
    const now = performance.now(), merge = key !== '' && key === lastKey && now - lastAt < 900;
    lastKey = key; lastAt = now;
    store.set((s) => { const elements = fn(s.elements); return elements === s.elements ? s : { ...s, elements, past: merge ? s.past : [...s.past.slice(-99), s.elements], future: [] }; });
  }
  /** Live updates during a drag; `settle` then records the whole gesture as one step. */
  const live = (fn: (els: El[]) => El[]) => store.set((s) => ({ ...s, elements: fn(s.elements) }));
  const settle = (before: El[]) => { lastKey = ''; store.set((s) => (s.elements === before ? s : { ...s, past: [...s.past.slice(-99), before], future: [], guides: null })); };
  const patchEl = (id: string, p: Partial<El>) => (els: El[]) => els.map((e) => {
    if (e.id !== id) return e;
    const n = { ...e, ...p } as El;
    return n.type === 'text' && ['text', 'font', 'size', 'bold', 'italic', 'w', 'autoWidth'].some((k) => k in p) ? reflow(n) : n;
  });
  const update = (id: string, p: Partial<El>, key?: string) => change(patchEl(id, p), key && `${id}:${key}`);
  const select = (id: string | null) => store.set((s) => (s.selected === id && s.editing === null ? s : { ...s, selected: id, editing: null }));
  const setTool = (tool: ToolId) => store.set((s) => ({ ...s, tool, selected: tool === 'select' ? s.selected : null, editing: null }));

  function add(el: El, o: { edit?: boolean; keepTool?: boolean } = {}) {
    change((els) => [...els, el]);
    store.set((s) => ({ ...s, selected: o.keepTool ? null : el.id, editing: o.edit ? el.id : null, tool: o.keepTool ? s.tool : 'select' }));
  }
  function remove(id: string) { change((els) => els.filter((e) => e.id !== id)); store.set((s) => ({ ...s, selected: null, editing: null })); }
  function undo() { lastKey = ''; store.set((s) => { const p = s.past.at(-1); return p ? { ...s, elements: p, past: s.past.slice(0, -1), future: [s.elements, ...s.future], editing: null, selected: p.some((e) => e.id === s.selected) ? s.selected : null } : s; }); }
  function redo() { lastKey = ''; store.set((s) => { const [n, ...rest] = s.future; return n ? { ...s, elements: n, future: rest, past: [...s.past, s.elements], editing: null, selected: n.some((e) => e.id === s.selected) ? s.selected : null } : s; }); }

  const base = (page: number, x: number, y: number, w: number, h: number) => ({ id: uid(), page, x, y, w, h, rot: 0, opacity: 1 });
  /** Make the element for a tool, with its default size, centred on a point. */
  function make(tool: ToolId, page: number, p: Point): El | null {
    const c = (w: number, h: number) => clampToPage(base(page, p.x - w / 2, p.y - h / 2, w, h), pages[page]!);
    switch (tool) {
      case 'text': return reflow({ ...base(page, p.x, p.y - style.size * 0.62, 10, style.size), type: 'text', text: '', lines: [''], font: style.font, size: style.size, bold: false, italic: false, color: style.ink, align: 'left', autoWidth: true });
      case 'rect': case 'ellipse': return { ...c(120, 70), type: tool, stroke: style.stroke, strokeWidth: style.strokeWidth, fill: style.fill };
      case 'cover': return { ...c(140, 22), type: 'rect', stroke: '#ffffff', strokeWidth: 0, fill: '#ffffff' };
      case 'line': case 'arrow': return { ...c(140, 14), type: tool, stroke: style.stroke, strokeWidth: style.strokeWidth };
      case 'highlight': return { ...c(160, 18), type: 'highlight', fill: style.highlight };
      case 'check': case 'cross': case 'dot': return { ...c(16, 16), type: 'mark', mark: tool, stroke: style.ink };
      case 'note': return { ...c(22, 22), type: 'note', text: '', fill: style.highlight };
      default: return null;
    }
  }
  const addAsset = (a: SavedAsset, id: string = uid()) => { assets.set(id, { ...a, url: URL.createObjectURL(new Blob([a.bytes as BlobPart], { type: a.type === 'png' ? 'image/png' : 'image/jpeg' })) }); return id; };
  function placeImage(a: SavedAsset, role: 'signature' | 'image', page: number, at: Point) {
    const pg = pages[page]!, max = role === 'signature' ? Math.min(170, pg.w * 0.35) : pg.w * 0.5, k = Math.min(max / a.w, (role === 'signature' ? 80 : pg.h * 0.5) / a.h, role === 'image' ? 0.75 : Infinity);
    const w = a.w * k, h = a.h * k;
    add({ ...clampToPage(base(page, at.x - w / 2, at.y - h / 2, w, h), pg), type: 'image', role, asset: addAsset(a) });
  }
  function duplicate(id: string) { const e = byId(id); if (e) add({ ...clampToPage({ ...e, x: e.x + 12, y: e.y + 12 }, pages[e.page]!), id: uid() }); }
  function onEveryPage(id: string) {
    const e = byId(id); if (!e) return 0;
    const from = pages[e.page]!;
    // Keep the same distance from the nearest edges, so it lands well on pages of other sizes.
    const copies = pages.flatMap((p, page): El[] => {
      if (page === e.page) return [];
      const x = e.x + e.w / 2 > from.w / 2 ? p.w - (from.w - e.x) : e.x, y = e.y + e.h / 2 > from.h / 2 ? p.h - (from.h - e.y) : e.y;
      return [{ ...clampToPage({ ...e, x, y }, p), id: uid(), page }];
    });
    change((els) => [...els, ...copies]);
    return copies.length;
  }
  function order(id: string, to: 'front' | 'back') { change((els) => { const e = els.find((x) => x.id === id)!, rest = els.filter((x) => x.id !== id); return to === 'front' ? [...rest, e] : [e, ...rest]; }); }
  function nudge(dx: number, dy: number) { const e = byId(get().selected); if (e) { const n = clampToPage({ ...e, x: e.x + dx, y: e.y + dy }, pages[e.page]!); update(e.id, { x: n.x, y: n.y }, 'nudge'); } }
  /** Leaving an empty text box discards it and its undo step, so nobody exports invisible elements. */
  function finishEditing() {
    const id = get().editing, e = byId(id) as TextEl | undefined;
    if (!id) return;
    store.set((s) => ({ ...s, editing: null }));
    if (e && !e.text.trim()) store.set((s) => ({ ...s, selected: null, elements: s.elements.filter((x) => x.id !== id), past: s.past.at(-1)?.some((x) => x.id === id) === false ? s.past.slice(0, -1) : s.past }));
  }
  const setZoom = (value: number) => store.set((s) => ({ ...s, zoom: { mode: 'free', value: clamp(value, 0.2, 5) } }));
  const dirty = () => get().elements !== get().saved;
  const markSaved = () => store.set((s) => ({ ...s, saved: s.elements }));
  const dispose = () => { assets.forEach((a) => URL.revokeObjectURL(a.url)); pdf.close(); };
  return { store, pdf, pages, assets, style, byId, change, live, settle, update, patchEl, select, setTool, add, remove, undo, redo, make, addAsset, placeImage, duplicate, onEveryPage, order, nudge, finishEditing, setZoom, dirty, markSaved, dispose, spots: [] as Spot[] };
}

export async function readPages(pdf: OpenPdf): Promise<PageInfo[]> {
  const out: PageInfo[] = [];
  for (let i = 1; i <= pdf.count; i++) { const p = await pdf.doc.getPage(i); out.push(visualSize(p.view as [number, number, number, number], p.rotate, p.userUnit)); }
  return out;
}
