// Baut die veröffentlichte Version der Seite nach _site/:
// HTML und JavaScript werden minifiziert (Leerzeichen/Kommentare raus,
// lokale Variablennamen gekürzt), damit der Code schwerer zu kopieren ist.
// Nicht veröffentlicht werden: .github, scripts, supabase, README, LICENSE.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { minify as minifyHtml } from 'html-minifier-terser';
import { minify as minifyJs } from 'terser';

const OUT = '_site';
const SKIP = new Set(['.git', '.github', 'scripts', 'supabase', 'node_modules', OUT,
  'README.md', 'LICENSE', 'package.json', 'package-lock.json']);
const terserOpts = { compress: true, mangle: true, format: { comments: false } };

async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (dir === '.' && SKIP.has(e.name)) continue;
    const src = join(dir, e.name), dst = join(OUT, src);
    if (e.isDirectory()) { await mkdir(dst, { recursive: true }); await walk(src); continue; }
    const ext = extname(e.name).toLowerCase();
    if (ext === '.html') {
      const html = await readFile(src, 'utf8');
      await writeFile(dst, await minifyHtml(html, {
        collapseWhitespace: true, conservativeCollapse: true, removeComments: true,
        minifyCSS: true, minifyJS: terserOpts, keepClosingSlash: true,
      }));
    } else if (ext === '.js' || ext === '.mjs') {
      const r = await minifyJs(await readFile(src, 'utf8'), { ...terserOpts, module: ext === '.mjs' });
      await writeFile(dst, r.code);
    } else {
      await cp(src, dst);
    }
  }
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await walk('.');
console.log('Fertig: _site/');
