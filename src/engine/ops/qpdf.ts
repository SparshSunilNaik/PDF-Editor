import createModule, { type QpdfInstance } from '@neslinesli93/qpdf-wasm';
import { AppError } from '../../lib/errors';

type FS = QpdfInstance['FS'] & { writeFile(p: string, d: Uint8Array): void; unlink(p: string): void };
let wasmUrl = '';
export const setQpdfUrl = (url: string) => { wasmUrl = url; };

async function run(bytes: Uint8Array, args: (i: string, o: string) => string[], output = true) {
  // A fresh instance per job: qpdf is a command-line program and does not reset its own state.
  const q = await createModule({ locateFile: () => wasmUrl, noInitialRun: true } as never);
  const fs = q.FS as FS;
  fs.writeFile('/in.pdf', bytes);
  const code = q.callMain(args('/in.pdf', '/out.pdf'));
  if (!output) return { out: new Uint8Array(), code };
  // Exit code 3 means "succeeded with warnings", common with slightly broken files.
  if (code !== 0 && code !== 3) throw new AppError('invalid', 'This PDF could not be processed. It may be damaged.');
  return { out: fs.readFile('/out.pdf'), code };
}

export type ProtectOptions = { password: string; owner: string; print: boolean; copy: boolean; modify: boolean };
export async function protect({ bytes, o }: { bytes: Uint8Array; o: ProtectOptions }) {
  const { out } = await run(bytes, (i, f) => [
    i, '--encrypt', `--user-password=${o.password}`, `--owner-password=${o.owner || crypto.randomUUID()}`, '--bits=256',
    `--print=${o.print ? 'full' : 'none'}`, `--extract=${o.copy ? 'y' : 'n'}`, `--modify=${o.modify ? 'all' : 'none'}`, '--', f,
  ]);
  return out;
}
export async function decrypt({ bytes, password }: { bytes: Uint8Array; password: string }) {
  // --requires-password exits with 3 only when this password works. The /Encrypt key itself is never encrypted.
  const encrypted = new TextDecoder('latin1').decode(bytes).includes('/Encrypt');
  if (encrypted) {
    const { code } = await run(bytes, (i) => [`--password=${password}`, '--requires-password', i], false);
    if (code !== 3) throw new AppError('bad-password', 'That password does not open this file.');
  }
  return (await run(bytes, (i, f) => [`--password=${password}`, '--decrypt', i, f])).out;
}

/** Lossless: repack every stream at the highest setting and group small objects together. */
export const repack = async ({ bytes }: { bytes: Uint8Array }) =>
  (await run(bytes, (i, f) => ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', i, f])).out;
