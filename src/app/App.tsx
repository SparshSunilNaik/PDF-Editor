import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { GithubLogo, Moon, Sun } from '@phosphor-icons/react';
import { Link, usePath, href } from './router';
import { Home } from '../features/home/Home';
import { TOOLS, toolById, type ToolMeta } from '../registry/tools';
import { Overlays } from '../ui/overlays';
import { Notice } from '../ui/controls';
import { Component, type ReactNode } from 'react';

export const REPO = 'https://github.com/SparshSunilNaik/PDF-Editor';

const Mark = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
    <path d="M7 3.500h13l6 6V28.500H7z" fill="#fffdf8" stroke="currentColor" strokeWidth="1.600" /><path d="M20 3.500v6h6z" fill="#c56b4e" stroke="currentColor" strokeWidth="1.600" strokeLinejoin="round" />
    <path d="M10.500 22.500c2-5 4.300-6.500 4.500-4.500.3 1.800-2 4.500-.8 4.500 1.300 0 2.100-2.700 3.100-2.700s.4 2.400 1.700 2.400c1 0 1.600-.8 3.200-.8" fill="none" stroke="#a3492f" strokeWidth="1.900" strokeLinecap="round" />
  </svg>
);
export const Wordmark = () => <Link to="/" className="wordmark" aria-label="PDF Editor, home"><Mark /><span translate="no">PDF Editor</span></Link>;

function ThemeButton() {
  const [t, set] = useState(document.documentElement.dataset.theme ?? 'light');
  const next = t === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className="btn icon" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} onClick={() => {
      document.documentElement.dataset.theme = next;
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = next === 'dark' ? '#271d18' : '#f8f4ec';
      try { localStorage.setItem('pdf-editor:theme', next); } catch { /* storage blocked: the choice lasts for this visit */ }
      set(next);
    }}>{t === 'dark' ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}</button>
  );
}

const Header = () => (
  <header className="top"><div className="wrap">
    <Wordmark />
    <nav aria-label="Main">
      <Link to="/#tools" className="btn">All tools</Link>
      <Link to="/#privacy" className="btn wide-only">Privacy</Link>
      <a href={REPO} className="btn icon wide-only" aria-label="Source code on GitHub"><GithubLogo size={20} aria-hidden /></a>
      <ThemeButton />
    </nav>
  </div></header>
);
const Footer = () => (
  <footer className="foot"><div className="wrap">
    <div><Wordmark /><p>Started because signing one offer letter should not take an account, three pop-ups and a file upload. Free, open source, and yours to copy.</p></div>
    <ul>
      <li><Link to="/#tools">All tools</Link></li><li><Link to="/#privacy">Privacy</Link></li>
      <li><a href={REPO}>Source code</a></li><li><a href={`${REPO}/issues`}>Report a problem</a></li><li><a href={`${REPO}/blob/main/LICENSE`}>Apache-2.0 licence</a></li>
      <li><a href={href('/licenses.txt')}>Fonts and libraries</a></li>
    </ul>
  </div></footer>
);

class Boundary extends Component<{ children: ReactNode; id: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(p: { id: string }) { if (p.id !== this.props.id && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="wrap tool-page"><Notice tone="bad"><p>This tool could not start. If you are offline or the site was just updated, reloading usually fixes it.</p><p className="hint">{this.state.error.message}</p><button type="button" className="btn line" style={{ marginTop: 10 }} onClick={() => location.reload()}>Reload</button></Notice></div>;
  }
}

const cache = new Map<string, ComponentType<{ tool: ToolMeta }>>();
const lazyTool = (t: ToolMeta) => { let c = cache.get(t.id); if (!c) { c = lazy(t.load); cache.set(t.id, c); } return c; };

export function App() {
  const path = usePath(), main = useRef<HTMLElement>(null), first = useRef(true);
  const id = /^\/tools\/([\w-]+)$/.exec(path)?.[1], tool = id ? toolById(id) : undefined;
  const editor = tool?.id === 'sign-pdf' || tool?.id === 'edit-pdf';
  useEffect(() => {
    document.title = tool ? `${tool.name}, privately in your browser | PDF Editor` : path === '/' ? 'PDF Editor: sign, edit and convert, privately in your browser' : 'Page not found | PDF Editor';
    if (first.current) { first.current = false; return; }
    if (!location.hash) main.current?.focus({ preventScroll: true });
  }, [path, tool]);
  const Tool = tool ? lazyTool(tool) : null;
  return (
    <>
      <a href="#main" className="skip" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>Skip to content</a>
      <Header />
      <main id="main" ref={main} tabIndex={-1}>
        <Boundary id={path}>
          {Tool && tool ? <Suspense fallback={<div className="wrap tool-page loading" role="status">Setting out the tools…</div>}><Tool key={tool.id} tool={tool} /></Suspense>
            : path === '/' ? <Home />
            : <div className="wrap tool-page"><h1>This page is missing</h1><p className="lede">The address may be mistyped. All {TOOLS.length} tools are listed on the home page.</p><p><Link to="/" className="btn primary">Go to the home page</Link></p></div>}
        </Boundary>
      </main>
      {editor ? null : <Footer />}
      <Overlays />
    </>
  );
}
