const fs = require('fs');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const INDEX_JSON = path.join(ROOT, 'assets', 'data', 'guides-index.json');
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');

const data = JSON.parse(fs.readFileSync(INDEX_JSON, 'utf8'));
const sitemap = fs.readFileSync(SITEMAP_PATH, 'utf8');

let failures = [];
const seenUrls = new Set();

console.log(`=== 1. UNIFIED REGISTRY & STATIC SEO VERIFICATION (${data.guides.length} GUIDES) ===`);

if (data.totalGuides !== data.guides.length) {
  failures.push(`totalGuides (${data.totalGuides}) != guides.length (${data.guides.length})`);
}

for (const g of data.guides) {
  const normUrl = g.url.replace(/\/+$/, '').toLowerCase();
  if (seenUrls.has(normUrl)) failures.push(`Duplicate guide URL in central index: ${g.url}`);
  seenUrls.add(normUrl);

  const htmlPath = g.isLegacyRoot
    ? path.join(ROOT, `${g.slug}.html`)
    : path.join(ROOT, 'guides', g.slug, 'index.html');

  if (!fs.existsSync(htmlPath)) {
    failures.push(`Missing HTML file for ${g.url}: ${htmlPath}`);
    continue;
  }
  const html = fs.readFileSync(htmlPath, 'utf8');
  if (/noindex/i.test(html)) failures.push(`Accidental noindex in ${g.url}`);

  const canMatch = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i);
  if (!canMatch) {
    failures.push(`Missing canonical in ${g.url}`);
  } else {
    const can = canMatch[1];
    if (!can.startsWith('https://pixnivo.app/')) failures.push(`Non-HTTPS canonical: ${can}`);
    if (!sitemap.includes(`<loc>${can}</loc>`)) failures.push(`Missing in sitemap.xml: ${can}`);
  }

  const ldBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  if (ldBlocks.length < 1) {
    failures.push(`Missing JSON-LD in ${g.url}`);
  } else {
    for (const m of ldBlocks) {
      try { JSON.parse(m[1]); } catch (e) { failures.push(`Invalid JSON-LD in ${g.url}: ${e.message}`); }
    }
  }
}

console.log(`Unique guides verified: ${seenUrls.size}. Static failures: ${failures.length}`);

// 2. Live Puppeteer E2E Verification (Homepage, Directory, Desktop/Tablet/Mobile, Tool Widgets)
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  let filePath = path.join(ROOT, urlPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  } else if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
    filePath = filePath + '.html';
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

(async () => {
  await new Promise(resolve => server.listen(4298, resolve));
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();

  try {
    // Test 1: Homepage has EXACTLY ONE unified Guides section & dynamic 139 count
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:4298/', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 200));
    const homeCheck = await page.evaluate(() => ({
      guidesSectionsCount: document.querySelectorAll('.guides-section').length,
      separateWidgetsCount: document.querySelectorAll('[data-guides-widget]').length,
      browseCtaText: document.querySelector('.guides-section .center-cta a')?.textContent?.trim(),
      browseCtaHref: document.querySelector('.guides-section .center-cta a')?.getAttribute('href'),
      cardCount: document.querySelectorAll('.guides-section .guide-card').length
    }));
    if (homeCheck.guidesSectionsCount !== 1) failures.push(`Homepage should have 1 guides section, found ${homeCheck.guidesSectionsCount}`);
    if (homeCheck.separateWidgetsCount !== 0) failures.push(`Homepage still has separate guides widget (${homeCheck.separateWidgetsCount})`);
    if (!homeCheck.browseCtaText.includes(String(data.totalGuides))) failures.push(`Homepage CTA missing dynamic count ${data.totalGuides}: "${homeCheck.browseCtaText}"`);
    if (homeCheck.browseCtaHref !== '/guides/') failures.push(`Homepage CTA href should be /guides/, got ${homeCheck.browseCtaHref}`);

    // Test 2: Central Guides Directory (/guides/) — Desktop, Tablet, Mobile
    await page.goto('http://localhost:4298/guides/', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 200));
    const dirSummary = await page.evaluate(() => ({
      countText: document.getElementById('resultCount')?.textContent?.trim(),
      initialCards: document.querySelectorAll('#guidesGrid .guide-card').length,
      hasReadGuideLinks: document.querySelector('#guidesGrid .guide-card .meta')?.textContent?.includes('Read guide')
    }));
    if (!dirSummary.countText.includes(String(data.totalGuides))) failures.push(`Directory count missing ${data.totalGuides}: ${dirSummary.countText}`);
    if (!dirSummary.hasReadGuideLinks) failures.push('Directory cards missing "Read guide" link label');

    // Search for one of the 13 legacy guides ("WhatsApp") to confirm merged into central directory
    await page.type('#guideSearchInput', 'WhatsApp');
    await new Promise(r => setTimeout(r, 200));
    const whatsappMatches = await page.$$eval('#guidesGrid .guide-card', els => els.map(e => e.getAttribute('href')));
    if (!whatsappMatches.includes('/compress-images-for-whatsapp')) {
      failures.push(`Legacy guide /compress-images-for-whatsapp not found in central directory search: ${JSON.stringify(whatsappMatches)}`);
    }

    // Check Tablet (768x1024) and Mobile (390x844) overflow on /guides/
    for (const vp of [{ name: 'tablet', width: 768, height: 1024 }, { name: 'mobile', width: 390, height: 844 }]) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await new Promise(r => setTimeout(r, 150));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      if (overflow) failures.push(`Horizontal overflow on /guides/ (${vp.name})`);
    }

    // Test 3: PDF Tool page unified widget
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:4298/pdf-tools#merge', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 250));
    const pdfWidget = await page.evaluate(() => ({
      heading: document.querySelector('[data-guides-widget] h2')?.textContent?.trim(),
      cards: document.querySelectorAll('[data-guides-widget] .guide-card').length,
      cta: document.querySelector('[data-guides-widget] .center-cta a')?.textContent?.trim()
    }));
    if (pdfWidget.cards < 5) failures.push(`Expected >=5 Merge PDF guide cards on /pdf-tools#merge, got ${pdfWidget.cards}`);
    if (!pdfWidget.cta.includes(String(data.totalGuides))) failures.push(`PDF widget CTA missing ${data.totalGuides}: ${pdfWidget.cta}`);

    console.log('E2E VERIFICATION:', JSON.stringify({ homeCheck, dirSummary, whatsappMatches, pdfWidget }, null, 2));
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error('VERIFICATION FAILED:\n' + failures.map(f => '  - ' + f).join('\n'));
    process.exit(1);
  }
  console.log('ALL UNIFIED GUIDES CHECKS PASSED (0 FAILURES)!');
})();
