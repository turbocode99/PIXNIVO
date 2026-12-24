const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function collectHtmlFiles() {
  const files = [];
  for (const f of fs.readdirSync(ROOT)) {
    if (f.endsWith('.html') && f !== 'admin.html' && f !== 'post.html') {
      files.push(path.join(ROOT, f));
    }
  }
  const guidesDir = path.join(ROOT, 'guides');
  if (fs.existsSync(guidesDir)) {
    if (fs.existsSync(path.join(guidesDir, 'index.html'))) {
      files.push(path.join(guidesDir, 'index.html'));
    }
    for (const d of fs.readdirSync(guidesDir)) {
      const idx = path.join(guidesDir, d, 'index.html');
      if (fs.existsSync(idx)) files.push(idx);
    }
  }
  const toolsDir = path.join(ROOT, 'tools');
  if (fs.existsSync(toolsDir)) {
    for (const d of fs.readdirSync(toolsDir)) {
      const idx = path.join(toolsDir, d, 'index.html');
      if (fs.existsSync(idx)) files.push(idx);
    }
  }
  return files;
}

function resolveInternalHref(href) {
  if (!href || !href.startsWith('/') || href.startsWith('//')) return true;
  const clean = href.split('#')[0].split('?')[0];
  if (clean === '/' || clean === '') return fs.existsSync(path.join(ROOT, 'index.html'));
  // Check exact file, directory index.html, or clean .html route
  const rel = clean.replace(/^\/+/, '').replace(/\/+$/, '');
  if (fs.existsSync(path.join(ROOT, rel)) && fs.statSync(path.join(ROOT, rel)).isFile()) return true;
  if (fs.existsSync(path.join(ROOT, rel, 'index.html'))) return true;
  if (fs.existsSync(path.join(ROOT, rel + '.html'))) return true;
  // Known aliases in _redirects / nginx
  if (['photo-studio', 'ocr'].includes(rel)) return true;
  return false;
}

const files = collectHtmlFiles();
const issues = [];
const titles = new Map();
const descs = new Map();
const canonicals = new Map();
let jsonLdCount = 0;
let internalLinksChecked = 0;
let assetsChecked = 0;

for (const fp of files) {
  const rel = path.relative(ROOT, fp).replace(/\\/g, '/');
  const html = fs.readFileSync(fp, 'utf8');

  // 1. Mojibake UTF-8 corruption check
  const moji = html.match(/â€”|â€“|â†’|Ã—|Â·|â€œ|â€|â€™/);
  if (moji) {
    issues.push({ sev: 'HIGH', file: rel, issue: `UTF-8 mojibake detected: "${moji[0]}"` });
  }

  // 2. Title, Meta Description, Canonical, H1
  const tMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = tMatch ? tMatch[1].trim() : '';
  if (!title) issues.push({ sev: 'HIGH', file: rel, issue: 'Missing <title>' });
  else {
    if (title.length > 65 || title.length < 15) {
      issues.push({ sev: 'MEDIUM', file: rel, issue: `Title length ${title.length} chars: "${title}"` });
    }
    if (titles.has(title)) {
      issues.push({ sev: 'HIGH', file: rel, issue: `Duplicate <title> with ${titles.get(title)}` });
    } else titles.set(title, rel);
  }

  const dMatch = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i);
  const desc = dMatch ? dMatch[1].trim() : '';
  if (!desc) issues.push({ sev: 'HIGH', file: rel, issue: 'Missing meta description' });
  else {
    if (desc.length > 160 || desc.length < 95) {
      issues.push({ sev: 'MEDIUM', file: rel, issue: `Meta description length ${desc.length} chars` });
    }
    if (descs.has(desc)) {
      issues.push({ sev: 'HIGH', file: rel, issue: `Duplicate meta description with ${descs.get(desc)}` });
    } else descs.set(desc, rel);
  }

  const cMatch = html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']*)["']/i);
  const canonical = cMatch ? cMatch[1].trim() : '';
  if (!canonical || !canonical.startsWith('https://pixnivo.app/')) {
    issues.push({ sev: 'HIGH', file: rel, issue: `Missing or invalid canonical: "${canonical}"` });
  } else {
    // barcode-tools intentionally canonicalizes or has own canonical; flag accidental collisions
    if (canonicals.has(canonical)) {
      issues.push({ sev: 'MEDIUM', file: rel, issue: `Duplicate canonical (${canonical}) with ${canonicals.get(canonical)}` });
    } else canonicals.set(canonical, rel);
  }

  // 3. JSON-LD validation
  for (const m of html.matchAll(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    jsonLdCount++;
    try {
      JSON.parse(m[1]);
    } catch (e) {
      issues.push({ sev: 'CRITICAL', file: rel, issue: `Invalid JSON-LD: ${e.message}` });
    }
  }

  // 4. Internal links check
  for (const m of html.matchAll(/<a\s+[^>]*href=["'](\/[^"']*)["']/gi)) {
    internalLinksChecked++;
    const href = m[1];
    if (!resolveInternalHref(href)) {
      issues.push({ sev: 'HIGH', file: rel, issue: `Broken internal link: ${href}` });
    }
  }

  // 5. Local JS/CSS asset check
  for (const m of html.matchAll(/(?:src|href)=["'](\/assets\/[^"'?]+)/gi)) {
    assetsChecked++;
    const assetRel = m[1].replace(/^\/+/, '');
    if (!fs.existsSync(path.join(ROOT, assetRel))) {
      issues.push({ sev: 'CRITICAL', file: rel, issue: `Missing local asset: ${m[1]}` });
    }
  }

  // 6. Microsoft Clarity presence check
  if (!html.includes('zuhd9dakmu')) {
    issues.push({ sev: 'LOW', file: rel, issue: 'Missing Microsoft Clarity snippet' });
  }
}

// 7. Sitemap validation
const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m => m[1]);
const locSet = new Set();
for (const loc of locs) {
  if (locSet.has(loc)) issues.push({ sev: 'HIGH', file: 'sitemap.xml', issue: `Duplicate sitemap URL: ${loc}` });
  locSet.add(loc);
  const p = loc.replace(/^https:\/\/pixnivo\.app/, '') || '/';
  if (!resolveInternalHref(p)) {
    issues.push({ sev: 'CRITICAL', file: 'sitemap.xml', issue: `Dead URL in sitemap.xml: ${loc}` });
  }
}

console.log(`AUDITED: ${files.length} HTML pages | ${jsonLdCount} JSON-LD blocks | ${internalLinksChecked} internal links | ${assetsChecked} local assets | ${locs.length} sitemap URLs`);
console.log(`TOTAL ISSUES: ${issues.length}`);
for (const it of issues) {
  console.log(`[${it.sev}] ${it.file} — ${it.issue}`);
}
if (issues.some(i => i.sev === 'CRITICAL' || i.sev === 'HIGH')) process.exit(1);
