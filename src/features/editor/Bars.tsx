import { useState } from 'react';
import {
  AlignCenterHorizontal, ArrowUpRight, ArrowsOutCardinal, BoundingBox, Check as CheckIcon, Circle, Copy, CopySimple, Cursor, Dot, HighlighterCircle, ImageSquare, LineSegment, Minus, NotePencil, Palette as PaletteIcon, PencilLine,
  Plus, Rectangle, SealCheck, Signature, StackMinus, StackPlus, Square, TextAlignCenter, TextAlignLeft, TextAlignRight, TextB, TextItalic, TextT, Trash, X, type Icon,
} from '@phosphor-icons/react';
import { useStore } from '../../lib/store';
import type { El, FontId, TextEl } from '../../lib/elements';
import { ColorPicker, INKS, NumberField, Range } from '../../ui/controls';
import { Popover } from '../../ui/Popover';
import { FileButton } from '../../ui/Dropzone';
import { RASTER } from '../../lib/files';
import { toast } from '../../ui/overlays';
import { ensureFace, FONT_NAME, resizeFromTopLeft } from './text';
import type { Editor, ToolId } from './state';

const HILITES = [['Yellow', '#ffdf6b'], ['Peach', '#ffc3a0'], ['Green', '#c5dfa8'], ['Sky', '#b7d9ea']] as const;
const TOOLS: { id: ToolId; name: string; icon: Icon; key: string }[] = [
  { id: 'select', name: 'Select', icon: Cursor, key: 'V' }, { id: 'text', name: 'Text', icon: TextT, key: 'T' }, { id: 'highlight', name: 'Highlight', icon: HighlighterCircle, key: 'H' }, { id: 'pen', name: 'Draw', icon: PencilLine, key: 'P' },
];
const SHAPES: typeof TOOLS = [
  { id: 'rect', name: 'Rectangle', icon: Rectangle, key: 'R' }, { id: 'ellipse', name: 'Ellipse', icon: Circle, key: 'O' }, { id: 'line', name: 'Line', icon: LineSegment, key: 'L' }, { id: 'arrow', name: 'Arrow', icon: ArrowUpRight, key: 'A' }, { id: 'cover', name: 'White cover', icon: Square, key: 'W' },
];
const MARKS: typeof TOOLS = [{ id: 'check', name: 'Check mark', icon: CheckIcon, key: 'K' }, { id: 'cross', name: 'Cross', icon: X, key: 'X' }, { id: 'dot', name: 'Dot', icon: Dot, key: '.' }, { id: 'note', name: 'Comment', icon: NotePencil, key: 'N' }];
export const SHORTCUTS = new Map([...TOOLS, ...SHAPES, ...MARKS].map((t) => [t.key.toLowerCase(), t.id]));

export function ToolStrip({ ed, onSign, onImage }: { ed: Editor; onSign: () => void; onImage: (f: File[]) => void }) {
  const tool = useStore(ed.store, (s) => s.tool);
  const btn = (t: (typeof TOOLS)[number]) => <button key={t.id} type="button" className="tool" aria-pressed={tool === t.id} title={`${t.name} (${t.key})`} onClick={() => ed.setTool(t.id)}><t.icon size={21} weight={tool === t.id ? 'fill' : 'regular'} aria-hidden /><span>{t.name}</span></button>;
  const more = (list: typeof TOOLS, name: string, I: Icon) => { const on = list.find((t) => t.id === tool), S = on?.icon ?? I; return (
    <Popover label={on ? `${name}: ${on.name}` : name} className={`tool${on ? ' on' : ''}`} button={<><S size={21} weight={on ? 'fill' : 'regular'} aria-hidden /><span>{on?.name ?? name}</span></>}>
      <div className="menu">{list.map((t) => <button key={t.id} type="button" className="btn" aria-pressed={tool === t.id} onClick={(e) => { ed.setTool(t.id); (e.currentTarget.closest('[popover]') as HTMLElement).hidePopover(); }}><t.icon size={20} aria-hidden /><span>{t.name}</span><kbd aria-hidden>{t.key}</kbd></button>)}</div>
    </Popover>); };
  return (
    <div className="tools" role="toolbar" aria-label="Tools">
      {btn(TOOLS[0]!)}
      <button type="button" className="tool sign" title="Add signature (S)" onClick={onSign}><Signature size={21} aria-hidden /><span>Sign</span></button>
      {TOOLS.slice(1).map(btn)}
      <FileButton accept={[...RASTER, 'svg']} multiple={false} onFiles={onImage} className="tool"><ImageSquare size={21} aria-hidden /><span>Image</span></FileButton>
      {more(SHAPES, 'Shapes', Rectangle)}{more(MARKS, 'Marks', SealCheck)}
    </div>
  );
}

const HINT: Partial<Record<ToolId, string>> = {
  text: 'Click where the text should start.', highlight: 'Drag across the words to highlight.', pen: 'Draw on the page. Press V when you are done.', cover: 'Drag over the area. This only hides it: the words underneath can still be found. To remove them, use Redact.',
  note: 'Click where the comment belongs.', check: 'Click to place check marks.', cross: 'Click to place crosses.', dot: 'Click to place dots.',
};

export function PropertyBar({ ed, centre, goTo }: { ed: Editor; centre: () => { page: number; x: number; y: number }; goTo: (page: number, y: number) => void }) {
  const el = useStore(ed.store, (s) => s.elements.find((e) => e.id === s.selected)), tool = useStore(ed.store, (s) => s.tool), [, redraw] = useState(0);
  if (!el && tool === 'select') return <div className="props idle"><p>Select something to change it, or pick a tool. Double-click text to edit it.</p></div>;
  if (!el) {
    const st = ed.style, set = (p: Partial<typeof st>) => { Object.assign(st, p); redraw((n) => n + 1); };
    return (
      <div className="props" role="group" aria-label="Tool settings">
        <p>{HINT[tool] ?? 'Drag on the page to draw. Hold Shift for even sides.'}</p>
        {tool === 'pen' ? null : <button type="button" className="btn line" onClick={() => { const c = centre(), e = ed.make(tool, c.page, c); if (e) ed.add(e, { edit: e.type === 'text' }); }}>Place it for me</button>}
        {tool === 'highlight' || tool === 'note' ? <ColorPop label="Colour" value={st.highlight} colors={HILITES} onChange={(c) => set({ highlight: c! })} />
          : tool === 'text' || ['check', 'cross', 'dot'].includes(tool) ? <ColorPop label="Colour" value={st.ink} onChange={(c) => set({ ink: c! })} />
          : tool === 'cover' ? null : <><ColorPop label="Line colour" value={st.stroke} onChange={(c) => set({ stroke: c! })} /><WidthPop value={st.strokeWidth} onChange={(strokeWidth) => set({ strokeWidth })} min={0.5} /></>}
      </div>
    );
  }
  const up = (p: Partial<El>, key?: string) => ed.update(el.id, p, key), pg = ed.pages[el.page]!;
  return (
    <div className="props" role="group" aria-label="Selected item">
      {el.type === 'text' ? <TextProps el={el} ed={ed} /> : null}
      {el.type === 'rect' || el.type === 'ellipse' ? <><ColorPop label="Line colour" value={el.strokeWidth ? el.stroke : null} none="No line" onChange={(c) => up(c ? { stroke: c, strokeWidth: el.strokeWidth || 2 } : { strokeWidth: 0 }, 'stroke')} /><ColorPop label="Fill colour" value={el.fill} none="No fill" filled onChange={(fill) => up({ fill }, 'fill')} /><WidthPop value={el.strokeWidth} min={0} onChange={(strokeWidth) => up({ strokeWidth }, 'sw')} /></> : null}
      {el.type === 'line' || el.type === 'arrow' || el.type === 'pen' ? <><ColorPop label="Line colour" value={el.stroke} onChange={(c) => up({ stroke: c! }, 'stroke')} /><WidthPop value={el.strokeWidth} min={0.5} onChange={(strokeWidth) => up({ strokeWidth }, 'sw')} /></> : null}
      {el.type === 'mark' ? <ColorPop label="Colour" value={el.stroke} onChange={(c) => up({ stroke: c! }, 'stroke')} /> : null}
      {el.type === 'highlight' || el.type === 'note' ? <ColorPop label="Colour" value={el.fill} colors={HILITES} onChange={(c) => up({ fill: c! }, 'fill')} /> : null}
      {el.type === 'note' ? <input className="input note-input" aria-label="Comment text" placeholder="Write your comment…" autoFocus value={el.text} onChange={(e) => up({ text: e.target.value }, 'note')} /> : null}
      {el.type === 'image' && el.role === 'signature' && ed.spots.length ? (
        <Popover label="Signing lines" button={<><AlignCenterHorizontal size={19} aria-hidden /><span>Signing lines</span></>}>
          <div className="menu"><p className="hint">Places that mention a signature</p>{ed.spots.map((s, i) => <button key={i} type="button" className="btn" onClick={(e) => { const p = ed.pages[s.page]!; ed.update(el.id, { page: s.page, x: Math.min(p.w - el.w - 4, Math.max(4, s.x)), y: Math.max(4, s.y - el.h) }); goTo(s.page, s.y); (e.currentTarget.closest('[popover]') as HTMLElement).hidePopover(); }}><span>Page {s.page + 1}: {s.label}</span></button>)}</div>
        </Popover>) : null}
      <Popover label="Position and size" button={<><ArrowsOutCardinal size={19} aria-hidden /><span>Position</span></>}>
        <div className="pos">
          <NumberField compact label="Left" value={el.x} suffix="pt" onChange={(x) => up({ x })} /><NumberField compact label="Top" value={el.y} suffix="pt" onChange={(y) => up({ y })} />
          {el.type === 'note' ? null : <>
            <NumberField compact label="Width" value={el.w} min={4} max={pg.w * 2} suffix="pt" onChange={(w) => up(el.type === 'text' ? { w, autoWidth: false } : resizeFromTopLeft(el, el.rot, w, el.type === 'image' ? (el.h * w) / el.w : el.h))} />
            {el.type === 'text' ? null : <NumberField compact label="Height" value={el.h} min={4} max={pg.h * 2} suffix="pt" onChange={(h) => up(resizeFromTopLeft(el, el.rot, el.type === 'image' ? (el.w * h) / el.h : el.w, h))} />}
            <NumberField compact label="Angle" value={el.rot} min={-180} max={180} suffix="°" onChange={(rot) => up({ rot })} /></>}
          <p className="hint">Arrow keys move by 1 pt, with Shift by 10. The page is {Math.round(pg.w)} × {Math.round(pg.h)} pt.</p>
          <div className="pos-row"><button type="button" className="btn line" onClick={() => up({ x: (pg.w - el.w) / 2 })}>Centre across</button><button type="button" className="btn line" onClick={() => up({ y: (pg.h - el.h) / 2 })}>Centre down</button></div>
        </div>
      </Popover>
      {el.type === 'note' ? null : <Popover label={`Opacity, ${Math.round(el.opacity * 100)}%`} button={<span className="num">{Math.round(el.opacity * 100)}%</span>}><div style={{ width: 220 }}><Range label="Opacity" min={0.05} max={1} step={0.05} value={el.opacity} onChange={(opacity) => up({ opacity }, 'opacity')} format={(v) => `${Math.round(v * 100)}%`} /></div></Popover>}
      <span className="rule" aria-hidden />
      <IconBtn icon={CopySimple} label="Duplicate" onClick={() => ed.duplicate(el.id)} />
      {ed.pages.length > 1 ? <IconBtn icon={Copy} label="Repeat on every page" onClick={() => { const n = ed.onEveryPage(el.id); toast(`Added to ${n} more ${n === 1 ? 'page' : 'pages'}`, { label: 'Undo', run: ed.undo }); }} /> : null}
      <IconBtn icon={StackPlus} label="Bring to front" onClick={() => ed.order(el.id, 'front')} /><IconBtn icon={StackMinus} label="Send to back" onClick={() => ed.order(el.id, 'back')} />
      <IconBtn icon={Trash} label="Delete" danger onClick={() => ed.remove(el.id)} />
    </div>
  );
}
const IconBtn = ({ icon: I, label, onClick, danger, pressed }: { icon: Icon; label: string; onClick: () => void; danger?: boolean; pressed?: boolean }) => <button type="button" className={`btn icon${danger ? ' danger' : ''}`} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><I size={19} aria-hidden /></button>;
const ColorPop = ({ label, value, onChange, none, colors = INKS, filled }: { label: string; value: string | null; onChange: (c: string | null) => void; none?: string; colors?: readonly (readonly [string, string])[]; filled?: boolean }) => (
  <Popover label={label} button={<><span className={`dab${value ? '' : ' empty'}${filled ? '' : ' ring'}`} style={{ '--c': value ?? 'transparent' } as never} aria-hidden /><PaletteIcon size={0} aria-hidden /></>}><ColorPicker label={label} value={value} none={none} colors={colors} onChange={onChange} /></Popover>
);
const WidthPop = ({ value, onChange, min }: { value: number; onChange: (v: number) => void; min: number }) => <Popover label={`Line thickness, ${value} pt`} button={<><BoundingBox size={19} aria-hidden /><span className="num">{value} pt</span></>}><div style={{ width: 220 }}><Range label="Line thickness" min={min} max={16} step={0.5} value={value} onChange={onChange} format={(v) => `${v} pt`} /></div></Popover>;

function TextProps({ el, ed }: { el: TextEl; ed: Editor }) {
  const face = async (p: Partial<TextEl>) => { await ensureFace({ ...el, ...p }); ed.update(el.id, p); if (p.font) ed.style.font = p.font; };
  const size = (v: number) => { ed.style.size = v; ed.update(el.id, { size: Math.min(200, Math.max(4, v)) }, 'size'); }, keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <>
      <select className="input font-select" aria-label="Typeface" value={el.font} onChange={(e) => face({ font: e.target.value as FontId })}>{(Object.keys(FONT_NAME) as FontId[]).map((f) => <option key={f} value={f}>{FONT_NAME[f]}</option>)}</select>
      <div className="stepper"><button type="button" className="btn icon" aria-label="Smaller text" onMouseDown={keep} onClick={() => size(Math.ceil(el.size) - 1)}><Minus size={16} aria-hidden /></button><NumberField compact label="Text size" value={el.size} min={4} max={200} onChange={size} /><button type="button" className="btn icon" aria-label="Larger text" onMouseDown={keep} onClick={() => size(Math.floor(el.size) + 1)}><Plus size={16} aria-hidden /></button></div>
      {el.font === 'hand' ? null : <><IconBtn icon={TextB} label="Bold" pressed={el.bold} onClick={() => face({ bold: !el.bold })} /><IconBtn icon={TextItalic} label="Italic" pressed={el.italic} onClick={() => face({ italic: !el.italic })} /></>}
      <IconBtn icon={el.align === 'left' ? TextAlignLeft : el.align === 'center' ? TextAlignCenter : TextAlignRight} label={`Alignment: ${el.align}`} onClick={() => ed.update(el.id, { align: el.align === 'left' ? 'center' : el.align === 'center' ? 'right' : 'left' })} />
      <ColorPop label="Text colour" value={el.color} onChange={(c) => { ed.style.ink = c!; ed.update(el.id, { color: c! }, 'color'); }} />
    </>
  );
}
