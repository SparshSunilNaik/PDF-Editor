import { useCallback, useEffect, useRef, useState } from 'react';
import { openPdf, type OpenPdf } from '../lib/pdfjs';
import { toAppError } from '../lib/errors';
import { clearFiles, peekFiles } from '../lib/handoff';
import type { AppFile } from '../lib/files';

/** Open one PDF for a tool, including one handed over from the home page, and close it when done. */
export function usePdf() {
  const [pdf, setPdf] = useState<OpenPdf | null>(null), [error, setError] = useState<string[]>([]), [busy, setBusy] = useState(false), ref = useRef<OpenPdf | null>(null);
  const open = useCallback(async (f: AppFile) => { setBusy(true); setError([]); try { const p = await openPdf(f); ref.current?.close(); ref.current = p; setPdf(p); } catch (e) { setError([toAppError(e).message]); } setBusy(false); }, []);
  const close = useCallback(() => { ref.current?.close(); ref.current = null; setPdf(null); }, []);
  useEffect(() => { const [f] = peekFiles(); clearFiles(); if (f) void open(f); return () => ref.current?.close(); }, [open]);
  return { pdf, error, busy, open, close };
}
