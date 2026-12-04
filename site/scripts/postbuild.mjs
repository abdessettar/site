// After `astro build`: write the feeds from the rendered post pages, so feed readers get exactly
// the article HTML (with interactive parts swapped for an image and a link).
//   dist/feed/index.xml  Atom, served at /feed/           (same URL and entry ids as Bear Blog)
//   dist/feed/rss.xml    RSS 2.0, served at /feed/?type=rss  (the web server maps the query string)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const DIST = new URL('../dist/', import.meta.url).pathname;
const ORIGIN = 'https://abdessettar.xyz';
const TITLE = "Abdessettar's Blog.";
const SUBTITLE = 'A blog about my projects, my thoughts, and the long, winding path between starting something and actually finishing it.';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const meta = (html, prop) => html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`))?.[1];
const abs = (u) => (u.startsWith('/') ? ORIGIN + u : u);

function pages(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? pages(p) : f === 'index.html' ? [p] : [];
  });
}

function feedHtml(article, link) {
  return article
    .replace(/<script\b[\s\S]*?<\/script>/g, '')
    .replace(/<noscript>[\s\S]*?<\/noscript>/g, '')
    .replace(/<figure class="flow[^"]*"[^>]*?data-feed-img="([^"]*)"[^>]*?data-feed-alt="([^"]*)"[^>]*>[\s\S]*?<\/figure>/g,
      (_, img, alt) => `<figure><img src="${abs(img)}" alt="${alt}"><figcaption>Animated diagram: <a href="${link}">see it on the site</a>.</figcaption></figure>`)
    .replace(/<figure class="chart[^"]*"[^>]*?data-feed-img="([^"]*)"[^>]*?data-feed-alt="([^"]*)"[^>]*>[\s\S]*?<\/figure>/g,
      (_, img, alt) => `<figure><img src="${abs(img)}" alt="${alt}"><figcaption>Interactive chart: <a href="${link}">explore it on the site</a>.</figcaption></figure>`)
    .replace(/\s(?:srcset|sizes|style|data-[\w-]+|class|loading|decoding|fetchpriority|tabindex)="[^"]*"/g, '')
    .replace(/(href|src)="(\/[^"]*)"/g, (_, a, u) => `${a}="${ORIGIN}${u}"`)
    .replace(/href="#/g, `href="${link}#`);
}

const posts = [];
for (const file of pages(DIST)) {
  const html = readFileSync(file, 'utf8');
  const m = html.match(/<article class="prose" data-feed-entry="([^"]+)">([\s\S]*?)<\/article>/);
  if (!m) continue;
  const link = `${ORIGIN}/${m[1]}/`;
  posts.push({
    link,
    title: unesc(meta(html, 'og:title')),
    summary: unesc(meta(html, 'description') ?? ''),
    published: meta(html, 'article:published_time'),
    updated: meta(html, 'article:modified_time') ?? meta(html, 'article:published_time'),
    tags: [...html.matchAll(/<meta property="article:tag" content="([^"]*)"/g)].map((t) => unesc(t[1])),
    html: feedHtml(m[2], link),
  });
}
posts.sort((a, b) => b.published.localeCompare(a.published));
if (!posts.length) throw new Error('postbuild: no posts found in dist');
const latest = posts.map((p) => p.updated).sort().at(-1);

const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <id>${ORIGIN}</id>
  <title>${esc(TITLE)}</title>
  <subtitle>${esc(SUBTITLE)}</subtitle>
  <updated>${latest}</updated>
  <author><name>abdessettar</name></author>
  <link href="${ORIGIN}/" rel="alternate" type="text/html"/>
  <link href="${ORIGIN}/feed/" rel="self" type="application/atom+xml"/>
  <icon>${ORIGIN}/favicon.svg</icon>
${posts.map((p) => `  <entry>
    <id>${p.link}</id>
    <title>${esc(p.title)}</title>
    <link href="${p.link}" rel="alternate" type="text/html"/>
    <published>${p.published}</published>
    <updated>${p.updated}</updated>
    <summary>${esc(p.summary)}</summary>
${p.tags.map((t) => `    <category term="${esc(t)}"/>`).join('\n')}
    <content type="html" xml:base="${p.link}">${esc(p.html)}</content>
  </entry>`).join('\n')}
</feed>
`;

const rfc822 = (iso) => new Date(iso).toUTCString().replace('GMT', '+0000');
const rss = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(TITLE)}</title>
    <link>${ORIGIN}/</link>
    <description>${esc(SUBTITLE)}</description>
    <language>en</language>
    <lastBuildDate>${rfc822(latest)}</lastBuildDate>
    <atom:link href="${ORIGIN}/feed/?type=rss" rel="self" type="application/rss+xml"/>
${posts.map((p) => `    <item>
      <title>${esc(p.title)}</title>
      <link>${p.link}</link>
      <guid isPermaLink="true">${p.link}</guid>
      <pubDate>${rfc822(p.published)}</pubDate>
${p.tags.map((t) => `      <category>${esc(t)}</category>`).join('\n')}
      <description>${esc(p.html)}</description>
    </item>`).join('\n')}
  </channel>
</rss>
`;

mkdirSync(join(DIST, 'feed'), { recursive: true });
writeFileSync(join(DIST, 'feed/index.xml'), atom);
writeFileSync(join(DIST, 'feed/rss.xml'), rss);
// Release manifest: the Pi's deploy script refuses a release whose post pages don't match this count.
writeFileSync(join(DIST, 'release.json'), JSON.stringify({ posts: posts.length, paths: posts.map((p) => new URL(p.link).pathname) }) + '\n');
console.log(`postbuild: feeds written (${posts.length} entries, ${(atom.length / 1024).toFixed(0)} KB atom)`);

// Content-Security-Policy as a <meta> tag in every page, so the Pi and the Pages fallback send the same
// policy. Scripts: own files only, plus the exact inline scripts of that page by hash (the theme script
// in <head>, Astro's small module scripts). 'wasm-unsafe-eval' is for the Pagefind search index.
// Styles allow inline: the diagrams and charts set per-element styles. The header-only directives
// (frame-ancestors) are sent by Caddy and the Worker.
let hashed = 0;
for (const file of pages(DIST)) {
  let html = readFileSync(file, 'utf8');
  if (html.includes('http-equiv="Content-Security-Policy"')) continue;
  const hashes = new Set();
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/type="application\/(ld\+)?json"/.test(m[1])) continue;
    hashes.add(`'sha256-${createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
  }
  if (/\son[a-z]+="/i.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) throw new Error(`inline event handler in ${file}`);
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${[...hashes].join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  const at = html.search(/<meta charset="[^"]*">/i);
  if (at < 0) throw new Error(`no <meta charset> in ${file}`);
  const end = html.indexOf('>', at) + 1;
  html = html.slice(0, end) + tag + html.slice(end);
  writeFileSync(file, html);
  hashed++;
}
console.log(`postbuild: CSP meta written to ${hashed} pages`);
