// Turns the Vite build into something GitHub Pages can serve as a multi-page site, without a build step on GitHub's side.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), dist = `${root}dist/`, BASE = '/PDF-Editor/', SITE = 'https://sparshsunilnaik.github.io';
const html = await readFile(`${dist}index.html`, 'utf8');

// 1. A real page for every tool, so deep links answer 200 with their own title. 404.html catches the rest.
const registry = await readFile(`${root}src/registry/tools.ts`, 'utf8');
const tools = [...registry.matchAll(/\{ id: '([\w-]+)', name: '([^']+)', blurb: '([^']+)', group:/g)].map(([, id, name, blurb]) => ({ id, name, blurb }));
if (tools.length < 25) throw new Error(`Only ${tools.length} tools found in the registry`);
const page = (title, description) => html.replace(/<title>[^<]*/, `<title>${title}`).replace(/(<meta name="description" content=")[^"]*/, `$1${description}`);
for (const t of tools) {
  await mkdir(`${dist}tools/${t.id}`, { recursive: true });
  await writeFile(`${dist}tools/${t.id}/index.html`, page(`${t.name}, privately in your browser | PDF Editor`, `${t.blurb} Free, open source, and nothing is uploaded.`));
}
await writeFile(`${dist}404.html`, page('Page not found | PDF Editor', 'This page does not exist.'));
await writeFile(`${dist}.nojekyll`, '');
await writeFile(`${dist}sitemap.txt`, ['', ...tools.map((t) => `tools/${t.id}/`)].map((p) => `${SITE}${BASE}${p}`).join('\n') + '\n');

// 2. Licences of everything we ship.
const pkg = JSON.parse(await readFile(`${root}package.json`, 'utf8')), parts = ['PDF Editor is licensed under Apache-2.0. It includes the software and fonts below.\n'];
const lock = JSON.parse(await readFile(`${root}package-lock.json`, 'utf8')).packages;
const shipped = new Set(), visit = (n, from) => { const at = [`${from}/node_modules/${n}`, `node_modules/${n}`].find((k) => lock[k]); if (!at || shipped.has(at)) return; shipped.add(at); for (const d of Object.keys(lock[at].dependencies ?? {})) visit(d, at); };
Object.keys(pkg.dependencies).forEach((d) => visit(d, ''));
for (const at of [...shipped].sort()) {
  const files = await readdir(`${root}${at}`), l = files.find((f) => /^(licen[cs]e|copying)/i.test(f));
  parts.push(`${'='.repeat(72)}\n${at.replace(/^.*node_modules\//, '')} ${lock[at].version} (${lock[at].license ?? 'see text'})\n\n${l ? (await readFile(`${root}${at}/${l}`, 'utf8')).trim() : 'No licence file in the package.'}\n`);
}
for (const f of ['LIBERATION', 'NOTO', 'CAVEAT']) parts.push(`${'='.repeat(72)}\nEmbedded font: ${f}\n\n${await readFile(`${root}public/fonts/pdf/LICENSE-${f}.txt`, 'utf8')}`);
parts.push(`${'='.repeat(72)}\nqpdf (compiled into qpdf.wasm) is Copyright Jay Berkenbilt, Apache-2.0. https://github.com/qpdf/qpdf\n`);
await writeFile(`${dist}licenses.txt`, parts.join('\n'));

// 3. The offline worker, stamped with a list of files and a version that changes when any of them does.
const walk = async (d) => (await Promise.all((await readdir(`${dist}${d}`)).map(async (f) => ((await stat(`${dist}${d}${f}`)).isDirectory() ? walk(`${d}${f}/`) : [`${d}${f}`])))).flat();
const files = (await walk('')).filter((f) => /^(assets\/|theme\.js|icon\.svg|fonts\/pdf\/(LiberationSans-Regular|NotoSans-Regular)\.ttf|vendor\/pdfjs\/(standard_fonts|wasm)\/)/.test(f) && !/LICENSE|\.map$/.test(f));
const hash = createHash('sha256').update(html); for (const f of files) hash.update(f).update(await readFile(`${dist}${f}`));
const sw = (await readFile(`${root}scripts/sw.template.js`, 'utf8')).replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['', ...files]));
await writeFile(`${dist}sw.js`, sw);
let bytes = 0; for (const f of files) bytes += (await stat(`${dist}${f}`)).size;
console.log(`${tools.length} tool pages, ${shipped.size} licences, offline set of ${files.length} files (${(bytes / 1e6).toFixed(1)} MB)`);
