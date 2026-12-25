# PDF Editor

Sign, edit and convert PDFs without giving them to anybody. Everything happens inside your browser: no uploads, accounts, adverts, tracking or watermarks.

**Use it now: [sparshsunilnaik.github.io/PDF-Editor](https://sparshsunilnaik.github.io/PDF-Editor/)**

![Signing a letter in the editor](documentation/screenshots/editor-desktop.png)

## What it does

| Group | Tools |
| --- | --- |
| Sign and edit | Sign (upload, draw or type), text, images, shapes, highlights, drawing, check marks, comments; redact; compare two PDFs |
| Arrange pages | Merge, split, reorder, extract, delete, rotate, insert blank pages |
| Convert from PDF | PNG, JPG, WebP, text, Word\*, searchable scans (OCR, in English, Hindi and Kannada)\* |
| Convert to PDF | Images, Word\*, Markdown, text, HTML\* |
| Finish and protect | Compress, page numbers, watermark, add or remove a password (AES-256), view, change or erase document details |
| Images | Convert, resize, crop, rotate or flip, compress |

\* Best effort. Read the limits below.

## Private by design

- The site is a folder of static files. There is no server program that could receive a document.
- The page's security policy blocks connections to any other address. A test tries one and expects it to fail.
- Fonts, scripts, workers and OCR data are all served from the site itself.
- Signatures and unfinished work are stored only if you ask, only in your browser, and one button erases them.
- After the first visit, the app works without a connection. A test signs and exports a PDF offline. Two larger pieces, the OCR data and the extra typefaces, are kept only once you have used them.

## Known limits

- **Existing words cannot be rewritten.** You can cover them and type on top. A cover only hides; use Redact to remove.
- **Redaction turns pages into pictures.** That is what makes it irreversible. Text can no longer be selected, and files may grow. "Find and mark" cannot see words inside images or words split across lines, so check every page.
- **A signature here is a picture of your signature.** It is not a certificate-based digital signature. Editing a PDF that already has one of those makes it invalid; the app warns you first.
- **PDF to Word** rebuilds paragraphs from positions. Columns, tables and exact fonts are not kept. "Exact look" uses a picture of each page.
- **Word and HTML to PDF** keep content (headings, lists, tables, pictures), not the original page design. Old `.doc` files are not supported.
- **OCR** is slow (seconds per page) and makes mistakes. Handwriting mostly does not work.
- **Scripts outside Latin, Greek and Cyrillic**, such as Kannada, look right in text you add, but are stored as a picture.
- **Form fields** are not filled as fields. Type on top of them instead.
- **HEIC photos** open only in browsers that can read them, mainly Safari.
- **Memory** is your device's own. Very large files may fail on phones.
- **Firefox is not tested yet.** The test build would not start on the development machine. Chromium and WebKit (Safari's engine) are tested.

## Run it

Needs Node 22.12 or later.

```sh
npm install
npm run dev          # http://localhost:5173/PDF-Editor/
npm run build        # finished site in docs/
npm run preview      # serve docs/ at http://localhost:4173/PDF-Editor/
npm test             # unit tests
npx playwright install chromium webkit
npx playwright test --project=chromium --project=webkit --project=phone --project=iphone
```

To run the browser tests against a published copy instead of the local one, set `SITE`:

```sh
SITE=https://sparshsunilnaik.github.io/PDF-Editor/ npx playwright test --project=chromium
```

## Publishing

Everything lives on `main`. The finished site is committed in `docs/`, and GitHub Pages serves that folder (**Settings → Pages → Deploy from a branch → main, /docs**).

```sh
npm run build
git add -A && git commit
git push
```

Do not edit `docs/` by hand: each build replaces it. People's documentation is in `documentation/`.

This repository has no workflow files. GitHub itself starts one [Pages deployment run](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) in Actions for each push to `main`.

Any other static host can serve `docs/` under `/PDF-Editor/`. For another path, change `base` in `vite.config.ts` and `BASE` in `scripts/postbuild.mjs`.

## How it is built

React, TypeScript and Vite. PDF.js draws pages, a maintained fork of pdf-lib writes them, qpdf (WebAssembly) encrypts, Tesseract reads scans. PDF writing and image work run in a Web Worker.

- `src/registry/tools.ts` is the single list of tools. The catalogue, search, routes and page titles all read it.
- `src/engine/` holds the PDF work, with no interface code, so it can be tested alone.
- `src/lib/geometry.ts` converts between what you see and PDF coordinates, including rotated and cropped pages.
- `src/flows/` are the reusable tool screens; `src/features/` are the tools.

More: [design system](documentation/DESIGN.md), [design skills used](documentation/SKILLS.md), [progress log](documentation/PROGRESS.md).

## Status

Version 1.0.0, in maintenance: bug, security and compatibility fixes, but no new features for now.

## Contributing

Bug reports and fixes are welcome. A tool is a component plus one entry in the registry. Please include a test that opens the exported file and checks it. Never add real documents or real signatures as test data.

## Licence

[Apache-2.0](LICENSE). Fonts and libraries keep their own licences, collected in `licenses.txt` when the site is built.
