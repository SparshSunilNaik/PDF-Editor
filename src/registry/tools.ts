import type { ComponentType } from 'react';
import {
  ArrowsClockwise, ArrowsMerge, Article, Crop, Drop, FileDoc, FileHtml, FileMd, FileText, FileTxt, Files, GitDiff, Hash, Image, Images,
  ImagesSquare, LockKey, LockKeyOpen, PencilSimpleLine, Resize, Rows, Scissors, SelectionBackground, Signature, SquaresFour, Tag, TextAa, Trash, ArrowsInSimple, type Icon,
} from '@phosphor-icons/react';
import { RASTER, type Kind } from '../lib/files';

export type Group = 'edit' | 'pages' | 'from-pdf' | 'to-pdf' | 'finish' | 'images';
export type ToolMeta = {
  id: string; name: string; blurb: string; group: Group; icon: Icon; accept: Kind[];
  /** At least this many files make sense. */
  min?: number; multiple: boolean; keywords: string;
  /** Shown next to the name: what a person should know before choosing. */
  caveat?: 'Best effort'; featured?: boolean;
  load: () => Promise<{ default: ComponentType<{ tool: ToolMeta }> }>;
};

export const GROUPS: { id: Group; name: string; blurb: string }[] = [
  { id: 'edit', name: 'Sign and edit', blurb: 'Write on the page itself.' },
  { id: 'pages', name: 'Arrange pages', blurb: 'Combine, cut and reorder.' },
  { id: 'from-pdf', name: 'Convert from PDF', blurb: 'Get the contents out.' },
  { id: 'to-pdf', name: 'Convert to PDF', blurb: 'Turn other files into one.' },
  { id: 'finish', name: 'Finish and protect', blurb: 'Last steps before you send it.' },
  { id: 'images', name: 'Images', blurb: 'The same care, for pictures.' },
];

const editor = () => import('../features/editor/EditorTool');
const pages = () => import('../features/tools/PagesTool');
const documents = () => import('../features/tools/DocumentsTool');
const images = () => import('../features/tools/ImageTools');
const IMG: Kind[] = [...RASTER, 'svg'];

/** The single source of truth: the catalogue, search, drop suggestions, routes and page titles all read this list. */
export const TOOLS: ToolMeta[] = [
  { id: 'sign-pdf', name: 'Sign a PDF', blurb: 'Upload, draw or type a signature and place it anywhere.', group: 'edit', icon: Signature, accept: ['pdf'], multiple: false, featured: true, keywords: 'signature esign offer letter contract initials autograph', load: editor },
  { id: 'edit-pdf', name: 'Edit a PDF', blurb: 'Add text, images, shapes, highlights and comments.', group: 'edit', icon: PencilSimpleLine, accept: ['pdf'], multiple: false, featured: true, keywords: 'annotate write type fill form draw comment note highlight arrow', load: editor },
  { id: 'redact-pdf', name: 'Redact a PDF', blurb: 'Remove private details for good, not just cover them.', group: 'edit', icon: SelectionBackground, accept: ['pdf'], multiple: false, keywords: 'black out censor hide remove sensitive permanently', load: () => import('../features/tools/RedactTool') },
  { id: 'compare-pdf', name: 'Compare two PDFs', blurb: 'See what changed in the words and on the page.', group: 'edit', icon: GitDiff, accept: ['pdf'], multiple: true, min: 2, keywords: 'diff difference versions changes', load: () => import('../features/tools/CompareTool') },

  { id: 'merge-pdf', name: 'Merge PDFs', blurb: 'Join several files in the order you choose.', group: 'pages', icon: ArrowsMerge, accept: ['pdf'], multiple: true, min: 2, featured: true, keywords: 'combine join append', load: () => import('../features/tools/MergeTool') },
  { id: 'split-pdf', name: 'Split a PDF', blurb: 'Cut into ranges, equal parts or single pages.', group: 'pages', icon: Scissors, accept: ['pdf'], multiple: false, keywords: 'separate divide burst', load: pages },
  { id: 'organize-pdf', name: 'Reorder pages', blurb: 'Move, turn, duplicate and insert pages on one board.', group: 'pages', icon: SquaresFour, accept: ['pdf'], multiple: false, keywords: 'organise organize arrange sort move insert blank duplicate', load: pages },
  { id: 'extract-pages', name: 'Extract pages', blurb: 'Keep only the pages you pick.', group: 'pages', icon: Files, accept: ['pdf'], multiple: false, keywords: 'select keep save pages', load: pages },
  { id: 'delete-pages', name: 'Delete pages', blurb: 'Drop the ones you do not need.', group: 'pages', icon: Trash, accept: ['pdf'], multiple: false, keywords: 'remove', load: pages },
  { id: 'rotate-pdf', name: 'Rotate pages', blurb: 'Turn sideways scans the right way up.', group: 'pages', icon: ArrowsClockwise, accept: ['pdf'], multiple: false, keywords: 'turn orientation landscape portrait', load: pages },

  { id: 'pdf-to-images', name: 'PDF to images', blurb: 'Each page as PNG, JPG or WebP.', group: 'from-pdf', icon: Images, accept: ['pdf'], multiple: true, featured: true, keywords: 'png jpg jpeg webp picture screenshot export', load: () => import('../features/tools/PdfToImages') },
  { id: 'pdf-to-text', name: 'PDF to text', blurb: 'The words, as a plain .txt file.', group: 'from-pdf', icon: FileTxt, accept: ['pdf'], multiple: true, keywords: 'txt extract copy words', load: () => import('../features/tools/PdfToText') },
  { id: 'pdf-to-word', name: 'PDF to Word', blurb: 'Editable text in a .docx, with simpler formatting.', group: 'from-pdf', icon: FileDoc, accept: ['pdf'], multiple: true, caveat: 'Best effort', keywords: 'docx doc microsoft convert', load: () => import('../features/tools/PdfToWord') },
  { id: 'ocr', name: 'Read scanned pages', blurb: 'Make scans and photos searchable (OCR).', group: 'from-pdf', icon: TextAa, accept: ['pdf', ...RASTER], multiple: true, caveat: 'Best effort', keywords: 'ocr scan recognise recognize text searchable kannada hindi english', load: () => import('../features/tools/OcrTool') },

  { id: 'images-to-pdf', name: 'Images to PDF', blurb: 'Photos and scans, one per page.', group: 'to-pdf', icon: ImagesSquare, accept: IMG, multiple: true, featured: true, keywords: 'png jpg jpeg webp photo scan', load: () => import('../features/tools/ImagesToPdf') },
  { id: 'word-to-pdf', name: 'Word to PDF', blurb: 'Turn a .docx into a clean, readable PDF.', group: 'to-pdf', icon: Article, accept: ['docx'], multiple: true, caveat: 'Best effort', keywords: 'docx doc microsoft', load: documents },
  { id: 'markdown-to-pdf', name: 'Markdown to PDF', blurb: 'Headings, lists, tables and code, typeset.', group: 'to-pdf', icon: FileMd, accept: ['md', 'txt'], multiple: true, keywords: 'md readme', load: documents },
  { id: 'text-to-pdf', name: 'Text to PDF', blurb: 'Plain text on proper pages.', group: 'to-pdf', icon: FileText, accept: ['txt', 'md'], multiple: true, keywords: 'txt plain notes', load: documents },
  { id: 'html-to-pdf', name: 'HTML to PDF', blurb: 'The content of a saved web page, without its styling.', group: 'to-pdf', icon: FileHtml, accept: ['html'], multiple: true, caveat: 'Best effort', keywords: 'web page htm', load: documents },

  { id: 'compress-pdf', name: 'Compress a PDF', blurb: 'Make it small enough to email.', group: 'finish', icon: ArrowsInSimple, accept: ['pdf'], multiple: true, featured: true, keywords: 'reduce shrink size smaller optimise', load: () => import('../features/tools/CompressTool') },
  { id: 'page-numbers', name: 'Add page numbers', blurb: 'Any corner, any format, any starting number.', group: 'finish', icon: Hash, accept: ['pdf'], multiple: true, keywords: 'numbering footer header bates', load: () => import('../features/tools/PageNumbersTool') },
  { id: 'watermark-pdf', name: 'Add your watermark', blurb: 'Mark pages with your own text or logo.', group: 'finish', icon: Drop, accept: ['pdf'], multiple: true, keywords: 'stamp draft confidential logo', load: () => import('../features/tools/WatermarkTool') },
  { id: 'protect-pdf', name: 'Add a password', blurb: 'Encrypt with AES-256 so only they can open it.', group: 'finish', icon: LockKey, accept: ['pdf'], multiple: true, keywords: 'encrypt lock secure protect', load: () => import('../features/tools/ProtectTool') },
  { id: 'unlock-pdf', name: 'Remove a password', blurb: 'For files whose password you know.', group: 'finish', icon: LockKeyOpen, accept: ['pdf'], multiple: true, keywords: 'decrypt unlock open', load: () => import('../features/tools/UnlockTool') },
  { id: 'pdf-metadata', name: 'Edit document details', blurb: 'See, change or erase author, title and dates.', group: 'finish', icon: Tag, accept: ['pdf'], multiple: false, keywords: 'metadata properties author title strip clean privacy', load: () => import('../features/tools/MetadataTool') },

  { id: 'convert-image', name: 'Convert images', blurb: 'To PNG, JPG or WebP, many at once.', group: 'images', icon: Image, accept: IMG, multiple: true, keywords: 'png jpg jpeg webp svg bmp gif avif heic format', load: images },
  { id: 'resize-image', name: 'Resize images', blurb: 'By percentage or to fit exact pixels.', group: 'images', icon: Resize, accept: IMG, multiple: true, keywords: 'scale dimensions pixels', load: images },
  { id: 'crop-image', name: 'Crop an image', blurb: 'Freehand, or to a fixed shape.', group: 'images', icon: Crop, accept: IMG, multiple: false, keywords: 'cut trim square passport', load: () => import('../features/tools/CropTool') },
  { id: 'rotate-image', name: 'Rotate or flip images', blurb: 'Quarter turns and mirror images.', group: 'images', icon: ArrowsClockwise, accept: IMG, multiple: true, keywords: 'turn mirror', load: images },
  { id: 'compress-image', name: 'Compress images', blurb: 'Smaller files at a quality you choose.', group: 'images', icon: Rows, accept: IMG, multiple: true, keywords: 'reduce shrink size quality optimise', load: images },
];

export const toolById = (id: string) => TOOLS.find((t) => t.id === id);
export const toolsFor = (kinds: Kind[]) =>
  TOOLS.filter((t) => kinds.length > 0 && kinds.every((k) => t.accept.includes(k)) && (kinds.length === 1 ? (t.min ?? 1) === 1 : t.multiple));

export function searchTools(q: string): ToolMeta[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return TOOLS.filter((t) => { const hay = `${t.name} ${t.blurb} ${t.keywords}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}
