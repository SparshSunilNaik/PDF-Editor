import { BatchFlow, outName } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import { pdfBlob } from '../../lib/files';
import type { ToolMeta } from '../../registry/tools';
import { Notice } from '../../ui/controls';

export default function UnlockTool({ tool }: { tool: ToolMeta }) {
  return (
    <BatchFlow tool={tool} about="You will be asked for the password, then get a copy that opens without one." action={() => 'Remove password'}
      options={<Notice>This does not guess or break passwords. You need to know the one that opens the file.</Notice>}
      run={{ each: async (f) => { const p = await openPdf(f); p.close(); return [{ name: outName(f, p.wasProtected ? 'unlocked' : ''), blob: pdfBlob(p.bytes), note: p.wasProtected ? 'Opens without a password' : 'This file had no password, so it is unchanged' }]; } }} />
  );
}
