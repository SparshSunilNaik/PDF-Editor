import { useState } from 'react';
import { BatchFlow, outName, useOptions } from '../../flows/BatchFlow';
import { openPdf } from '../../lib/pdfjs';
import { call } from '../../engine/client';
import { pdfBlob } from '../../lib/files';
import type { ToolMeta } from '../../registry/tools';
import { Check, Notice } from '../../ui/controls';

export default function ProtectTool({ tool }: { tool: ToolMeta }) {
  const [o, set] = useOptions({ password: '', again: '', print: true, copy: true, modify: true }), [show, setShow] = useState(false);
  const type = show ? 'text' : 'password';
  return (
    <BatchFlow tool={tool} action={() => 'Encrypt'}
      problem={() => (!o.password ? 'Choose a password first.' : o.password !== o.again ? 'The two passwords are different.' : null)}
      options={<>
        <div className="field"><label htmlFor="p1">Password to open</label><input id="p1" className="input" type={type} name="new-pdf-password" autoComplete="new-password" spellCheck={false} value={o.password} onChange={(e) => set({ password: e.target.value })} /></div>
        <div className="field"><label htmlFor="p2">Type it again</label><input id="p2" className="input" type={type} name="new-pdf-password-again" autoComplete="new-password" spellCheck={false} value={o.again} aria-invalid={!!o.again && o.again !== o.password} onChange={(e) => set({ again: e.target.value })} /></div>
        <Check checked={show} onChange={setShow}>Show password</Check>
        <fieldset className="field"><legend>After opening, people may</legend>
          <Check checked={o.print} onChange={(print) => set({ print })}>Print</Check><Check checked={o.copy} onChange={(copy) => set({ copy })}>Copy text</Check><Check checked={o.modify} onChange={(modify) => set({ modify })}>Make changes</Check>
          <p className="hint">These three are requests that most readers respect. Only the password is real protection.</p></fieldset>
        <Notice tone="care">There is no reset. If you forget the password, nobody can open this copy, so keep the original.</Notice>
      </>}
      run={{ each: async (f, c) => {
        const p = await openPdf(f); p.close();
        const b = await call('protect', { bytes: p.bytes, o: { password: o.password, owner: '', print: o.print, copy: o.copy, modify: o.modify } }, { signal: c.signal });
        // Prove it before handing it over: the result must refuse to open without the password.
        const check = await call('decrypt', { bytes: b, password: '' }).then(() => false, () => true);
        if (!check) throw new Error('the encrypted file failed its check, so it was not saved');
        return [{ name: outName(f, 'protected'), blob: pdfBlob(b), note: 'Encrypted with AES-256 and checked' }];
      } }} />
  );
}
