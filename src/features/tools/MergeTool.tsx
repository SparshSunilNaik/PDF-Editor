import { BatchFlow } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import { call } from '../../engine/client';
import { pdfBlob } from '../../lib/files';
import type { ToolMeta } from '../../registry/tools';
import { Notice } from '../../ui/controls';

export default function MergeTool({ tool }: { tool: ToolMeta }) {
  return (
    <BatchFlow tool={tool} ordered action={(n) => `Merge ${n} PDFs`}
      options={<><h2 className="opt-title">Order matters</h2><p>Files are joined from top to bottom. Drag them, or use the arrows.</p><Notice>Bookmarks from the originals are not carried over, and fillable fields may stop being fillable. What you see on the pages stays the same.</Notice></>}
      run={{ all: async (files, c) => {
        const plan: { src: number; page: number; rotate: number }[] = [], sources: Uint8Array[] = [];
        for (const [src, f] of files.entries()) {
          c.progress({ done: src, total: files.length, label: 'Reading files' });
          const p = await openPdf(f); p.close();
          sources.push(p.bytes);
          for (let page = 0; page < p.count; page++) plan.push({ src, page, rotate: 0 });
        }
        const [out] = await call('assemble', { sources, plans: [plan] }, { signal: c.signal, onProgress: (p) => c.progress({ ...p, label: 'Joining pages' }) });
        return [{ name: 'merged.pdf', blob: pdfBlob(out!), note: `${plan.length} pages` }];
      } }} />
  );
}
