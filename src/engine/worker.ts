import qpdfUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';
import { toAppError } from '../lib/errors';
import { ops } from './ops';
import { setQpdfUrl } from './ops/qpdf';

setQpdfUrl(new URL(qpdfUrl, self.location.origin).href);

self.onmessage = async (e: MessageEvent<{ id: number; op: keyof typeof ops; args: never }>) => {
  const { id, op, args } = e.data;
  try {
    const progress = (done: number, total: number, label?: string) => self.postMessage({ id, progress: { done, total, label } });
    const value = await (ops[op] as (a: never, c: { progress: typeof progress }) => Promise<unknown>)(args, { progress });
    const buffers = new Set<ArrayBuffer>();
    const collect = (v: unknown) => {
      if (v instanceof Uint8Array) buffers.add(v.buffer as ArrayBuffer);
      else if (Array.isArray(v)) v.forEach(collect);
      else if (v && typeof v === 'object') Object.values(v).forEach(collect);
    };
    collect(value);
    self.postMessage({ id, value }, { transfer: [...buffers] });
  } catch (err) {
    const { code, message } = toAppError(err);
    self.postMessage({ id, error: { code, message } });
  }
};
