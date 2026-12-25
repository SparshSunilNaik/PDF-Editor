import { AppError } from './errors';

export type Kind = 'pdf' | 'png' | 'jpg' | 'webp' | 'gif' | 'bmp' | 'avif' | 'heic' | 'svg' | 'docx' | 'zip' | 'html' | 'md' | 'txt' | 'unknown';
export const RASTER: Kind[] = ['png', 'jpg', 'webp', 'gif', 'bmp', 'avif', 'heic'];

const ascii = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

/** Identify a file by its bytes first; the name only settles plain-text formats. */
export function sniff(b: Uint8Array, name = ''): Kind {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  // The PDF header may be preceded by a little junk; readers accept it within the first 1024 bytes.
  if (ascii(b, 0, 1024).includes('%PDF-')) return 'pdf';
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 0, 4) === 'GIF8') return 'gif';
  if (ascii(b, 0, 2) === 'BM' && b.length > 26) return 'bmp';
  if (ascii(b, 4, 4) === 'ftyp') return /avif|avis/.test(ascii(b, 8, 24)) ? 'avif' : /hei|hev|mif1/.test(ascii(b, 8, 24)) ? 'heic' : 'unknown';
  if (b[0] === 0x50 && b[1] === 0x4b) return ext === 'docx' || ascii(b, 0, 4096).includes('word/') ? 'docx' : 'zip';
  const head = ascii(b, 0, 1024).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'svg';
  if (b.subarray(0, 4096).includes(0)) return 'unknown';
  if (ext === 'html' || ext === 'htm' || head.startsWith('<!doctype html') || head.startsWith('<html')) return 'html';
  if (ext === 'md' || ext === 'markdown') return 'md';
  if (['txt', 'text', 'log', 'csv'].includes(ext)) return 'txt';
  return 'unknown';
}

export type AppFile = { id: string; name: string; size: number; kind: Kind; bytes: Uint8Array };
export const MAX_BYTES = 500 * 1024 * 1024;
export const uid = () => crypto.randomUUID();

export async function readFile(file: File): Promise<AppFile> {
  if (file.size === 0) throw new AppError('empty', `“${file.name}” is empty.`);
  if (file.size > MAX_BYTES) throw new AppError('too-large', `“${file.name}” is ${formatBytes(file.size)}. Browsers struggle past ${formatBytes(MAX_BYTES)}, so split it on your computer first.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { id: uid(), name: file.name, size: file.size, kind: sniff(bytes, file.name), bytes };
}

export const KIND_LABEL: Record<Kind, string> = {
  pdf: 'PDF', png: 'PNG', jpg: 'JPG', webp: 'WebP', gif: 'GIF', bmp: 'BMP', avif: 'AVIF', heic: 'HEIC', svg: 'SVG',
  docx: 'Word (.docx)', zip: 'ZIP', html: 'HTML', md: 'Markdown', txt: 'text', unknown: 'unrecognised',
};
export const ACCEPT_ATTR: Partial<Record<Kind, string>> = {
  pdf: '.pdf,application/pdf', png: '.png,image/png', jpg: '.jpg,.jpeg,image/jpeg', webp: '.webp,image/webp', gif: '.gif,image/gif',
  bmp: '.bmp,image/bmp', avif: '.avif,image/avif', heic: '.heic,.heif', svg: '.svg,image/svg+xml', docx: '.docx',
  html: '.html,.htm', md: '.md,.markdown', txt: '.txt,.text,.log,.csv',
};

export function formatBytes(n: number): string {
  if (n < 1000) return `${n}\u00a0B`;
  const u = n < 1e6 ? 'KB' : n < 1e9 ? 'MB' : 'GB';
  const v = n / (u === 'KB' ? 1e3 : u === 'MB' ? 1e6 : 1e9);
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: v < 10 ? 1 : 0 }).format(v)}\u00a0${u}`;
}

export const stem = (name: string) => name.replace(/\.[^.]+$/, '') || 'document';
export const rename = (name: string, suffix: string, ext: string) => `${stem(name)}${suffix ? `-${suffix}` : ''}.${ext}`;

export type OutFile = { name: string; blob: Blob; note?: string };
export const pdfBlob = (b: Uint8Array) => new Blob([b as BlobPart], { type: 'application/pdf' });

export function download(f: OutFile) {
  const url = URL.createObjectURL(f.blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: f.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Two outputs may share a name (two "scan.pdf" files); ZIP entries may not. */
export function uniqueNames<T extends { name: string }>(files: T[]): T[] {
  const seen = new Map<string, number>();
  return files.map((f) => {
    const k = f.name.toLowerCase(), c = seen.get(k) ?? 0;
    seen.set(k, c + 1);
    return c ? { ...f, name: f.name.replace(/(\.[^.]+)?$/, ` (${c + 1})$1`) } : f;
  });
}

export async function zipFiles(files: OutFile[], name: string): Promise<OutFile> {
  const { zip } = await import('fflate');
  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const f of uniqueNames(files)) {
    // PDFs and images are already compressed; storing them is faster and no larger.
    entries[f.name] = [new Uint8Array(await f.blob.arrayBuffer()), { level: /\.(txt|html|md)$/.test(f.name) ? 6 : 0 }];
  }
  const data = await new Promise<Uint8Array>((ok, no) => zip(entries, (e, d) => (e ? no(e) : ok(d))));
  return { name, blob: new Blob([data as BlobPart], { type: 'application/zip' }) };
}

/** "1-3, 5, 8-" to zero-based indexes, in the order written. */
export function parsePages(input: string, count: number): number[] {
  const out: number[] = [];
  for (const part of input.split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)?\s*(?:([-–])\s*(\d+)?)?$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new AppError('invalid', `“${part}” is not a page or range. Try 1-3, 5.`);
    const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : count) : a;
    if (a < 1 || b < 1 || a > count || b > count) throw new AppError('invalid', `“${part}” is outside this document, which has ${count} ${count === 1 ? 'page' : 'pages'}.`);
    const step = a <= b ? 1 : -1;
    for (let i = a; i !== b + step; i += step) out.push(i - 1);
  }
  return out;
}
export function formatPages(idx: number[]): string {
  const s = [...new Set(idx)].sort((a, b) => a - b), parts: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!; let b = a;
    while (s[i + 1] === b + 1) b = s[++i]!;
    parts.push(a === b ? `${a + 1}` : `${a + 1}-${b + 1}`);
  }
  return parts.join(', ');
}
