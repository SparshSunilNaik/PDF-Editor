import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf, canvasBlob, freeCanvas, renderPage } from '../../lib/pdfjs';
import { call } from '../../engine/client';
import { embeddable } from '../../lib/images';
import { pdfBlob, type OutFile } from '../../lib/files';
import type { ToolMeta } from '../../registry/tools';
import { Check, Notice, Segmented } from '../../ui/controls';

const LANGS = [['eng', 'English'], ['hin', 'Hindi'], ['kan', 'Kannada']] as const;
export default function OcrTool({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ langs: ['eng'] as string[], output: 'pdf' as 'pdf' | 'txt' | 'both' });
  return (
    <BatchFlow tool={tool} action={(n) => (n > 1 ? `Read ${n} files` : 'Read the text')} problem={() => (o.langs.length ? null : 'Choose at least one language.')}
      options={<>
        <fieldset className="field"><legend>Languages in the document</legend>{LANGS.map(([id, n]) => <Check key={id} checked={o.langs.includes(id)} onChange={(on) => set({ langs: on ? [...o.langs, id] : o.langs.filter((l) => l !== id) })}>{n}</Check>)}</fieldset>
        <Segmented label="Give me" value={o.output} onChange={(output) => set({ output })} options={[{ value: 'pdf', label: 'Searchable PDF' }, { value: 'txt', label: 'Text file' }, { value: 'both', label: 'Both' }]} />
        <Notice tone="care">Expect a few seconds per page, and some wrong letters. Clear, straight, printed text reads best; handwriting mostly does not work. The first use loads about 7 MB of reading data from this site.</Notice>
      </>}
      run={{ each: async (f, c) => {
        const { createWorker, OEM } = await import('tesseract.js');
        let bytes = f.bytes;
        if (f.kind !== 'pdf') { const im = await embeddable(f, 5000); bytes = await call('imagesToPdf', { images: [im], o: { fit: 'image', margin: 0, orientation: 'auto' } }, { signal: c.signal }); }
        const pdf = await openPdf({ ...f, kind: 'pdf', bytes }), base = new URL(`${import.meta.env.BASE_URL}vendor/tesseract/`, location.href).href;
        let page = 0;
        const worker = await createWorker(o.langs, OEM.LSTM_ONLY, { workerPath: `${base}worker.min.js`, corePath: base.replace(/\/$/, ''), langPath: `${base}lang`, workerBlobURL: false, cacheMethod: 'none', gzip: true,
          logger: (m) => { if (!c.signal.aborted) c.progress(m.status === 'recognizing text' ? { done: page + m.progress, total: pdf.count, label: `page ${page + 1} of ${pdf.count}` } : { done: 0, total: 0, label: 'loading the reader' }); } });
        const stop = () => void worker.terminate(); c.signal.addEventListener('abort', stop);
        try {
          const texts: string[] = [], layers: { page: number; pdf: Uint8Array }[] = [];
          for (; page < pdf.count; page++) {
            c.signal.throwIfAborted();
            const canvas = await renderPage(pdf.doc, page, { scale: 300 / 72, maxPixels: 12_000_000 }).promise, png = await canvasBlob(canvas, 'image/png'); freeCanvas(canvas);
            const { data } = await worker.recognize(png, { pdfTitle: f.name, pdfTextOnly: true }, { text: true, pdf: o.output !== 'txt' });
            texts.push(data.text.trim()); if (data.pdf) layers.push({ page, pdf: new Uint8Array(data.pdf) });
          }
          const words = texts.join(' ').split(/\s+/).filter(Boolean).length, note = words ? `${new Intl.NumberFormat().format(words)} words found` : 'No words were found', out: OutFile[] = [];
          if (o.output !== 'txt') out.push({ name: outName(f, 'searchable'), blob: pdfBlob(await call('addTextLayer', { bytes: pdf.bytes, layers }, { signal: c.signal })), note });
          if (o.output !== 'pdf') out.push({ name: outName(f, '', 'txt'), blob: new Blob([texts.join('\n\n') + '\n'], { type: 'text/plain;charset=utf-8' }), note });
          return out;
        } finally { c.signal.removeEventListener('abort', stop); await worker.terminate(); pdf.close(); }
      } }} />
  );
}
