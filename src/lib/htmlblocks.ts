import DOMPurify from 'dompurify';
import type { Block, Run } from './blocks';
import { sniff } from './files';
import { embeddable } from './images';

type Style = Omit<Run, 'text'>;
const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'MAIN', 'HEADER', 'FOOTER', 'ASIDE', 'NAV', 'FIGURE', 'FIGCAPTION', 'UL', 'OL', 'LI', 'TABLE', 'PRE', 'BLOCKQUOTE', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'DL', 'DT', 'DD', 'BODY', 'ADDRESS', 'DETAILS', 'SUMMARY', 'IMG']);

/**
 * Untrusted HTML to blocks. It is sanitised, parsed into an inert document that never touches the page, and read as data.
 * Remote images are skipped: fetching them would tell another server that the file was opened.
 */
export async function htmlToBlocks(html: string): Promise<{ blocks: Block[]; skippedImages: number; title: string }> {
  const title = new DOMParser().parseFromString(html, 'text/html').title;
  const clean = DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea', 'video', 'audio', 'iframe'], ALLOW_DATA_ATTR: false });
  const body = new DOMParser().parseFromString(clean, 'text/html').body;
  const blocks: Block[] = [];
  let skippedImages = 0;

  const align = (e: Element) => { const a = (e as HTMLElement).style?.textAlign || e.getAttribute('align'); return a === 'center' || a === 'right' ? a : undefined; };
  const inline = (n: Node, s: Style, out: Run[]) => {
    if (n.nodeType === 3) { const text = (n.textContent ?? '').replace(/\s+/g, ' '); if (text) out.push({ ...s, text }); return; }
    if (!(n instanceof Element)) return;
    const t = n.tagName, k: Style = { ...s };
    if (t === 'BR') { out.push({ text: '', br: true }); return; }
    if (t === 'B' || t === 'STRONG' || t === 'TH') k.b = true;
    if (t === 'I' || t === 'EM' || t === 'CITE') k.i = true;
    if (t === 'CODE' || t === 'KBD' || t === 'SAMP') k.code = true;
    if (t === 'U' || t === 'INS') k.u = true;
    if (t === 'S' || t === 'DEL' || t === 'STRIKE') k.s = true;
    if (t === 'A') { const h = n.getAttribute('href'); if (h && /^(https?:|mailto:)/i.test(h)) k.link = h; }
    n.childNodes.forEach((c) => inline(c, k, out));
  };
  const runs = (e: Element, s: Style = {}) => { const out: Run[] = []; e.childNodes.forEach((c) => inline(c, s, out)); return out; };
  const filled = (r: Run[]) => r.some((x) => x.text.trim());
  const picture = async (e: Element) => {
    const m = /^data:image\/[\w+.-]+;base64,(.+)$/s.exec(e.getAttribute('src') ?? '');
    if (!m) { skippedImages++; return; }
    try {
      const bytes = Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)), im = await embeddable({ bytes, kind: sniff(bytes) }, 2400);
      const w = +(e.getAttribute('width') ?? 0) || im.w, k = w / im.w;
      blocks.push({ t: 'img', bytes: im.bytes, type: im.type, w: im.w * k * 0.75, h: im.h * k * 0.75 });
    } catch { skippedImages++; }
  };

  async function walk(parent: Element, depth: number) {
    let loose: Run[] = [];
    const flush = () => { if (filled(loose)) blocks.push({ t: 'p', runs: loose, align: align(parent) }); loose = []; };
    for (const n of parent.childNodes) {
      if (!(n instanceof Element) || !(BLOCK.has(n.tagName) || n.querySelector('img,p,div,table,ul,ol'))) { inline(n, {}, loose); continue; }
      flush();
      const t = n.tagName;
      if (/^H[1-6]$/.test(t)) { const r = runs(n); if (filled(r)) blocks.push({ t: 'h', level: +t[1]!, runs: r, align: align(n) }); for (const im of n.querySelectorAll('img')) await picture(im); }
      else if (t === 'IMG') await picture(n);
      else if (t === 'HR') blocks.push({ t: 'hr' });
      else if (t === 'PRE') blocks.push({ t: 'code', text: n.textContent ?? '' });
      else if (t === 'BLOCKQUOTE') { const from = blocks.length; await walk(n, depth); for (let i = from; i < blocks.length; i++) { const b = blocks[i]!; if (b.t === 'p') blocks[i] = { t: 'quote', runs: b.runs }; } }
      else if (t === 'UL' || t === 'OL') await list(n, depth);
      else if (t === 'TABLE') {
        const rows = [...n.querySelectorAll('tr')].filter((r) => r.closest('table') === n).map((r) => [...r.children].map((c) => runs(c)));
        if (rows.length) blocks.push({ t: 'table', rows, header: !!n.querySelector('thead, tr:first-child > th') });
        for (const im of n.querySelectorAll('img')) await picture(im);
      } else await walk(n, depth);
    }
    flush();
  }
  async function list(e: Element, depth: number) {
    let n = +(e.getAttribute('start') ?? 1);
    for (const li of e.children) {
      if (li.tagName !== 'LI') { if (li.tagName === 'UL' || li.tagName === 'OL') await list(li, depth + 1); continue; }
      const own: Run[] = [], nested: Element[] = [];
      const read = (p: Node) => p.childNodes.forEach((c) => { if (c instanceof Element && (c.tagName === 'UL' || c.tagName === 'OL')) nested.push(c); else if (c instanceof Element && c.tagName === 'P') { if (own.length) own.push({ text: '', br: true }); read(c); } else inline(c, {}, own); });
      read(li);
      blocks.push({ t: 'li', depth, marker: e.tagName === 'OL' ? `${n++}.` : ['•', '◦', '–'][depth % 3]!, runs: own });
      for (const im of li.querySelectorAll('img')) if (im.closest('li') === li) await picture(im);
      for (const x of nested) await list(x, depth + 1);
    }
  }
  await walk(body, 0);
  return { blocks, skippedImages, title };
}
export const textToBlocks = (t: string): Block[] =>
  t.replace(/\r\n?/g, '\n').split(/\n{2,}/).flatMap((p): Block[] => { if (!p.trim()) return []; const runs: Run[] = []; p.split('\n').forEach((l, i) => { if (i) runs.push({ text: '', br: true }); runs.push({ text: l.replace(/^ +/, (s) => '\u00a0'.repeat(s.length)) }); }); return [{ t: 'p', runs }]; });
