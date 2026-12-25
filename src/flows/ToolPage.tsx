import type { ReactNode } from 'react';
import type { ToolMeta } from '../registry/tools';
export function ToolPage({ tool, about, children }: { tool: ToolMeta; about?: ReactNode; children: ReactNode }) {
  return (
    <div className="wrap tool-page">
      <header className="tool-head"><h1>{tool.name}</h1><p className="lede">{about ?? tool.blurb}</p></header>
      {children}
    </div>
  );
}
