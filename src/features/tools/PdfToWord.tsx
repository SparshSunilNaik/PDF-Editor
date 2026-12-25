import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import type { ToolMeta } from '../../registry/tools';
import { Notice, Segmented } from '../../ui/controls';

export default function PdfToWord({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ mode: 'text' as 'text' | 'pictures' });
  return (
    <BatchFlow tool={tool} action={() => 'Convert to Word'}
      options={<>
        <Segmented label="What matters more?" value={o.mode} onChange={(mode) => set({ mode })} options={[{ value: 'text', label: 'Editable text' }, { value: 'pictures', label: 'Exact look' }]} />
        {o.mode === 'text'
          ? <Notice tone="care">Keeps paragraphs, headings, bold, italic and text size. Tables become lines of text, and pictures and columns are left out. PDFs do not record that structure, so check the result before you rely on it.</Notice>
          : <Notice>Each page becomes a picture in the document. It looks the same, but the words cannot be edited.</Notice>}
      </>}
      run={{ each: async (f, c) => {
        const pdf = await openPdf(f);
        try {
          const { pdfToDocx } = await import('../../lib/docx');
          return [{ name: outName(f, '', 'docx'), blob: await pdfToDocx(pdf, o.mode, (done, total) => c.progress({ done, total }), c.signal) }];
        } finally { pdf.close(); }
      } }} />
  );
}
