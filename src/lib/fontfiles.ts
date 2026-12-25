import type { FontId } from './elements';

/** Which file in public/fonts/pdf holds each style. Shared by the preview and the exporter. */
const FAMILY = { sans: 'LiberationSans', serif: 'LiberationSerif', mono: 'LiberationMono' } as const;
export const fontFile = (id: FontId, bold: boolean, italic: boolean) =>
  id === 'hand' ? 'Caveat-Regular.ttf' : `${FAMILY[id]}-${bold ? (italic ? 'BoldItalic' : 'Bold') : italic ? 'Italic' : 'Regular'}.ttf`;
export const fallbackFile = (bold: boolean) => `NotoSans-${bold ? 'Bold' : 'Regular'}.ttf`;

