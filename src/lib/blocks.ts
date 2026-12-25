/** The small document model shared by every "to PDF" conversion. */
export type Run = { text: string; b?: boolean; i?: boolean; code?: boolean; u?: boolean; s?: boolean; link?: string; br?: boolean };
export type Block =
  | { t: 'p' | 'quote'; runs: Run[]; align?: 'left' | 'center' | 'right' }
  | { t: 'h'; level: number; runs: Run[]; align?: 'left' | 'center' | 'right' }
  | { t: 'li'; depth: number; marker: string; runs: Run[] }
  | { t: 'code'; text: string }
  | { t: 'img'; bytes: Uint8Array; type: 'png' | 'jpg'; w: number; h: number }
  | { t: 'table'; rows: Run[][][]; header: boolean }
  | { t: 'hr' }
  | { t: 'break' };
