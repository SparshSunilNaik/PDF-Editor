import { AppError, type ErrorCode } from '../lib/errors';
import type { Ops } from './ops';

type Reply = { id: number; value?: unknown; error?: { code: ErrorCode; message: string }; progress?: Progress };
export type Progress = { done: number; total: number; label?: string };
type Job = { ok: (v: never) => void; no: (e: Error) => void; onProgress?: (p: Progress) => void };

let worker: Worker | null = null;
let seq = 0;
const jobs = new Map<number, Job>();

function kill(error: AppError) {
  worker?.terminate();
  worker = null;
  for (const j of jobs.values()) j.no(error);
  jobs.clear();
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<Reply>) => {
    const j = jobs.get(e.data.id);
    if (!j) return;
    if (e.data.progress) return j.onProgress?.(e.data.progress);
    jobs.delete(e.data.id);
    if (e.data.error) j.no(new AppError(e.data.error.code, e.data.error.message));
    else j.ok(e.data.value as never);
  };
  worker.onerror = () => kill(new AppError('failed', 'The background process stopped, most likely from running out of memory. Try a smaller file.'));
  return worker;
}

/** Run an engine operation off the main thread. Aborting terminates the worker, so nothing keeps running. */
export function call<K extends keyof Ops>(op: K, args: Parameters<Ops[K]>[0], o: { onProgress?: (p: Progress) => void; signal?: AbortSignal } = {}): Promise<Awaited<ReturnType<Ops[K]>>> {
  return new Promise((ok, no) => {
    if (o.signal?.aborted) return no(new AppError('cancelled', 'Cancelled.'));
    const id = ++seq;
    const stop = () => kill(new AppError('cancelled', 'Cancelled.'));
    o.signal?.addEventListener('abort', stop, { once: true });
    const end = <T,>(f: (v: T) => void) => (v: T) => { o.signal?.removeEventListener('abort', stop); f(v); };
    jobs.set(id, { ok: end(ok) as never, no: end(no), onProgress: o.onProgress });
    getWorker().postMessage({ id, op, args });
  });
}
