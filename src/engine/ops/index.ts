import { assemble } from './pages';
import { stamp } from './stamp';
import { watermark, pageNumbers } from './decorate';
import { readMetadata, writeMetadata } from './metadata';
import { protect, decrypt } from './qpdf';
import { compress } from './compress';
import { layout, imagesToPdf, addTextLayer } from './layout';
import { image } from './image';

export const ops = { assemble, stamp, watermark, pageNumbers, readMetadata, writeMetadata, protect, decrypt, compress, layout, imagesToPdf, addTextLayer, image };
export type Ops = typeof ops;
