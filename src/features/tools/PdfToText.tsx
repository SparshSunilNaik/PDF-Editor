import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf, pageText } from '../../lib/pdfjs';
import { AppError } from '../../lib/errors';
import { linesToText, toLines } from '../../lib/textlayout';
import type { ToolMeta } from '../../registry/tools';
import { Check, Notice } from '../../ui/controls';

export default function PdfToText({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ marks: true });
  return (
    <BatchFlow tool={tool} action={() => 'Get the text'}
      options={<><Check checked={o.marks} onChange={(marks) => set({ marks })} hint="Adds a line such as “Page 2” between pages.">Mark where pages begin</Check><Notice>Scanned pages are pictures, so they have no text to take. Use “Read scanned pages” for those.</Notice></>}
      run={{ each: async (f, c) => {
        const pdf = await openPdf(f), parts: string[] = [];
        try {
          for (let i = 0; i < pdf.count; i++) {
            c.signal.throwIfAborted(); c.progress({ done: i, total: pdf.count, label: `page ${i + 1}` });
            parts.push(linesToText(toLines(await pageText(await pdf.doc.getPage(i + 1)))));
          }
        } finally { pdf.close(); }
        if (!parts.some((p) => p.trim())) throw new AppError('empty', 'There is no text in this PDF; its pages are pictures. Try “Read scanned pages”.');
        const text = parts.map((p, i) => (o.marks && parts.length > 1 ? `----- Page ${i + 1} -----\n\n${p}` : p)).join('\n\n');
        return [{ name: outName(f, '', 'txt'), blob: new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }), note: `${new Intl.NumberFormat().format(text.split(/\s+/).length)} words` }];
      } }} />
  );
}
