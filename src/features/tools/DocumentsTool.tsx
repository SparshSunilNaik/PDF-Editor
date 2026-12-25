import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { call } from '../../engine/client';
import { AppError } from '../../lib/errors';
import { pdfBlob, stem, type AppFile } from '../../lib/files';
import type { Block } from '../../lib/blocks';
import type { LayoutOptions } from '../../engine/ops/layout';
import type { ToolMeta } from '../../registry/tools';
import { Notice, Range, Segmented } from '../../ui/controls';

const LIMITS: Record<string, string> = {
  'word-to-pdf': 'Keeps headings, lists, tables, bold, italic, links and pictures. The document’s own fonts, columns, headers, footers and exact page breaks are not reproduced. For an exact copy, use “Save as PDF” in Word.',
  'html-to-pdf': 'Takes the words, tables and embedded pictures. Page styling is dropped, and pictures stored on other sites are left out, because fetching them would reveal that you opened the file.',
};

async function toBlocks(f: AppFile, id: string): Promise<{ blocks: Block[]; skipped: number; title: string }> {
  const { htmlToBlocks, textToBlocks } = await import('../../lib/htmlblocks');
  if (id === 'word-to-pdf') {
    const { default: mammoth } = await import('mammoth');
    let html: string;
    try { html = (await mammoth.convertToHtml({ arrayBuffer: f.bytes.slice().buffer })).value; }
    catch { throw new AppError('invalid', 'This Word file is damaged, or is an old .doc saved with a new name.'); }
    const r = await htmlToBlocks(html);
    return { blocks: r.blocks, skipped: r.skippedImages, title: stem(f.name) };
  }
  const text = new TextDecoder().decode(f.bytes);
  if (id === 'text-to-pdf') return { blocks: textToBlocks(text), skipped: 0, title: stem(f.name) };
  const { marked } = id === 'markdown-to-pdf' ? await import('marked') : { marked: null };
  const r = await htmlToBlocks(marked ? await marked.parse(text.replace(/^---\n[\s\S]*?\n---\n/, ''), { gfm: true }) : text);
  return { blocks: r.blocks, skipped: r.skippedImages, title: r.title || stem(f.name) };
}

export default function DocumentsTool({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions<LayoutOptions>({ size: 'a4', landscape: false, margin: 64, font: tool.id === 'text-to-pdf' ? 'mono' : 'serif', fontSize: tool.id === 'text-to-pdf' ? 10 : 11 });
  const limit = LIMITS[tool.id];
  return (
    <BatchFlow tool={tool} action={(n) => (n > 1 ? `Convert ${n} files` : 'Convert to PDF')}
      options={<>
        <Segmented label="Typeface" value={o.font} onChange={(font) => set({ font })} options={[{ value: 'serif', label: 'Serif' }, { value: 'sans', label: 'Sans' }, { value: 'mono', label: 'Mono' }]} />
        <Range label="Text size" min={8} max={18} step={0.5} value={o.fontSize} onChange={(fontSize) => set({ fontSize })} format={(v) => `${v} pt`} />
        <Segmented label="Paper" value={o.size} onChange={(size) => set({ size })} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }]} />
        <Segmented label="Direction" value={o.landscape ? 'l' : 'p'} onChange={(v) => set({ landscape: v === 'l' })} options={[{ value: 'p', label: 'Portrait' }, { value: 'l', label: 'Landscape' }]} />
        <Range label="Margin" min={24} max={110} step={2} value={o.margin} onChange={(margin) => set({ margin })} format={(v) => `${v} pt`} />
        {limit ? <Notice tone="care">{limit}</Notice> : null}
      </>}
      run={{ each: async (f, c) => {
        c.progress({ done: 0, total: 0, label: 'reading' });
        const d = await toBlocks(f, tool.id);
        if (!d.blocks.length) throw new AppError('empty', 'There is nothing readable in this file.');
        const r = await call('layout', { blocks: d.blocks, o: { ...o, title: d.title } }, { signal: c.signal, onProgress: (p) => c.progress({ ...p, label: 'setting type' }) });
        const notes = [`${r.pages} ${r.pages === 1 ? 'page' : 'pages'}`];
        if (d.skipped) notes.push(`${d.skipped} ${d.skipped === 1 ? 'picture was' : 'pictures were'} left out`);
        if (r.rasterised) notes.push('some scripts were placed as pictures, so those words cannot be selected');
        return [{ name: outName(f, ''), blob: pdfBlob(r.bytes), note: notes.join('; ') }];
      } }} />
  );
}
