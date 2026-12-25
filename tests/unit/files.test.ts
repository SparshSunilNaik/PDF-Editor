import { describe, expect, it } from 'vitest';
import { formatPages, parsePages, sniff, uniqueNames } from '../../src/lib/files';
import { solidPng } from '../helpers';
const enc = (s: string) => new TextEncoder().encode(s);

describe('file identification', () => {
  it('trusts bytes over names', () => {
    expect(sniff(enc('%PDF-1.4'), 'photo.png')).toBe('pdf');
    expect(sniff(solidPng(2, 2, [0, 0, 0, 255]), 'x.pdf')).toBe('png');
    expect(sniff(enc('MZ\0\0binary'), 'offer.pdf')).toBe('unknown');
    expect(sniff(enc('<svg xmlns="x"/>'), 'a')).toBe('svg');
    expect(sniff(enc('# Hi'), 'a.md')).toBe('md');
    expect(sniff(enc('PK\u0003\u0004 word/document.xml'), 'a.bin')).toBe('docx');
  });
});
describe('page ranges', () => {
  it('parses and formats', () => {
    expect(parsePages('1-3, 5, 8-', 9)).toEqual([0, 1, 2, 4, 7, 8]);
    expect(parsePages('3-1', 5)).toEqual([2, 1, 0]);
    expect(formatPages([4, 0, 1, 2])).toBe('1-3, 5');
  });
  it.each(['0', '7', 'abc', '2-99', '-'])('rejects %s', (s) => expect(() => parsePages(s, 6)).toThrow());
});
it('keeps ZIP names unique', () => expect(uniqueNames([{ name: 'a.pdf' }, { name: 'A.pdf' }, { name: 'a.pdf' }]).map((f) => f.name)).toEqual(['a.pdf', 'A (2).pdf', 'a (3).pdf']));
