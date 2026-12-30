// Збирає dist/ для amberzenyk.com.ua. У репозиторії index.html лишається з noindex
// (копія на GitHub Pages не має потрапляти в Google), а в dist/ він прибирається.
import fs from 'node:fs';
const SITE = 'https://amberzenyk.com.ua/';
fs.rmSync('dist', { recursive: true, force: true });
fs.mkdirSync('dist');
for (const f of ['css', 'fonts', 'img', 'js', 'favicon.svg']) fs.cpSync(f, `dist/${f}`, { recursive: true });
const html = fs.readFileSync('index.html', 'utf8');
const out = html
  .replace(/[ \t]*<meta name="robots" content="noindex">\r?\n/, '')
  .replace(/[ \t]*<script>if \(location\.hostname\.endsWith\('github\.io'\)\).*<\/script>\r?\n/, '');
if (/noindex|github\.io/.test(out)) throw new Error('у dist/index.html лишився noindex або переадресація');
fs.writeFileSync('dist/index.html', out);
fs.writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
fs.writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>\n</urlset>\n`);
fs.writeFileSync('dist/_headers', `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n/img/*\n  Cache-Control: public, max-age=86400\n`);
console.log('dist/ готовий');
