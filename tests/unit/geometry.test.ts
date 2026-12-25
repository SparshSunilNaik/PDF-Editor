import { describe, expect, it } from 'vitest';
import { apply, corners, elementMatrix, mul, resizeBox, visualSize, visualToPdf, type Handle, type Matrix } from '../../src/lib/geometry';
import { makePdf, openPdfjs } from '../helpers';

describe('page coordinates', () => {
  const cases = [0, 90, 180, 270].flatMap((rotate) => [
    { rotate }, { rotate, w: 842, h: 595 }, { rotate, crop: [40, 25, 400, 500] as [number, number, number, number] }, { rotate, userUnit: 2 },
  ]);
  it.each(cases)('inverts the PDF.js viewport for %o', async (spec) => {
    const pg = await (await openPdfjs(await makePdf([spec]))).getPage(1), vp = pg.getViewport({ scale: 1 });
    const m = visualToPdf(pg.view as never, pg.rotate, pg.userUnit);
    const id = mul(vp.transform as unknown as Matrix, m);
    [1, 0, 0, 1, 0, 0].forEach((v, i) => expect(id[i]).toBeCloseTo(v, 6));
    const s = visualSize(pg.view as never, pg.rotate, pg.userUnit);
    expect([s.w, s.h]).toEqual([vp.width, vp.height]);
  });
});

describe('resizing', () => {
  const opposite: Record<Handle, [number, number]> = { nw: [1, 1], n: [0.5, 1], ne: [0, 1], e: [0, 0.5], se: [0, 0], s: [0.5, 0], sw: [1, 0], w: [1, 0.5] };
  const at = (b: { x: number; y: number; w: number; h: number }, r: number, [u, v]: [number, number]) => apply(elementMatrix(b, r), { x: u * b.w, y: v * b.h });
  for (const rot of [0, 37, 90, 200]) for (const h of Object.keys(opposite) as Handle[]) for (const keep of [false, true])
    it(`keeps the opposite side still: ${h}, ${rot}°, ratio ${keep}`, () => {
      const b = { x: 100, y: 80, w: 120, h: 50 }, r = resizeBox(b, rot, h, 23, -17, keep);
      const p = at(b, rot, opposite[h]), q = at(r, rot, opposite[h]);
      expect(q.x).toBeCloseTo(p.x, 6); expect(q.y).toBeCloseTo(p.y, 6);
      if (keep) expect(r.w / r.h).toBeCloseTo(b.w / b.h, 6);
    });
  it('never collapses', () => { const r = resizeBox({ x: 0, y: 0, w: 50, h: 50 }, 0, 'se', -500, -500, false); expect(r.w).toBe(6); expect(r.h).toBe(6); });
  it('rotates clockwise on screen', () => { const [tl] = corners({ x: 0, y: 0, w: 10, h: 10 }, 90); expect(tl!.x).toBeCloseTo(10); expect(tl!.y).toBeCloseTo(0); });
});
