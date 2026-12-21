// Post-build checks on dist/: broken internal links, duplicate titles, JSON-LD validity, noindex, retailer rel, prices, ad slots.
import fs from 'node:fs'; import path from 'node:path';
const DIST = 'dist'; const preview = process.env.PREVIEW !== '0';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(DIST); const htmls = files.filter((f) => f.endsWith('.html'));
const exists = (u) => { const p = decodeURIComponent(u.split('#')[0].split('?')[0]); if (!p) return true;
  const f = path.join(DIST, p); return fs.existsSync(f) && (fs.statSync(f).isFile() || fs.existsSync(path.join(f, 'index.html'))); };
const err = []; const titles = new Map();
for (const f of htmls) {
  const h = fs.readFileSync(f, 'utf8'); const rel = path.relative(DIST, f);
  const t = (h.match(/<title>([^<]*)<\/title>/) || [])[1]; if (!t) err.push(`${rel}: no title`); else { (titles.get(t) || titles.set(t, []).get(t)).push(rel); }
  for (const m of h.matchAll(/href="(\/[^"]*)"/g)) if (!m[1].startsWith('//') && !exists(m[1])) err.push(`${rel}: broken link ${m[1]}`);
  for (const m of h.matchAll(/(?:src)="(\/[^"]*)"/g)) if (!m[1].startsWith('//') && !exists(m[1])) err.push(`${rel}: broken src ${m[1]}`);
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { const j = JSON.parse(m[1]); if (!j['@context']) err.push(`${rel}: JSON-LD missing @context`); } catch (e) { err.push(`${rel}: invalid JSON-LD ${e.message}`); } }
  if (preview && !/<meta name="robots" content="noindex/.test(h) && !rel.startsWith('404')) err.push(`${rel}: missing noindex meta`);
  for (const m of h.matchAll(/<a [^>]*href="https?:\/\/(?:www\.)?(?:discounttire|amazon)\.com[^"]*"[^>]*>/g)) if (!/rel="sponsored nofollow noopener/.test(m[0])) err.push(`${rel}: retailer link without rel: ${m[0].slice(0, 80)}`);
  // Affiliate rules: Amazon links carry tag=tiremileage-20 only; no other retailer link carries affiliate params; Amazon disclosure on every page.
  const AMZ_TAG = (process.env.AMAZON_TAG !== undefined ? process.env.AMAZON_TAG : 'tiremileage-20').trim() === '' ? '' : 'tiremileage-20';
  for (const m of h.matchAll(/<a [^>]*href="(https?:\/\/[^"]+)"[^>]*>/g)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, '&')); } catch { continue; }
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'amazon.com') {
      if (AMZ_TAG && u.searchParams.get('tag') !== AMZ_TAG) err.push(`${rel}: Amazon link missing tag=${AMZ_TAG}: ${m[1].slice(0, 90)}`);
      if (u.searchParams.get('tag') && u.searchParams.get('tag') !== 'tiremileage-20') err.push(`${rel}: Amazon link uses a tag other than tiremileage-20: ${m[1].slice(0, 90)}`);
      if (!/rel="sponsored nofollow noopener"/.test(m[0])) err.push(`${rel}: Amazon link missing rel="sponsored nofollow noopener": ${m[0].slice(0, 90)}`);
      if (!/data-shop="amazon"/.test(m[0])) err.push(`${rel}: Amazon link missing data-shop="amazon": ${m[0].slice(0, 90)}`);
    }
    else if (/^(discounttire\.com|tirerack\.com|simpletire\.com|prioritytire\.com)$/.test(host)) { const bad = [...u.searchParams.keys()].filter((k) => k !== 'q' && k !== 'searchTerm'); if (bad.length) err.push(`${rel}: ${host} link has extra params (${bad.join(',')})`); if (host === 'discounttire.com' && !/data-shop="discount-tire"/.test(m[0])) err.push(`${rel}: Discount Tire link missing data-shop: ${m[0].slice(0, 90)}`); }
    else if (/(anrdoezrs|jdoqocy|tkqlhce|dpbolvw|kqzyfj|awin1|shareasale|linksynergy|go\.skimresources|click\.linksynergy)\./.test(u.hostname)) err.push(`${rel}: unexpected affiliate network link ${u.hostname}`);
  }
  if (!h.includes('As an Amazon Associate I earn from qualifying purchases.')) err.push(`${rel}: missing Amazon Associates disclosure`);
  if (/^tires\/[^/]+\/[^/]+\/index\.html$/.test(rel)) {
    const amz = [...h.matchAll(/href="(https:\/\/www\.amazon\.com\/[^"]*)"/g)]; if (!amz.length) err.push(`${rel}: line page has no Amazon link`);
    if (!/class="buy"[\s\S]*As an Amazon Associate I earn from qualifying purchases\.[\s\S]*<\/section>/.test(h)) err.push(`${rel}: Where-to-buy block lacks Amazon disclosure`);
  }
  // ---- Buy-path UX: every page links to /where-to-buy/, lines have a Shop CTA above "Where to buy", sizes have Shop links ----
  if (!rel.startsWith('404') && !/<nav class="nav"[^>]*>[\s\S]*?href="\/where-to-buy\/"[\s\S]*?<\/nav>/.test(h)) err.push(`${rel}: header nav lacks Where to buy`);
  if (/^tires\/[^/]+\/[^/]+\/index\.html$/.test(rel)) {
    const cta = h.indexOf('class="shop-cta"'), buy = h.indexOf('class="buy"');
    if (cta < 0) err.push(`${rel}: no Shop CTA block`);
    else {
      if (buy >= 0 && cta > buy) err.push(`${rel}: Shop CTA is not above the Where to buy section`);
      const blk = h.slice(cta, h.indexOf('</section>', cta));
      if (!/Search on Amazon/.test(blk) || !/Search at Discount Tire/.test(blk)) err.push(`${rel}: Shop CTA lacks Amazon search button or Discount Tire plain link`);
      if (!/href="https:\/\/www\.amazon\.com\/s\?[^"]*tag=/.test(blk) || !/href="https:\/\/www\.discounttire\.com\/search\?q=/.test(blk)) err.push(`${rel}: Shop CTA links are not real retailer search links`);
      if (!blk.includes('As an Amazon Associate I earn from qualifying purchases.')) err.push(`${rel}: Shop CTA lacks Amazon Associates disclosure`);
      if (/<h2[^>]*>(Key facts|What these grades)/.test(h.slice(0, cta))) err.push(`${rel}: Shop CTA is below the main content (not above the fold)`);
    }
    if (!/class="shopbar"/.test(h)) err.push(`${rel}: no sticky mobile Shop bar`);
    else { const bar = h.slice(h.indexOf('class="shopbar"'), h.indexOf('class="shopbar"') + 1800); if (!/Search on Amazon/.test(bar) || !bar.includes('As an Amazon Associate I earn from qualifying purchases.')) err.push(`${rel}: sticky bar lacks Amazon search button or disclosure`); }
  }
  if (/^sizes\/[^/]+\/index\.html$/.test(rel)) {
    const sh = h.indexOf('class="shop-cta shop-size"');
    if (sh < 0) err.push(`${rel}: size page has no Shop block`);
    else {
      if (sh > h.indexOf('<table')) err.push(`${rel}: Shop block is below the ranking table`);
      const blk = h.slice(sh, h.indexOf('</section>', sh));
      if (!/href="https:\/\/www\.amazon\.com\/s\?k=[^"]*tires[^"]*tag=/.test(blk) || !/href="https:\/\/www\.discounttire\.com\/search\?q=/.test(blk)) err.push(`${rel}: size Shop block lacks Amazon/Discount Tire size search links`);
    }
    const rows = (h.match(/<tr><td class="n c-rank"[^>]*>\d+<\/td>/g) || []).length, shops = (h.match(/data-shop-row/g) || []).length;
    if (!rows || shops < rows) err.push(`${rel}: ranked rows ${rows} but only ${shops} Shop buttons`);
    if (!/class="shopbar"/.test(h)) err.push(`${rel}: size page has no sticky Amazon bar`);
    else { const bar = h.slice(h.indexOf('class="shopbar"'), h.indexOf('class="shopbar"') + 1800); if (!/Search [^<]*on Amazon/.test(bar) || !bar.includes('As an Amazon Associate I earn from qualifying purchases.')) err.push(`${rel}: size sticky bar lacks Amazon search or disclosure`); }
  }
  if (/^sizes\/[^/]+\/meaning\/index\.html$/.test(rel)) {
    const sh = h.indexOf('id="shop-size"'), ans = h.indexOf('class="answer"'), chips = h.indexOf('class="chips"');
    if (sh < 0) err.push(`${rel}: size meaning page has no Shop block`);
    else {
      if (ans >= 0 && sh > ans) err.push(`${rel}: size meaning Shop block is below the answer`);
      if (chips >= 0 && sh > chips) err.push(`${rel}: size meaning Shop block is below the size nav chips`);
    }
  }
  if (/^lookup\/[^/]*mileage-warranty\/index\.html$/.test(rel)) {
    const cta = h.indexOf('class="shop-cta"'), table = h.indexOf('<table');
    if (cta < 0) err.push(`${rel}: warranty page has no Shop CTA`);
    else if (table >= 0 && cta > table) err.push(`${rel}: warranty Shop CTA is below the first table`);
    if (![...h.matchAll(/href="https:\/\/www\.amazon\.com\/[^"]*"/g)].length) err.push(`${rel}: warranty page has no Amazon link`);
  }
  if (rel === 'index.html') {
    if (!/Find tires for your size/.test(h) || !/click through to Amazon or Discount Tire/.test(h) || !/How it works/.test(h)) err.push(`${rel}: home lacks size flow / how-it-works line`);
    if ((h.match(/<li><h3>/g) || []).length < 3) err.push(`${rel}: home lacks 3-step strip`);
    if (!/View &amp; shop/.test(h)) err.push(`${rel}: home tire cards lack View & shop`);
    if (!/data-shop="amazon"/.test(h) || !/Search on Amazon/.test(h)) err.push(`${rel}: home cards lack Search on Amazon`);
  }
  if (rel === 'where-to-buy/index.html') {
    if (!/id="size-lookup"/.test(h)) err.push(`${rel}: no size entry form`);
    for (const k of ['doesn’t sell tires', 'commission', 'DOT']) if (!h.includes(k)) err.push(`${rel}: missing "${k}"`);
  }
  const text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
  if (/\$\d/.test(text.replace(/\$\{[^}]*\}/g, '')) && !/cost-per-mile|calculator/i.test(rel)) { const m = text.match(/.{20}\$\d.{20}/); if (m && !/\$1,?000|\$\d+ price/i.test(m[0])) err.push(`${rel}: possible price string: ${m[0]}`); }
}
// ---- SEO / structure checks ----
const ORIGIN = (fs.readFileSync(path.join(DIST, 'sitemap-pages.xml'), 'utf8').match(/<loc>(https?:\/\/[^/<]+)/) || [])[1] || '';
const linked = new Set(); const pageRel = (f) => '/' + path.relative(DIST, f).replace(/index\.html$/, '');
const sitemapLocs = new Set(); for (const f of files.filter((x) => /sitemap-[a-z]+\.xml$/.test(x))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)) sitemapLocs.add(new URL(m[1]).pathname);
const idx = fs.readFileSync(path.join(DIST, 'sitemap-index.xml'), 'utf8');
for (const n of ['pages', 'guides', 'tags', 'brands', 'tires', 'sizes']) if (!idx.includes(`sitemap-${n}.xml`)) err.push(`sitemap-index missing ${n}`);
for (const l of sitemapLocs) if (!exists(l)) err.push(`sitemap lists missing page ${l}`);
let guideCount = 0, hubCount = 0, thinCount = 0;
for (const f of htmls) {
  const h = fs.readFileSync(f, 'utf8'); const rel = path.relative(DIST, f); const url = pageRel(f);
  for (const m of h.matchAll(/href="(\/[^"#?]*)/g)) if (m[1] !== url) linked.add(m[1]);
  if (rel.startsWith('404')) continue;
  const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((m) => { try { const j = JSON.parse(m[1]); return Array.isArray(j['@graph']) ? j['@graph'] : [j]; } catch { return []; } });
  const types = ld.flatMap((j) => Array.isArray(j['@type']) ? j['@type'] : [j['@type']]);
  const desc = (h.match(/<meta name="description" content="([^"]*)"/) || [])[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  if (!desc || desc.length < 70 || desc.length > 160) err.push(`${rel}: meta description missing or length ${desc ? desc.length : 0} (want 70-160)`);
  const dec = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const title = dec((h.match(/<title>([^<]*)<\/title>/) || [])[1] || ''); if (title.length < 15 || title.length > 60) err.push(`${rel}: title length ${title.length} (want 15-60): ${title}`);
  if ((h.match(/<script type="application\/ld\+json">/g) || []).length !== 1) err.push(`${rel}: expected one JSON-LD @graph`);
  const org = ld.find((j) => j['@type'] === 'Organization' && String(j['@id'] || '').endsWith('#organization'));
  if (!org) err.push(`${rel}: missing Organization #organization`);
  else {
    const logoUrl = typeof org.logo === 'string' ? org.logo : org.logo?.url;
    if (!logoUrl || !/logo-mark\.png$/.test(logoUrl)) err.push(`${rel}: Organization logo missing`);
    if (!Array.isArray(org.sameAs) || org.sameAs.length < 1) err.push(`${rel}: Organization sameAs missing`);
    if (!org.email && !org.contactPoint) err.push(`${rel}: Organization contact missing`);
  }
  const page = ld.find((j) => j['@type'] === 'WebPage');
  if (!page || !/^\d{4}-\d{2}-\d{2}/.test(String(page.dateModified || ''))) err.push(`${rel}: WebPage dateModified missing`);
  else if (!String(page.publisher?.['@id'] || '').endsWith('#organization')) err.push(`${rel}: WebPage publisher is not #organization`);
  if (!/Last updated: <time datetime="\d{4}-\d{2}-\d{2}/.test(h)) err.push(`${rel}: missing visible Last updated time`);
  if (url !== '/' && !types.includes('BreadcrumbList')) err.push(`${rel}: missing BreadcrumbList`);
  if ((h.match(/<h1[ >]/g) || []).length !== 1) err.push(`${rel}: expected exactly one h1`);
  const canon = (h.match(/<link rel="canonical" href="([^"]*)"/) || [])[1]; if (!canon || new URL(canon).pathname !== url) err.push(`${rel}: canonical missing/mismatch (${canon})`);
  for (const k of ['og:title', 'og:description', 'og:url', 'og:image', 'og:site_name']) if (!h.includes(`property="${k}"`)) err.push(`${rel}: missing ${k}`);
  if (!h.includes('name="twitter:card" content="summary_large_image"')) err.push(`${rel}: missing twitter card`);
  const og = (h.match(/property="og:image" content="([^"]*)"/) || [])[1]; if (og) { const op = new URL(og).pathname; if (!exists(op) || !fs.existsSync(path.join(DIST, op))) err.push(`${rel}: og:image file missing ${op}`); }
  if (!/rel="alternate" type="application\/atom\+xml"/.test(h)) err.push(`${rel}: no feed autodiscovery link`);
  const thinNoindex = /<meta name="robots" content="noindex, follow"/.test(h);
  if (thinNoindex) { if (!/^tires\/[^/]+\/[^/]+\/index\.html$/.test(rel)) err.push(`${rel}: noindex,follow outside tire-line pages`); thinCount++; if (sitemapLocs.has(url)) err.push(`${rel}: noindexed thin page is still in a sitemap`); }
  else if (!sitemapLocs.has(url) && url !== '/404') err.push(`${rel}: not in any sitemap`);
  if (rel.startsWith('guides/') && rel !== 'guides/index.html') {
    guideCount++; const faqN = (h.match(/<details open>/g) || []).length;
    if (!types.includes('Article')) err.push(`${rel}: no Article JSON-LD`); if (!types.includes('FAQPage')) err.push(`${rel}: no FAQPage JSON-LD`);
    if (faqN < 3) err.push(`${rel}: <3 FAQ items`);
    const art = ld.find((j) => j['@type'] === 'Article'); if (art && (art.author?.['@type'] !== 'Organization' || !art.dateModified || !art.datePublished)) err.push(`${rel}: Article author/date incomplete`);
    const ext = new Set([...h.matchAll(/<a href="(https?:\/\/[^"]+)" rel="noopener"/g)].map((m) => new URL(m[1]).host)); if (ext.size < 2) err.push(`${rel}: fewer than 2 distinct cited source hosts`);
    if (!/<div class="answer">/.test(h)) err.push(`${rel}: no answer-first box`); if (!/Last updated/.test(h)) err.push(`${rel}: no last-updated date`);
    if (!/href="\/(sizes|tires)\/[^"]+"/.test(h)) err.push(`${rel}: no internal link to a size or line page`);
    if (!/id="src-h"/.test(h)) err.push(`${rel}: no sources section`);
  }
  if (/^(treadwear|type|rim)\/[^/]+\/index\.html$/.test(rel)) {
    hubCount++; const txt = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
    if (txt.length < 2500) err.push(`${rel}: thin hub (${txt.length} chars)`); if ((h.match(/<table/g) || []).length < 3) err.push(`${rel}: hub has <3 tables`);
    for (const k of ['ItemList', 'FAQPage', 'CollectionPage', 'BreadcrumbList']) if (!types.includes(k)) err.push(`${rel}: hub missing ${k} JSON-LD`);
    if (!/class="relblock"/.test(h)) err.push(`${rel}: hub has no guide links block`);
  }
  if (/^tires\/[^/]+\/[^/]+\/index\.html$/.test(rel) && !/class="tagrow"/.test(h)) err.push(`${rel}: line page has no tag chips`);
  if (/^tires\/[^/]+\/[^/]+\/index\.html$/.test(rel) || /^sizes\/[^/]+\/index\.html$/.test(rel) || rel === 'guides/tire-cost-per-mile/index.html') {
    if (!h.includes('Request a rotation/replacement reminder')) err.push(`${rel}: missing reminder form`);
    if (!h.includes('only use your email for this request')) err.push(`${rel}: missing consent sentence`);
    if (!h.includes('action="/api/subscribe"')) err.push(`${rel}: reminder form does not post to /api/subscribe`);
    if (!h.includes('name="hp_field"')) err.push(`${rel}: missing honeypot`);
    const at = h.indexOf('class="remind"');
    const end = at >= 0 ? h.indexOf('</script>', at) : -1;
    const block = at >= 0 ? h.slice(at, end > at ? end : at) : '';
    if (/newsletter|weekly|deal|unsubscribe/i.test(block)) err.push(`${rel}: reminder copy promises a mailing`);
    if (/gmail\.com/i.test(block)) err.push(`${rel}: reminder form has a gmail address`);
    if (/<script[^>]+src="https:\/\/challenges\.cloudflare\.com/.test(h)) err.push(`${rel}: Turnstile script loads before use`);
  }
  if ((rel === 'index.html' || rel === 'about/index.html' || rel === 'privacy/index.html') && h.includes('class="remind"')) err.push(`${rel}: reminder form is outside tire and calculator pages`);
  if (rel === 'data/index.html' && !types.includes('Dataset')) err.push(`${rel}: no Dataset JSON-LD`);
}
for (const f of htmls) { const url = pageRel(f); if (url !== '/' && !url.startsWith('/404') && !linked.has(url)) err.push(`orphan page (no inbound link): ${url}`); }
if (guideCount < 8) err.push(`only ${guideCount} guides built (want 8+)`);
const feed = fs.existsSync(path.join(DIST, 'guides/feed.xml')) ? fs.readFileSync(path.join(DIST, 'guides/feed.xml'), 'utf8') : '';
if ((feed.match(/<entry>/g) || []).length !== guideCount) err.push(`feed entries (${(feed.match(/<entry>/g) || []).length}) != guides (${guideCount})`);
const llms = fs.readFileSync(path.join(DIST, 'llms.txt'), 'utf8'); if (!/\/guides\//.test(llms) || !/\/treadwear\//.test(llms)) err.push('llms.txt missing guides/treadwear links');
if (!/^# .+\n\n> /.test(llms) || !llms.includes('/llms-full.txt')) err.push('llms.txt needs an H1, a > summary, and a link to llms-full.txt');
{ const full = fs.existsSync(path.join(DIST, 'llms-full.txt')) ? fs.readFileSync(path.join(DIST, 'llms-full.txt'), 'utf8') : ''; if (!full.startsWith('# ') || full.length < 4000 || !full.includes('## Sources')) err.push('llms-full.txt missing or not a full-text markdown corpus'); }
{ const robots = fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8'); if (!/Sitemap: /.test(robots)) err.push('robots.txt has no Sitemap line'); if (!robots.includes('/sitemap.xml')) err.push('robots.txt missing /sitemap.xml'); if (!robots.includes('/sitemap-index.xml')) err.push('robots.txt missing /sitemap-index.xml'); for (const bot of ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'Claude-SearchBot', 'Claude-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended']) { if (!new RegExp(`User-agent: ${bot}\\nAllow: /`).test(robots)) err.push(`robots.txt does not allow ${bot}`); } }
{ const a = path.join(DIST, 'sitemap.xml'), b = path.join(DIST, 'sitemap-index.xml'); if (!fs.existsSync(a)) err.push('sitemap.xml missing (conventional URL would 404)'); else if (fs.readFileSync(a, 'utf8') !== fs.readFileSync(b, 'utf8')) err.push('sitemap.xml differs from sitemap-index.xml'); }
if (preview && files.some((f) => /^[A-Za-z0-9-]{8,128}\.txt$/.test(path.basename(f)) && !/robots|llms/.test(f) && path.dirname(f) === DIST)) err.push('IndexNow key file present in a preview build');
if (!preview) {
  const hd = fs.readFileSync(path.join(DIST, '_headers'), 'utf8');
  if (hd.split(/\n\s*\n/).some((b) => b.startsWith('/*') && /X-Robots-Tag/.test(b))) err.push('launch _headers has a global X-Robots-Tag');
  if (!/https:\/\/:project\.pages\.dev\/\*\s*\n\s+X-Robots-Tag: noindex/.test(hd)) err.push('launch _headers missing pages.dev noindex rule');
  for (const f of htmls) { const h = fs.readFileSync(f, 'utf8'); const rel = path.relative(DIST, f); if (/name="robots" content="noindex/.test(h) && !/content="noindex, follow"/.test(h) && !rel.startsWith('404') && !/^sitemap\/index/.test(rel)) err.push(`${rel}: noindex in launch build`); }
  if (!/^https:\/\/tiremileage\.com$/.test(ORIGIN)) err.push(`launch origin is ${ORIGIN}, expected https://tiremileage.com`);
  for (const f of ['robots.txt', 'llms.txt', 'sitemap.xml', 'sitemap-index.xml', ...files.filter((x) => /sitemap-[a-z]+\.xml$/.test(x)).map((x) => path.relative(DIST, x)), 'guides/feed.xml']) { const t = fs.readFileSync(path.join(DIST, f), 'utf8'); if (/pages\.dev|localhost/.test(t)) err.push(`${f}: references pages.dev/localhost`); }
  for (const f of htmls) { const h = fs.readFileSync(f, 'utf8'); if (/pages\.dev/.test(h)) err.push(`${path.relative(DIST, f)}: references pages.dev`); }
  const keyFiles = files.filter((x) => path.dirname(x) === DIST && /^[a-f0-9]{32}\.txt$/.test(path.basename(x))); if (keyFiles.length !== 1) err.push('IndexNow key file missing in launch build');
  else if (fs.readFileSync(keyFiles[0], 'utf8').trim() !== path.basename(keyFiles[0], '.txt')) err.push('IndexNow key file content mismatch');
}
{ const ll = fs.existsSync(path.join(DIST, 'llms.txt')) ? fs.readFileSync(path.join(DIST, 'llms.txt'), 'utf8') : ''; if (!ll.includes('/where-to-buy/')) err.push('llms.txt lacks /where-to-buy/'); }
{ const sp = fs.readFileSync(path.join(DIST, 'sitemap-pages.xml'), 'utf8'); if (!sp.includes('/where-to-buy/')) err.push('sitemap-pages lacks /where-to-buy/'); }
// ---- Legal pages (privacy, terms, affiliate disclosure, disclaimer; contact only when CONTACT_EMAIL is set) ----
{ const rd = (f) => fs.existsSync(path.join(DIST, f)) ? fs.readFileSync(path.join(DIST, f), 'utf8') : '';
  const contactRaw = (process.env.CONTACT_EMAIL !== undefined ? process.env.CONTACT_EMAIL : 'contact@tiremileage.com').trim(); // must mirror src/lib/site.ts
  const contactOn = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(contactRaw) ? contactRaw : '';
  const ga = ((r) => /^G-[A-Z0-9]{4,20}$/.test(r) ? r : '')((process.env.GA4_ID !== undefined ? process.env.GA4_ID : 'G-B5K5T7CP0E').trim()) /* must mirror src/lib/site.ts */;
  const legal = ['/privacy/', '/terms/', '/affiliate-disclosure/', '/disclaimer/', ...(contactOn ? ['/contact/'] : [])];
  const spages = rd('sitemap-pages.xml'), sitemapHtml = rd('sitemap/index.html');
  for (const u of legal) {
    if (!rd(u.slice(1) + 'index.html')) err.push(`legal page missing: ${u}`);
    if (!spages.includes(`${u}</loc>`)) err.push(`sitemap-pages lacks ${u}`);
    if (!llms.includes(u)) err.push(`llms.txt lacks ${u}`);
    if (!sitemapHtml.includes(`href="${u}"`)) err.push(`HTML sitemap lacks ${u}`);
    for (const f of htmls) if (!new RegExp(`<nav class="legal-links"[^>]*>[\\s\\S]*?href="${u}"[\\s\\S]*?</nav>`).test(fs.readFileSync(f, 'utf8'))) err.push(`${path.relative(DIST, f)}: footer lacks link to ${u}`);
  }
  // Contact gate: with CONTACT_EMAIL empty there is no /contact/ page and no link, sitemap or llms.txt entry anywhere.
  const hasContactPage = fs.existsSync(path.join(DIST, 'contact'));
  if (!contactOn) {
    if (hasContactPage) err.push('/contact/ was generated although CONTACT_EMAIL is empty');
    if (spages.includes('/contact/') || llms.includes('/contact/') || sitemapHtml.includes('/contact/')) err.push('/contact/ listed in a sitemap/llms.txt although CONTACT_EMAIL is empty');
    for (const f of htmls) if (/href="\/contact\/?"/.test(fs.readFileSync(f, 'utf8'))) err.push(`${path.relative(DIST, f)}: links /contact/ although CONTACT_EMAIL is empty`);
    const ab = rd('about/index.html'); if (!ab.includes('has not been set up yet')) err.push('about page lost its "contact not set up yet" wording');
  } else {
    const cp = rd('contact/index.html'); if (!cp) err.push('CONTACT_EMAIL set but /contact/ missing');
    else { const cpVisible = cp.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''); if (cpVisible.includes(contactOn) || /href="mailto:/i.test(cpVisible)) err.push('contact page exposes the email in plain HTML'); if (!/data-r="/.test(cp)) err.push('contact page lacks obfuscated address'); for (const k of ['Corrections', 'Data issues', 'Affiliate']) if (!cp.includes(k)) err.push(`contact page missing "${k}"`); }
    if (contactOn !== 'contact@tiremileage.com' && !process.env.ALLOW_OTHER_CONTACT) console.log(`note: CONTACT_EMAIL is ${contactOn}, not the production default`);
    if (/has not been set up yet/.test(rd('about/index.html'))) err.push('about page still says contact is not set up although CONTACT_EMAIL is set');
  }
  // Privacy: states what is true today; GA4 text only when GA4_ID is set.
  const pv = rd('privacy/index.html');
  for (const k of ['Cloudflare Web Analytics', 'Amazon', 'tiremileage-20', 'Discount Tire', 'no accounts', 'Last revised', 'only use your email for this request', 'do not sell', 'rotation/replacement reminder']) if (pv && !pv.includes(k)) err.push(`privacy page missing "${k}"`);
  if (contactOn && pv && !pv.includes(contactOn)) err.push('privacy page missing the contact address for deletion');
  if (pv && /gmail\.com/i.test(pv)) err.push('privacy page contains a gmail address');
  if (pv && /newsletter|weekly deal/i.test(pv)) err.push('privacy page promises a mailing');
  const GA_TEXT = /Google Analytics|GA4|gtag|googletagmanager|\b_ga\b|Global Privacy Control|Do Not Track/i;
  if (!ga && GA_TEXT.test(pv)) err.push(`privacy page contains GA text although GA4_ID is empty: ${(pv.match(GA_TEXT) || [])[0]}`);
  if (ga) for (const k of ['Google Analytics 4', 'Global Privacy Control', '_ga', 'opt']) if (!pv.includes(k)) err.push(`GA4 enabled but privacy page missing "${k}"`);
  // Terms / disclaimer / affiliate disclosure content.
  const tm = rd('terms/index.html'); for (const k of ['at your own risk', 'No warranty', 'Limitation of liability', 'Governing law', 'id="data-accuracy"', 'Intellectual property', 'Third-party links']) if (tm && !tm.includes(k)) err.push(`terms page missing "${k}"`);
  const ds = rd('disclaimer/index.html'); for (const k of ['not safety advice', 'only comparable within the same maker', 'placard', 'sidewall', 'estimate', 'tire makers']) if (ds && !ds.includes(k)) err.push(`disclaimer page missing "${k}"`);
  for (const [n, h] of [['terms', tm], ['disclaimer', ds]]) if (h && !h.includes('only comparable within the same maker')) err.push(`${n} lacks the data-accuracy list`);
  const af = rd('affiliate-disclosure/index.html'); for (const k of ['As an Amazon Associate I earn from qualifying purchases.', 'Discount Tire', 'rankings', 'cost-per-mile', 'may not show the exact tire']) if (af && !af.toLowerCase().includes(k.toLowerCase())) err.push(`affiliate-disclosure page missing "${k}"`);
  // Footer: one-line data-disclaimer pointer on every page; short disclosures link to the full affiliate disclosure.
  for (const f of htmls) { const h = fs.readFileSync(f, 'utf8'); const rel = path.relative(DIST, f);
    if (!h.includes('not safety advice (<a href="/disclaimer/">disclaimer</a>)')) err.push(`${rel}: footer lacks disclaimer pointer`);
    if (!/class="fine disc"[\s\S]*?href="\/affiliate-disclosure\/"/.test(h)) err.push(`${rel}: disclosure strip lacks affiliate-disclosure link`); }
  console.log(`Legal pages: ${legal.join(' ')}; contact ${contactOn ? 'ENABLED' : 'off (not generated)'}`); }
// ---- GA4 (see src/layouts/Base.astro): inert when GA4_ID is empty; when set, an inline loader on every page, never a render-blocking <script src> ----
{ const ga = ((r) => /^G-[A-Z0-9]{4,20}$/.test(r) ? r : '')((process.env.GA4_ID !== undefined ? process.env.GA4_ID : 'G-B5K5T7CP0E').trim()) /* must mirror src/lib/site.ts */;
  for (const f of htmls) { const h = fs.readFileSync(f, 'utf8'); const rel = path.relative(DIST, f);
    if (/<script[^>]+src="[^"]*(googletagmanager|google-analytics)/.test(h)) err.push(`${rel}: render-blocking/static Google script tag`);
    if (!ga) { if (/googletagmanager|google-analytics|gtag\(/.test(h)) err.push(`${rel}: GA4 code present but GA4_ID is empty`); }
    else if (!h.includes('googletagmanager.com/gtag/js') || !h.includes(ga) || !h.includes('globalPrivacyControl') || !h.includes("'load'")) err.push(`${rel}: GA4_ID set but loader missing/incomplete`); }
  const shopJs = files.filter((x) => x.endsWith('.js')).map((x) => fs.readFileSync(x, 'utf8')).join('\n') + htmls.map((x) => fs.readFileSync(x, 'utf8')).join('\n');
  const shopSrc = fs.readFileSync('src/scripts/site.ts', 'utf8');
  if (!shopJs.includes('affiliate_shop_click')) err.push('built JS lacks affiliate_shop_click tracking');
  if (!shopSrc.includes("typeof gtag === 'function'") || !shopSrc.includes("gtag('event', 'affiliate_shop_click'")) err.push('site.ts lacks gtag affiliate_shop_click tracking guarded by typeof gtag');
  console.log(`GA4 mode: ${ga ? 'ENABLED (' + ga + ')' : 'off (inert)'}`); }
// ---- Nov 10 2026 audit guards ----
{ const SELF = /doesn’t sell tires|don’t sell tires|do not sell tires|does not sell tires|sells nothing/gi;
  const selfOk = new Set(['about/index.html', 'where-to-buy/index.html', 'affiliate-disclosure/index.html']);
  for (const f of htmls) { const h = fs.readFileSync(f, 'utf8'); const rel = path.relative(DIST, f);
    const vis = h.slice(Math.max(0, h.indexOf('<body'))).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
    if (/Quick answer:/.test(vis)) err.push(`${rel}: "Quick answer:" label is back`);
    const h1 = vis.search(/<h1[ >]/), d = vis.indexOf('class="fine disc"');
    if (h1 >= 0 && d >= 0 && d < h1) err.push(`${rel}: disclosure appears before the h1`);
    if (h1 >= 0 && vis.slice(0, h1).includes('As an Amazon Associate')) err.push(`${rel}: affiliate disclosure text before the h1`);
    const n = (vis.match(SELF) || []).length; if (n > (selfOk.has(rel) ? 2 : 1)) err.push(`${rel}: "doesn't sell tires" self-description ${n}x`);
    if (/href="\/sizes\/[^"/]+\/cost-per-mile\/?"/.test(h)) err.push(`${rel}: links a retired /sizes/<size>/cost-per-mile/ URL`); }
  const calc = fs.existsSync(path.join(DIST, 'tools/cost-per-mile/index.html')) ? fs.readFileSync(path.join(DIST, 'tools/cost-per-mile/index.html'), 'utf8') : '';
  if (!calc || !/id="cpm-size"/.test(calc) || !/id="cpm-price"/.test(calc) || !/id="cpm-miles"/.test(calc)) err.push('cost-per-mile calculator missing or lacks size/price/miles inputs');
  if (fs.existsSync(path.join(DIST, 'sizes')) && fs.readdirSync(path.join(DIST, 'sizes')).some((k) => fs.existsSync(path.join(DIST, 'sizes', k, 'cost-per-mile')))) err.push('a retired /sizes/<size>/cost-per-mile/ page was built');
  const rd = fs.existsSync(path.join(DIST, '_redirects')) ? fs.readFileSync(path.join(DIST, '_redirects'), 'utf8') : '';
  if (!/^\/sizes\/:size\/cost-per-mile\/ \/tools\/cost-per-mile\/\?size=:size 301$/m.test(rd)) err.push('_redirects lacks the cost-per-mile 301 rule');
  if (thinCount > 25) err.push(`${thinCount} thin noindex line pages (cap 25): check src/lib/thin.ts`);
  for (const f of htmls.filter((x) => /lookup\/[^/]+-(tire-rebate-november-2026|black-friday-2026-tire-rebate|cyber-monday-2026-tire-rebate)\/index\.html$/.test(x))) { const h = fs.readFileSync(f, 'utf8'); if (!/id="rebate-ended"[^>]*data-ends="\d{4}-\d{2}-\d{2}"/.test(h) || !h.includes('This rebate has ended.')) err.push(`${path.relative(DIST, f)}: rebate page lacks dated expiry notice`); }
  console.log(`Audit: ${thinCount} thin line pages noindexed; calculator ${calc ? 'ok' : 'MISSING'}`); }
console.log(`${guideCount} guides, ${hubCount} hub pages, ${sitemapLocs.size} sitemap URLs`);
for (const [t, p] of titles) if (p.length > 1) err.push(`duplicate title "${t}": ${p.join(', ')}`);
if (preview) { const hd = fs.readFileSync(path.join(DIST, '_headers'), 'utf8'); if (!/X-Robots-Tag: noindex/i.test(hd)) err.push('_headers missing X-Robots-Tag noindex'); }
console.log(`${htmls.length} html pages checked; ${err.length} problem(s)`); err.slice(0, 40).forEach((e) => console.log(' -', e)); process.exit(err.length ? 1 : 0);

