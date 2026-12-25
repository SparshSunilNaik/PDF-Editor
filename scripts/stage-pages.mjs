// Puts the finished build on a local gh-pages branch as one normal commit. It never pushes, never forces, and does not touch your working files.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!existsSync('dist/404.html') || !existsSync('dist/sw.js')) { console.error('Run "npm run build" first.'); process.exit(1); }
const tmp = mkdtempSync(join(tmpdir(), 'pages-')), env = { ...process.env, GIT_INDEX_FILE: join(tmp, 'index') };
const git = (...a) => execFileSync('git', a, { env, encoding: 'utf8', maxBuffer: 1e8 }).trim();
const tip = (ref) => { try { return git('rev-parse', '--verify', '--quiet', ref); } catch { return ''; } };
try {
  git('--work-tree=dist', 'add', '-A', '-f', '.');
  const tree = git('write-tree'), parent = tip('refs/heads/gh-pages') || tip('refs/remotes/origin/gh-pages');
  if (parent && git('rev-parse', `${parent}^{tree}`) === tree) console.log('gh-pages already holds this build.');
  else {
    const commit = git('commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `Site build from ${git('rev-parse', '--short', 'HEAD')}`);
    git('update-ref', 'refs/heads/gh-pages', commit);
    console.log(`gh-pages is ready locally at ${commit.slice(0, 7)}. Read "Publishing" in README.md before you push it.`);
  }
} finally { rmSync(tmp, { recursive: true }); }
