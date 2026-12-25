import type { TextBit } from './pdfjs';

export type Line = { x: number; y: number; label: string };
/** Find wording such as “Signature: ____” and say where the bottom left of a signature should go. */
export function signingLines(bits: Pick<TextBit, 'str' | 'x' | 'y' | 'w' | 'h' | 'dy'>[]): Line[] {
  return bits.flatMap((b, n) => {
    if (!/\b(signature|signed(?: by)?|sign here|authori[sz]ed signatory)\b/i.test(b.str) || b.str.length > 70 || b.h < 1 || Math.abs(b.dy ?? 0) > 0.1) return [];
    const label = b.str.replace(/[_\s:.]+$/g, '').trim().slice(0, 32) || 'Signature', own = b.str.search(/_{3,}/);
    if (own >= 0) return [{ x: b.x + (b.w * own) / b.str.length, y: b.y + 3, label }];
    // The rule may be a separate piece of text, but only if nothing else is written before it: a rule after “Date:” is not ours.
    const next = bits.slice(n + 1, n + 4).find((x) => x.str.trim());
    if (next && Math.abs(next.y - b.y) < 3 && /^\s*_{3,}/.test(next.str)) return [{ x: next.x, y: b.y + 3, label }];
    if (/:\s*$/.test(b.str)) return [{ x: b.x + b.w + 6, y: b.y + 3, label }];
    return [{ x: b.x, y: b.y - b.h * 1.3, label }]; // a caption printed under the line
  });
}
