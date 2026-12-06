// Collects the latest AI news, tools, lab announcements and research from public
// RSS/Atom feeds and writes data/feed.json for the app. No dependencies.
// Run: node scripts/build-feed.mjs
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { SOURCES } from './sources.mjs';

const OUT = new URL('../data/feed.json', import.meta.url);
const MAX_AGE_DAYS = 21;
const PER_SOURCE = 20;
const MAX_ITEMS = 500;
const BODY_CHARS = 7000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bull: '•', copy: '©', reg: '®', trade: '™' };
const decode = (s = '') => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
const safeChar = (n) => { try { return String.fromCodePoint(n); } catch { return ''; } };
const unCdata = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

function tag(xml, names) {
  for (const n of names) {
    const re = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i');
    const m = xml.match(re);
    if (m) return unCdata(m[1]).trim();
  }
  return '';
}
function attr(xml, tagName, attrName, where = '') {
  const re = new RegExp(`<${tagName}\\b([^>]*${where}[^>]*)/?>`, 'i');
  const m = xml.match(re);
  if (!m) return '';
  const a = m[1].match(new RegExp(`${attrName}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return a ? decode(a[1]) : '';
}

// HTML -> clean paragraphs of plain text (the app renders text only, never raw HTML).
function toParagraphs(html) {
  let s = decode(unCdata(html));
  if (/&lt;\w/.test(s)) s = decode(s); // double-encoded feeds
  s = s
    .replace(/<(script|style|figure|figcaption|iframe|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section|article)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decode(s);
  return s.split(/\n\s*\n/)
    .map((p) => p.replace(/[ \t\r\f\v]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim())
    .map((p) => p.replace(/(\bArticle URL|\bComments URL|\bPoints|# Comments):\s*\S*/gi, '').trim())
    .filter((p) => p && !/^(the post .* appeared first on|read more|continue reading)/i.test(p) && !/appeared first on/i.test(p));
}
function firstImage(html) {
  const s = decode(unCdata(html));
  const m = s.match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : '';
}
function clip(paras, max) {
  const out = []; let n = 0;
  for (const p of paras) { if (n + p.length > max) { if (!out.length) out.push(p.slice(0, max) + '…'); break; } out.push(p); n += p.length; }
  return out;
}

function parse(xml, src) {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(isAtom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi) || [];
  return blocks.map((b) => {
    const title = toParagraphs(tag(b, ['title'])).join(' ');
    let link = isAtom
      ? (attr(b, 'link', 'href', 'rel=["\']alternate') || attr(b, 'link', 'href'))
      : decode(tag(b, ['link'])) || attr(b, 'link', 'href');
    if (!link) link = decode(tag(b, ['guid', 'id']));
    const date = tag(b, ['pubDate', 'published', 'updated', 'dc:date']);
    const rich = tag(b, ['content:encoded', 'content']);
    const desc = tag(b, ['description', 'summary']);
    const body = clip(toParagraphs(rich || desc), BODY_CHARS);
    const summaryParas = toParagraphs(desc || rich);
    let summary = summaryParas.join(' ');
    if (summary.length > 280) summary = summary.slice(0, 277).replace(/\s+\S*$/, '') + '…';
    const image = attr(b, 'media:content', 'url', 'medium=["\']image') || attr(b, 'media:thumbnail', 'url')
      || attr(b, 'media:content', 'url') || attr(b, 'enclosure', 'url', 'image') || firstImage(rich) || firstImage(desc);
    const author = toParagraphs(tag(b, ['dc:creator', 'author'])).join(' ').replace(/^.*?<|>.*$/g, '').slice(0, 80);
    const ts = Date.parse(date) || 0;
    return {
      id: createHash('sha1').update(link || title).digest('hex').slice(0, 12),
      title, link: link.trim(), summary, body, author,
      image: /^https?:\/\//.test(image) && !/\.(mp4|mp3|webm)(\?|$)/i.test(image) ? image : '',
      source: src.name, category: src.category, ts,
    };
  }).filter((i) => i.title && /^https?:\/\//.test(i.link));
}

async function fetchSource(src) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(src.url, {
      signal: ctrl.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; AIPulseReader/1.0; RSS reader)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let items = parse(await res.text(), src);
    if (src.filter) items = items.filter((i) => src.filter.test(`${i.title} ${i.summary}`));
    items = items.slice(0, src.limit || PER_SOURCE);
    // Feeds without dates (e.g. GitHub trending): use when we first saw the item.
    const now = Date.now();
    for (const i of items) if (!i.ts) { i.ts = firstSeen.get(i.link) || now; i.undated = true; }
    return { src, items };
  } catch (e) {
    return { src, items: [], error: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally { clearTimeout(t); }
}

let prevItems = [];
try { prevItems = JSON.parse(await readFile(OUT, 'utf8')).items || []; } catch { /* first run */ }
const firstSeen = new Map(prevItems.map((i) => [i.link, i.ts]));

const results = await Promise.all(SOURCES.map(fetchSource));
const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
const seen = new Set();
const fresh = [];
for (const r of results) for (const i of r.items) {
  const key = i.link.replace(/[?#].*$/, '').replace(/\/$/, '');
  const tkey = i.title.toLowerCase().replace(/\W+/g, '');
  if (seen.has(key) || seen.has(tkey) || i.ts < cutoff || i.ts > Date.now() + 864e5) continue;
  seen.add(key); seen.add(tkey); fresh.push(i);
}

// Keep items from the previous run that dropped out of a feed but are still recent,
// so the archive covers more than a feed's last ~20 entries.
for (const i of prevItems) {
  const key = i.link.replace(/[?#].*$/, '').replace(/\/$/, '');
  if (!seen.has(key) && i.ts >= cutoff && !i.undated) {
    seen.add(key);
    fresh.push({ ...i, summary: toParagraphs(i.summary).join(' '), body: (i.body || []).flatMap((p) => toParagraphs(p)) });
  }
}

fresh.sort((a, b) => b.ts - a.ts);
const items = fresh.slice(0, MAX_ITEMS);
const status = results.map((r) => ({ source: r.src.name, category: r.src.category, count: r.items.length, ...(r.error ? { error: r.error } : {}) }));

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), count: items.length, sources: status, items }));

for (const s of status) console.log(`${s.error ? '✗' : '✓'} ${s.source.padEnd(18)} ${String(s.count).padStart(3)} ${s.error || ''}`);
console.log(`\n${items.length} items written to data/feed.json`);
if (!items.length) process.exit(1);
