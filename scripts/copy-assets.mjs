// Copies third-party runtime assets out of node_modules so that everything is served from our own origin.
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const from = (p) => `${root}node_modules/${p}`;
const to = (p) => `${root}public/vendor/${p}`;

await rm(to(''), { recursive: true, force: true });
await mkdir(to('tesseract/lang'), { recursive: true });

const jobs = [
  ...['cmaps', 'standard_fonts', 'wasm', 'iccs'].map((d) => [`pdfjs-dist/${d}`, `pdfjs/${d}`]),
  ['tesseract.js/dist/worker.min.js', 'tesseract/worker.min.js'],
  ...['', '-simd', '-relaxedsimd'].map((v) => [
    `tesseract.js-core/tesseract-core${v}-lstm.wasm.js`,
    `tesseract/tesseract-core${v}-lstm.wasm.js`,
  ]),
  ...['eng', 'hin', 'kan'].map((l) => [
    `@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`,
    `tesseract/lang/${l}.traineddata.gz`,
  ]),
];
await Promise.all(jobs.map(([a, b]) => cp(from(a), to(b), { recursive: true })));
console.log(`Copied ${jobs.length} asset groups to public/vendor`);
