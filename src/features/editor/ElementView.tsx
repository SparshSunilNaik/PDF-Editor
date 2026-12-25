import { memo } from 'react';
import { arrowHead, BASELINE, describe, LINE_HEIGHT, lineY, markSegments, penSegments, toPathData, type El } from '../../lib/elements';
import { family } from './text';
import type { Editor } from './state';

/** Draws one element with the same numbers that engine/ops/stamp.ts writes into the PDF. */
export function Shape({ el, assetUrl, hideText }: { el: El; assetUrl?: string; hideText?: boolean }) {
  switch (el.type) {
    case 'image': return <image href={assetUrl} width={el.w} height={el.h} preserveAspectRatio="none" />;
    case 'text': return hideText ? null : (
      <g fill={el.color} fontFamily={family(el.font)} fontSize={el.size} fontWeight={el.bold ? 700 : 400} fontStyle={el.italic ? 'italic' : 'normal'} textAnchor={el.align === 'left' ? 'start' : el.align === 'right' ? 'end' : 'middle'} className="pdf-text">
        {el.lines.map((l, i) => <text key={i} x={el.align === 'left' ? 0 : el.align === 'right' ? el.w : el.w / 2} y={(i * LINE_HEIGHT + BASELINE) * el.size}>{l}</text>)}
      </g>);
    case 'rect': { const i = el.strokeWidth / 2; return <rect x={i} y={i} width={Math.max(0, el.w - el.strokeWidth)} height={Math.max(0, el.h - el.strokeWidth)} fill={el.fill ?? 'none'} stroke={el.strokeWidth ? el.stroke : 'none'} strokeWidth={el.strokeWidth} strokeLinejoin="round" />; }
    case 'ellipse': return <ellipse cx={el.w / 2} cy={el.h / 2} rx={Math.max(0, (el.w - el.strokeWidth) / 2)} ry={Math.max(0, (el.h - el.strokeWidth) / 2)} fill={el.fill ?? 'none'} stroke={el.strokeWidth ? el.stroke : 'none'} strokeWidth={el.strokeWidth} />;
    case 'line': case 'arrow': return (
      <g fill="none" stroke={el.stroke} strokeWidth={el.strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M0 ${lineY(el)}L${el.w - (el.type === 'arrow' ? el.strokeWidth / 2 : 0)} ${lineY(el)}`} />{el.type === 'arrow' ? <path d={toPathData(arrowHead(el))} /> : null}
      </g>);
    case 'pen': return <path d={toPathData(penSegments(el.points, el.w, el.h))} fill="none" stroke={el.stroke} strokeWidth={el.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />;
    case 'highlight': return <rect width={el.w} height={el.h} fill={el.fill} />;
    case 'mark': return el.mark === 'dot' ? <path d={toPathData(markSegments('dot', el.w, el.h))} fill={el.stroke} />
      : <path d={toPathData(markSegments(el.mark, el.w, el.h))} fill="none" stroke={el.stroke} strokeWidth={Math.max(1.2, Math.min(el.w, el.h) * 0.11)} strokeLinecap="round" strokeLinejoin="round" />;
    case 'note': return <g stroke="#342a25" strokeLinecap="round"><rect x="1" y="1" width={el.w - 2} height={el.h - 2} fill={el.fill} /><path d={`M${el.w * 0.25} ${el.w * 0.35}H${el.w * 0.75}M${el.w * 0.25} ${el.w * 0.52}H${el.w * 0.75}M${el.w * 0.25} ${el.w * 0.69}H${el.w * 0.55}`} /></g>;
  }
}

export const ElementView = memo(function ElementView({ el, ed, selected, editing, active }: { el: El; ed: Editor; selected: boolean; editing: boolean; active: boolean }) {
  const thin = el.type === 'line' || el.type === 'arrow' || el.type === 'pen';
  return (
    <g className="el" data-el={el.id} data-type={el.type} transform={`translate(${el.x} ${el.y}) rotate(${el.rot} ${el.w / 2} ${el.h / 2})`}
      style={{ mixBlendMode: el.type === 'highlight' ? 'multiply' : undefined, pointerEvents: active ? 'auto' : 'none' }}
      role="button" tabIndex={active ? 0 : -1} aria-pressed={selected} aria-label={`${describe(el)}, page ${el.page + 1}`} onFocus={() => { if (!editing) ed.select(el.id); }}>
      {/* An invisible body makes thin and transparent things easy to grab. */}
      <rect x={thin ? -4 : 0} y={thin ? -4 : 0} width={el.w + (thin ? 8 : 0)} height={el.h + (thin ? 8 : 0)} fill="transparent" stroke="none" />
      <g opacity={el.opacity} style={{ pointerEvents: 'none' }}><Shape el={el} assetUrl={el.type === 'image' ? ed.assets.get(el.asset)?.url : undefined} hideText={editing} /></g>
    </g>
  );
});
