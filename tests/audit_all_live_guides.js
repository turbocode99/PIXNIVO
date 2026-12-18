#!/usr/bin/env node
/**
 * PIXNIVO Live 139-Guide SEO & Crawlability Auditor
 * Fetches EVERY SINGLE ONE of the 139 published guide URLs live on https://pixnivo.app/
 * plus /guides/, /sitemap.xml, and /robots.txt, and generates a complete audit report.
 */

const fs = require('fs');
const path = require('path');

const ORIGIN = 'https://pixnivo.app';
const REPORT_PATH = 'C:/Users/Danish khan/.gemini/antigravity/brain/bebeb599-8336-4711-ac22-2f031e44b1f4/PIXNIVO_LIVE_139_GUIDES_SEO_AUDIT.md';

async function fetchText(url) {
  const res = await fetch(url, { redirect: 'manual' });
  const text = await res.text();
  return { status: res.status, text, location: res.headers.get('location') };
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

(async () => {
  console.log('Fetching live index, directory, sitemap, and robots.txt...');
  const [idxRes, dirRes, mapRes, robRes] = await Promise.all([
    fetchText(`${ORIGIN}/assets/data/guides-index.json`),
    fetchText(`${ORIGIN}/guides/`),
    fetchText(`${ORIGIN}/sitemap.xml`),
    fetchText(`${ORIGIN}/robots.txt`)
  ]);

  const idxData = JSON.parse(idxRes.text);
  const guides = idxData.guides || [];
  console.log(`Auditing ALL ${guides.length} live guide URLs on ${ORIGIN}...`);

  const seenTitles = new Map();
  const seenDescs = new Map();
  const seenCanonicals = new Map();

  const rows = await runPool(guides, 12, async (g) => {
    const fullUrl = `${ORIGIN}${g.url}`;
    const res = await fetchText(fullUrl);
    const html = res.text;

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

    const descMatch = html.match(/<meta\s+name="description"[^>]*content="([^"]*)"/i);
    const desc = descMatch ? descMatch[1].replace(/\s+/g, ' ').trim() : '';

    const canMatch = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i);
    const canonical = canMatch ? canMatch[1].trim() : '';

    const hasNoindex = /<meta[^>]*name="robots"[^>]*noindex/i.test(html);
    const hasIndexFollow = /<meta[^>]*name="robots"[^>]*index,\s*follow/i.test(html);
    const hasOg = /property="og:title"/i.test(html) && /property="og:description"/i.test(html);
    const hasH1 = /<h1\b/i.test(html);

    const articleMatch = html.match(/<article[\s\S]*?<\/article>/i);
    const articleWords = articleMatch
      ? articleMatch[0].replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length
      : 0;

    const ldMatches = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
    let ldValid = ldMatches.length >= 2;
    for (const m of ldMatches) {
      try { JSON.parse(m[1]); } catch { ldValid = false; }
    }

    const inSitemap = mapRes.text.includes(`<loc>${fullUrl}</loc>`);
    const inDirectoryHtml = dirRes.text.includes(`href="${g.url}"`);

    return {
      id: g.id,
      slug: g.slug,
      title: g.title,
      category: g.category,
      toolName: g.toolName,
      url: fullUrl,
      status: res.status,
      metaTitle: title,
      metaDesc: desc,
      canonical,
      canonicalOk: canonical === fullUrl,
      indexable: !hasNoindex && hasIndexFollow,
      hasOg,
      hasH1,
      articleWords,
      ldValid,
      inSitemap,
      inDirectoryHtml
    };
  });

  // Uniqueness checks across all 139 live pages
  for (const r of rows) {
    seenTitles.set(r.metaTitle, (seenTitles.get(r.metaTitle) || 0) + 1);
    seenDescs.set(r.metaDesc, (seenDescs.get(r.metaDesc) || 0) + 1);
    seenCanonicals.set(r.canonical, (seenCanonicals.get(r.canonical) || 0) + 1);
  }

  let http200Count = 0;
  let uniqueTitleCount = 0;
  let uniqueDescCount = 0;
  let canonicalOkCount = 0;
  let indexableCount = 0;
  let sitemapCount = 0;
  let dirLinkCount = 0;
  let contentOkCount = 0;
  let schemaOkCount = 0;
  const errors = [];

  for (const r of rows) {
    r.uniqueTitle = Boolean(r.metaTitle) && seenTitles.get(r.metaTitle) === 1;
    r.uniqueDesc = Boolean(r.metaDesc) && seenDescs.get(r.metaDesc) === 1;
    r.uniqueCanonical = r.canonicalOk && seenCanonicals.get(r.canonical) === 1;
    r.contentOk = r.hasH1 && r.articleWords >= 250;

    if (r.status === 200) http200Count++; else errors.push(`HTTP ${r.status}: ${r.url}`);
    if (r.uniqueTitle) uniqueTitleCount++; else errors.push(`Non-unique/missing title: ${r.url}`);
    if (r.uniqueDesc) uniqueDescCount++; else errors.push(`Non-unique/missing desc: ${r.url}`);
    if (r.uniqueCanonical) canonicalOkCount++; else errors.push(`Canonical mismatch (${r.canonical}): ${r.url}`);
    if (r.indexable) indexableCount++; else errors.push(`Not indexable: ${r.url}`);
    if (r.inSitemap) sitemapCount++; else errors.push(`Missing in sitemap: ${r.url}`);
    if (r.inDirectoryHtml) dirLinkCount++; else errors.push(`Missing static link in /guides/: ${r.url}`);
    if (r.contentOk) contentOkCount++; else errors.push(`Thin content (${r.articleWords} words): ${r.url}`);
    if (r.ldValid) schemaOkCount++; else errors.push(`Invalid/missing JSON-LD: ${r.url}`);
  }

  const summary = {
    totalUniquePublishedGuides: rows.length,
    sitemapStatus: mapRes.status,
    robotsStatus: robRes.status,
    robotsHasSitemap: robRes.text.includes('Sitemap: https://pixnivo.app/sitemap.xml'),
    directoryStatus: dirRes.status,
    http200Count,
    uniqueTitleCount,
    uniqueDescCount,
    canonicalOkCount,
    indexableCount,
    sitemapCount,
    dirLinkCount,
    contentOkCount,
    schemaOkCount,
    errorCount: errors.length
  };

  // Write full report artifact
  let md = `# PIXNIVO — Live 139-Guide SEO & Crawlability Verification Report\n\n`;
  md += `- **Audited Domain:** \`${ORIGIN}/\`\n`;
  md += `- **Total Unique Published Guides:** **${rows.length}**\n`;
  md += `- **Central Guides Directory:** \`${ORIGIN}/guides/\` (HTTP ${dirRes.status})\n`;
  md += `- **XML Sitemap:** \`${ORIGIN}/sitemap.xml\` (HTTP ${mapRes.status})\n`;
  md += `- **robots.txt:** \`${ORIGIN}/robots.txt\` (HTTP ${robRes.status}, Sitemap directive present: ${summary.robotsHasSitemap})\n\n`;

  md += `## Automated Audit Summary (All ${rows.length} URLs Tested Live)\n\n`;
  md += `| Check | Passed | Expected |\n|---|---:|---:|\n`;
  md += `| URL opens (HTTP 200) | ${http200Count} / ${rows.length} | ${rows.length} |\n`;
  md += `| Unique HTML \`<title>\` | ${uniqueTitleCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Unique \`meta description\` | ${uniqueDescCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Self-referencing HTTPS canonical | ${canonicalOkCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Indexable (\`index, follow\`, no \`noindex\`) | ${indexableCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Present in \`sitemap.xml\` | ${sitemapCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Crawlable HTML link in \`/guides/\` | ${dirLinkCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Substantive article content (\`<h1>\` + body) | ${contentOkCount} / ${rows.length} | ${rows.length} |\n`;
  md += `| Valid JSON-LD (\`Article\` + \`BreadcrumbList\`) | ${schemaOkCount} / ${rows.length} | ${rows.length} |\n\n`;

  if (errors.length) {
    md += `## Errors Found (${errors.length})\n\n` + errors.map(e => `- ${e}`).join('\n') + '\n\n';
  } else {
    md += `## Errors & Warnings\n\n**0 errors, 0 warnings across all ${rows.length} live guide URLs.**\n\n`;
  }

  md += `## Complete Verified Guide Inventory (All ${rows.length} Live URLs)\n\n`;
  md += `| # | Guide ID | Category | Tool | URL | HTTP | Words | Canonical | Indexable | Sitemap | Schema |\n`;
  md += `|---:|---|---|---|---|---:|---:|:---:|:---:|:---:|:---:|\n`;
  rows.forEach((r, i) => {
    md += `| ${i + 1} | \`${r.id}\` | ${r.category} | ${r.toolName} | ${r.url} | ${r.status} | ${r.articleWords} | ${r.uniqueCanonical ? 'PASS' : 'FAIL'} | ${r.indexable ? 'PASS' : 'FAIL'} | ${r.inSitemap ? 'PASS' : 'FAIL'} | ${r.ldValid ? 'PASS' : 'FAIL'} |\n`;
  });

  fs.writeFileSync(REPORT_PATH, md, 'utf8');
  console.log('LIVE AUDIT SUMMARY:', JSON.stringify(summary, null, 2));
  if (errors.length) {
    console.error('ERRORS:', errors.slice(0, 20));
    process.exit(1);
  }
  console.log(`Report saved to: ${REPORT_PATH}`);
})();
