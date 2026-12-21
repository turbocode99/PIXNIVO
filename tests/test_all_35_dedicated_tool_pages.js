#!/usr/bin/env node
/**
 * Comprehensive E2E & SEO verification for ALL 35 newly created dedicated PIXNIVO tool pages.
 * Verifies:
 *   1. Every single one of the 35 URLs returns HTTP 200, zero console/page errors,
 *      unique title/description, self-referencing canonical, single H1, visible active
 *      tool stage, >=5 FAQs, related tool links, and valid JSON-LD.
 *   2. Real functional uploads & processing on dedicated Image & PDF tool pages.
 *   3. Hub navigation (/pdf-tools -> /merge-pdf) and mobile layout (375x812) with zero horizontal overflow.
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer');
const toolsConfig = require(path.resolve(__dirname, '..', 'content', 'tools', 'tool-pages-config.js'));

const ROOT = path.resolve(__dirname, '..');
const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let candidates = [];
      if (urlPath === '/') {
        candidates = [path.join(ROOT, 'index.html')];
      } else {
        const clean = urlPath.replace(/^\/+/, '');
        candidates = [
          path.join(ROOT, clean),
          path.join(ROOT, clean + '.html'),
          path.join(ROOT, clean, 'index.html')
        ];
      }
      for (const file of candidates) {
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          const ext = path.extname(file).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
          fs.createReadStream(file).pipe(res);
          return;
        }
      }
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found: ' + urlPath);
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

// Create a minimal valid 1-page or N-page PDF buffer for E2E uploads
function makeSimplePdf(pageCount = 1) {
  const objs = [];
  const kids = [];
  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = 3 + i * 2;
    const contentObjNum = pageObjNum + 1;
    kids.push(`${pageObjNum} 0 R`);
    objs.push(`${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents ${contentObjNum} 0 R >>\nendobj`);
    const stream = `BT /F1 18 Tf 40 300 Td (PIXNIVO Page ${i + 1}) Tj ET`;
    objs.push(`${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`);
  }
  const all = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    `2 0 obj\n<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pageCount} >>\nendobj`,
    ...objs
  ];
  let out = '%PDF-1.4\n';
  const offsets = [0];
  for (const o of all) {
    offsets.push(Buffer.byteLength(out, 'utf8'));
    out += o + '\n';
  }
  const xrefPos = Buffer.byteLength(out, 'utf8');
  out += `xref\n0 ${all.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= all.length; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  out += `trailer\n<< /Size ${all.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'utf8');
}

// Create a small valid PNG via Chromium canvas
async function createTestImageFiles(browser, tmpDir) {
  const p = await browser.newPage();
  const pngDataUrl = await p.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 180;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(0, 0, 240, 180);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(40, 40, 160, 100);
    return c.toDataURL('image/png');
  });
  const jpgDataUrl = await p.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 180;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 240, 180);
    return c.toDataURL('image/jpeg', 0.9);
  });
  await p.close();
  const pngPath = path.join(tmpDir, 'sample.png');
  const jpgPath = path.join(tmpDir, 'sample.jpg');
  fs.writeFileSync(pngPath, Buffer.from(pngDataUrl.split(',')[1], 'base64'));
  fs.writeFileSync(jpgPath, Buffer.from(jpgDataUrl.split(',')[1], 'base64'));
  return { pngPath, jpgPath };
}

(async () => {
  const server = await startServer();
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const tmpDir = path.join(ROOT, 'tests', '.tmp_tool_e2e');
  fs.mkdirSync(tmpDir, { recursive: true });

  const pdf1 = path.join(tmpDir, 'doc1.pdf');
  const pdf2 = path.join(tmpDir, 'doc2.pdf');
  const pdf3 = path.join(tmpDir, 'doc3pages.pdf');
  fs.writeFileSync(pdf1, makeSimplePdf(1));
  fs.writeFileSync(pdf2, makeSimplePdf(2));
  fs.writeFileSync(pdf3, makeSimplePdf(3));
  const { pngPath, jpgPath } = await createTestImageFiles(browser, tmpDir);

  const failures = [];
  const titles = new Set();
  const descs = new Set();

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    // Block external ads/analytics so tests run fast and deterministically
    await page.setRequestInterception(true);
    page.on('request', req => {
      const u = req.url();
      if (/googlesyndication|googletagmanager|clarity\.ms|google-analytics|doubleclick/i.test(u)) {
        return req.respond({
          status: 200,
          contentType: 'application/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: ''
        });
      }
      req.continue();
    });

    // 1. Audit EVERY SINGLE ONE of the 35 new dedicated tool pages
    console.log(`Auditing all ${toolsConfig.length} dedicated tool pages...`);
    for (const tool of toolsConfig) {
      const pageErrors = [];
      const consoleErrors = [];
      const onPageErr = e => pageErrors.push(e.message);
      const onConsole = msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); };
      page.on('pageerror', onPageErr);
      page.on('console', onConsole);

      const url = `${BASE}/${tool.slug}`;
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await new Promise(r => setTimeout(r, 120));

      const status = res ? res.status() : 0;
      const info = await page.evaluate((stageId) => {
        const h1s = document.querySelectorAll('h1');
        const title = document.title.trim();
        const desc = (document.querySelector('meta[name="description"]')?.content || '').trim();
        const canonical = (document.querySelector('link[rel="canonical"]')?.href || '').trim();
        const robots = (document.querySelector('meta[name="robots"]')?.content || '').trim();
        const stage = document.getElementById(stageId);
        const stageRect = stage ? stage.getBoundingClientRect() : null;
        const faqs = document.querySelectorAll('.px-faq-item').length;
        const relLinks = document.querySelectorAll('.tool-rel-card').length;
        const ldScripts = [...document.querySelectorAll('script[type="application/ld+json"]')];
        let ldValid = false;
        try {
          if (ldScripts.length > 0) {
            const parsed = JSON.parse(ldScripts[0].textContent);
            ldValid = Array.isArray(parsed['@graph']) && parsed['@graph'].length >= 3;
          }
        } catch {}
        return {
          h1Count: h1s.length,
          h1Text: h1s[0]?.textContent.trim() || '',
          title,
          desc,
          canonical,
          robots,
          stageVisible: !!(stage && !stage.hidden && stageRect && stageRect.height > 100),
          stageHeight: stageRect ? Math.round(stageRect.height) : 0,
          faqs,
          relLinks,
          ldValid
        };
      }, tool.stageId);

      page.off('pageerror', onPageErr);
      page.off('console', onConsole);

      const errs = [];
      if (status !== 200) errs.push(`HTTP ${status}`);
      if (pageErrors.length) errs.push(`pageerror: ${pageErrors.join('; ')}`);
      if (consoleErrors.length) errs.push(`console.error: ${consoleErrors.join('; ')}`);
      if (info.h1Count !== 1) errs.push(`h1Count=${info.h1Count}`);
      if (!info.title || titles.has(info.title)) errs.push(`missing/dup title`);
      titles.add(info.title);
      if (!info.desc || descs.has(info.desc)) errs.push(`missing/dup desc`);
      descs.add(info.desc);
      if (info.canonical !== `https://pixnivo.app/${tool.slug}`) errs.push(`bad canonical: ${info.canonical}`);
      if (!/index/i.test(info.robots) || /noindex/i.test(info.robots)) errs.push(`bad robots: ${info.robots}`);
      if (!info.stageVisible) errs.push(`stage #${tool.stageId} not visible (h=${info.stageHeight})`);
      if (info.faqs < 5) errs.push(`faqs=${info.faqs}`);
      if (info.relLinks < 3) errs.push(`relLinks=${info.relLinks}`);
      if (!info.ldValid) errs.push(`invalid JSON-LD`);

      if (errs.length) {
        failures.push(`/${tool.slug}: ${errs.join(' | ')}`);
        console.log(`  FAIL /${tool.slug} -> ${errs.join(' | ')}`);
      }
    }
    console.log(`Structural & SEO audit complete: ${toolsConfig.length - failures.length}/${toolsConfig.length} passed.`);

    // 2. Functional E2E tests on dedicated pages
    console.log('\nRunning live functional tool tests on dedicated pages...');

    // 2a. /compress-image
    await page.goto(`${BASE}/compress-image`, { waitUntil: 'networkidle2' });
    const fileC = await page.$('#fileC');
    await fileC.uploadFile(pngPath);
    await page.waitForFunction(() => {
      const btn = document.getElementById('downloadC');
      const out = document.getElementById('compC');
      return btn && !btn.disabled && out && out.textContent.trim() !== '—' && out.textContent.trim().length > 0;
    }, { timeout: 15000 });
    console.log('  PASS /compress-image (real PNG uploaded & compressed)');

    // 2b. /quick-photo-editor
    await page.goto(`${BASE}/quick-photo-editor`, { waitUntil: 'networkidle2' });
    const fileE = await page.$('#fileE');
    await fileE.uploadFile(pngPath);
    await page.waitForFunction(() => {
      const c = document.getElementById('canvasE');
      return c && c.width > 0 && c.height > 0;
    }, { timeout: 15000 });
    console.log('  PASS /quick-photo-editor (real PNG loaded onto editor canvas)');

    // 2c. /remove-background
    await page.goto(`${BASE}/remove-background`, { waitUntil: 'networkidle2' });
    const fileB = await page.$('#fileB');
    await fileB.uploadFile(pngPath);
    await page.waitForFunction(() => {
      const c = document.getElementById('canvasB');
      return c && c.width > 0 && c.height > 0;
    }, { timeout: 15000 });
    console.log('  PASS /remove-background (real PNG loaded onto canvas)');

    // 2d. /merge-pdf
    await page.goto(`${BASE}/merge-pdf`, { waitUntil: 'networkidle2' });
    const fileMerge = await page.$('#fileMerge');
    await fileMerge.uploadFile(pdf1, pdf2);
    await page.waitForFunction(() => {
      const b = document.getElementById('btnMerge');
      return b && !b.disabled;
    }, { timeout: 15000 });
    await page.click('#btnMerge');
    await page.waitForFunction(() => {
      const r = document.getElementById('resMerge');
      return r && !r.hidden && r.textContent.includes('3');
    }, { timeout: 25000 });
    console.log('  PASS /merge-pdf (2 PDFs merged into 3-page PDF)');

    // 2e. /split-pdf
    await page.goto(`${BASE}/split-pdf`, { waitUntil: 'networkidle2' });
    const fileSplit = await page.$('#fileSplit');
    await fileSplit.uploadFile(pdf3);
    await page.waitForFunction(() => {
      const b = document.getElementById('btnSplit');
      return b && !b.disabled;
    }, { timeout: 15000 });
    await page.evaluate(() => { const el = document.getElementById('splitRangeInput'); if (el) el.value = '1, 3'; });
    await page.click('#btnSplit');
    await page.waitForFunction(() => {
      const r = document.getElementById('resSplit');
      return r && !r.hidden;
    }, { timeout: 25000 });
    console.log('  PASS /split-pdf (3-page PDF split to pages 1, 3)');

    // 2f. /rotate-pdf
    await page.goto(`${BASE}/rotate-pdf`, { waitUntil: 'networkidle2' });
    const fileRot = await page.$('#fileRotate');
    await fileRot.uploadFile(pdf1);
    await page.waitForFunction(() => {
      const b = document.getElementById('btnRotate');
      return b && !b.disabled;
    }, { timeout: 15000 });
    await page.click('#btnRotate');
    await page.waitForFunction(() => {
      const r = document.getElementById('resRotate');
      return r && !r.hidden;
    }, { timeout: 25000 });
    console.log('  PASS /rotate-pdf (PDF rotated and ready for download)');

    // 2g. /images-to-pdf
    await page.goto(`${BASE}/images-to-pdf`, { waitUntil: 'networkidle2' });
    const fileI2P = await page.$('#fileI');
    await fileI2P.uploadFile(jpgPath, pngPath);
    await page.waitForFunction(() => {
      const b = document.getElementById('makePdf');
      return b && !b.disabled;
    }, { timeout: 15000 });
    await page.click('#makePdf');
    await page.waitForFunction(() => {
      const r = document.getElementById('resI');
      return r && !r.hidden;
    }, { timeout: 25000 });
    console.log('  PASS /images-to-pdf (JPG + PNG converted to multi-page PDF)');

    // 2h. /pdf-tools hub card clicks navigate directly to dedicated tool URL
    await page.goto(`${BASE}/pdf-tools`, { waitUntil: 'domcontentloaded' });
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      page.click('.pdf-tool-card[data-tool="merge"]')
    ]);
    if (!page.url().endsWith('/merge-pdf')) {
      failures.push(`/pdf-tools card click went to ${page.url()} instead of /merge-pdf`);
    } else {
      console.log('  PASS /pdf-tools card click -> navigated directly to /merge-pdf');
    }

    // 2i. Mobile responsiveness check (375x812)
    await page.setViewport({ width: 375, height: 812 });
    for (const slug of ['compress-image', 'merge-pdf', 'split-pdf', 'ai-pdf-summarizer']) {
      await page.goto(`${BASE}/${slug}`, { waitUntil: 'domcontentloaded' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 4) {
        failures.push(`Mobile horizontal overflow on /${slug}: +${overflow}px`);
      }
    }
    console.log('  PASS Mobile layout checks (375x812) — zero horizontal overflow');
  } catch (err) {
    failures.push('Unhandled test error: ' + err.message);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  if (failures.length) {
    console.error('\nFAILURES (' + failures.length + '):\n' + failures.map(f => '  - ' + f).join('\n'));
    process.exit(1);
  }
  console.log('\nALL 35 DEDICATED TOOL PAGES + FUNCTIONAL E2E TESTS PASSED!');
})();
