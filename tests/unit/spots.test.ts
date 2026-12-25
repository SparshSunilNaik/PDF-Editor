import { describe, expect, it } from 'vitest';
import { signingLines } from '../../src/lib/spots';
const bit = (str: string, x: number, w: number, y = 400) => ({ str, x, y, w, h: 12, dy: 0 });
describe('signing lines', () => {
  it('uses its own line, never the date beside it', () => { const [s] = signingLines([bit('Signature: ____________', 60, 230), bit('Date: ____________', 360, 150)]); expect(s!.x).toBeGreaterThan(100); expect(s!.x).toBeLessThan(290); });
  it('does not borrow the rule that belongs to a date', () => { const [s] = signingLines([bit('Signature:', 60, 50), bit('Date:', 360, 30), bit('________', 395, 80)]); expect(s!.x).toBe(116); });
  it('finds a rule printed as separate text', () => expect(signingLines([bit('Signature', 60, 50), bit(' ', 110, 3), bit('_________', 120, 90)])[0]!.x).toBe(120));
  it('sits above a caption', () => expect(signingLines([bit('Authorised signatory', 60, 100)])[0]!.y).toBeLessThan(390));
  it('ignores prose and sideways text', () => expect(signingLines([bit('x'.repeat(60) + ' signature of the party', 60, 400), { ...bit('Signature', 1, 1), dy: 1 }])).toEqual([]));
});
