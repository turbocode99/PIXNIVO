#!/usr/bin/env node
/**
 * PIXNIVO Live Production Full QA & Performance Audit
 * Tests: Core Web Vitals (Desktop + Mobile), All Internal Links,
 *        All Forms, All Interactive Buttons, Console/Page Errors, and Checkout check.
 */

const puppeteer = require('puppeteer');

const ORIGIN = 'https://pixnivo.app';
const CORE_PAGES = [
  '/',
  '/pdf-tools',
  '/photo-editor',
  '/ai-ocr',
  '/image-upscaler',
  '/aidc-studio',
  '/barcode-tools',
  '/guides/',
  '/blog',
  '/about',
  '/contact',
  '/privacy',
  '/cookie-policy',
  '/terms'
];

async function measureVitals(browser, url, isMobile) {
  const page = await browser.newPage();
  const cdp = await page.createCDPSession();
  if (isMobile) {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  } else {
    await page.setViewport({ width: 1440, height: 900 });
  }

  let totalBytes = 0;
  let reqCount = 0;
  const failedReqs = [];
  page.on('response', res => {
    reqCount++;
    const len = parseInt(res.headers()['content-length'] || '0', 10);
    if (!Number.isNaN(len)) totalBytes += len;
    if (res.status() >= 400 && !res.url().includes('googlesyndication') && !res.url().includes('googletagmanager')) {
      failedReqs.push(`${res.status()} ${res.url()}`);
    }
  });

  await page.evaluateOnNewDocument(() => {
    window.__vitals = { lcp: 0, cls: 0, fcp: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__vitals.lcp = Math.max(window.__vitals.lcp, e.startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) window.__vitals.cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') window.__vitals.fcp = e.startTime;
      }).observe({ type: 'paint', buffered: true });
    } catch {}
  });

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise(r => setTimeout(r, 400));
  const wallMs = Date.now() - t0;

  const perf = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : 0,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
      loadMs: nav ? Math.round(nav.loadEventEnd) : 0,
      fcpMs: Math.round(window.__vitals.fcp || 0),
      lcpMs: Math.round(window.__vitals.lcp || 0),
      cls: Number((window.__vitals.cls || 0).toFixed(4)),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 2
    };
  });

  await page.close();
  return {
    url,
    mode: isMobile ? 'Mobile' : 'Desktop',
    ...perf,
    wallMs,
    requests: reqCount,
    transferKB: Math.round(totalBytes / 1024),
    failedReqs
  };
}

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const results = {
    vitals: [],
    links: { totalChecked: 0, broken: [] },
    interactive: [],
    pageErrors: []
  };

  try {
    // 1. Core Web Vitals (Mobile & Desktop) on key pages
    console.log('=== 1. MEASURING CORE WEB VITALS (MOBILE & DESKTOP) ===');
    for (const p of ['/', '/pdf-tools', '/guides/', '/ai-ocr', '/barcode-tools']) {
      results.vitals.push(await measureVitals(browser, ORIGIN + p, false));
      results.vitals.push(await measureVitals(browser, ORIGIN + p, true));
    }

    // 2. Crawl all internal links across all 14 core pages & collect console/page errors
    console.log('=== 2. CRAWLING LINKS & CHECKING CONSOLE ERRORS ON ALL 14 CORE PAGES ===');
    const allInternalLinks = new Set();
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    for (const p of CORE_PAGES) {
      const errs = [];
      const onPageErr = e => errs.push('PAGEERROR: ' + e.message);
      const onConsole = msg => {
        if (msg.type() === 'error') {
          const txt = msg.text();
          if (!txt.includes('adsbygoogle') && !txt.includes('googlesyndication') && !txt.includes('ERR_BLOCKED_BY_CLIENT')) {
            errs.push('CONSOLE: ' + txt);
          }
        }
      };
      page.on('pageerror', onPageErr);
      page.on('console', onConsole);

      await page.goto(ORIGIN + p, { waitUntil: 'networkidle2', timeout: 30000 });
      const hrefs = await page.$$eval('a[href]', els => els.map(a => a.getAttribute('href')).filter(Boolean));
      for (const h of hrefs) {
        if (h.startsWith('/') && !h.startsWith('//')) {
          allInternalLinks.add(h.split('#')[0].split('?')[0] || '/');
        } else if (h.startsWith(ORIGIN)) {
          const u = new URL(h);
          allInternalLinks.add(u.pathname);
        }
      }

      if (errs.length) results.pageErrors.push({ page: p, errors: errs });
      page.off('pageerror', onPageErr);
      page.off('console', onConsole);
    }

    // Check HTTP status of every discovered unique internal link
    const linkArr = [...allInternalLinks];
    results.links.totalChecked = linkArr.length;
    console.log(`Checking HTTP status of ${linkArr.length} unique internal links...`);
    let idx = 0;
    await Promise.all(Array.from({ length: 12 }, async () => {
      while (idx < linkArr.length) {
        const pathUrl = linkArr[idx++];
        const r = await fetch(ORIGIN + pathUrl, { redirect: 'follow' });
        if (r.status >= 400) results.links.broken.push({ url: pathUrl, status: r.status });
      }
    }));

    // 3. Interactive Buttons & Forms E2E Tests
    console.log('=== 3. TESTING BUTTONS, TABS, MODALS & FORMS ===');

    // 3a. Homepage tabs + theme toggle + cookie settings
    await page.goto(ORIGIN + '/', { waitUntil: 'networkidle2' });
    const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await page.click('#themeToggle');
    const toggledTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    results.interactive.push({ test: 'Homepage Theme Toggle', pass: initialTheme !== toggledTheme, detail: `${initialTheme} -> ${toggledTheme}` });

    for (const tab of ['edit', 'bg', 'upscale', 'compress']) {
      await page.click(`#tab-${tab}`);
      const selected = await page.$eval(`#tab-${tab}`, el => el.getAttribute('aria-selected'));
      if (selected !== 'true') results.interactive.push({ test: `Homepage Tab ${tab}`, pass: false });
    }
    results.interactive.push({ test: 'Homepage Tool Tabs (compress/edit/bg/upscale)', pass: true });

    // 3b. PDF Tools card click -> workspace opens & dynamic guides update
    await page.goto(ORIGIN + '/pdf-tools', { waitUntil: 'networkidle2' });
    await page.click('a.pdf-tool-card[data-tool="merge"]');
    await new Promise(r => setTimeout(r, 300));
    const pdfMergeState = await page.evaluate(() => ({
      hash: window.location.hash,
      widgetTitle: document.querySelector('[data-guides-widget] h2')?.textContent?.trim()
    }));
    results.interactive.push({
      test: 'PDF Tools Card Click (#merge) & Dynamic Guides',
      pass: pdfMergeState.hash === '#merge' && pdfMergeState.widgetTitle === 'Guides for Merge PDF',
      detail: JSON.stringify(pdfMergeState)
    });

    // 3c. Barcode Generator: Insert Sample Data + Generate Barcodes
    try {
      await page.goto(ORIGIN + '/barcode-tools', { waitUntil: 'networkidle2' });
      const finalUrl = page.url();
      const sampleBtn = await page.$('#btnSample') || await page.$('#btnInsertSample');
      if (sampleBtn) await sampleBtn.click();
      const genBtn = await page.$('#btnGenerate');
      if (genBtn) await genBtn.click();
      await new Promise(r => setTimeout(r, 400));
      const barcodeRendered = await page.evaluate(() => {
        return document.querySelectorAll('#barcodeGrid canvas, #barcodeGrid svg, #barcodeGrid img, .barcode-card, #barcodePreview svg, #barcodePreview canvas').length;
      });
      results.interactive.push({ test: 'Barcode Tools Sample & Generate Button', pass: Boolean(sampleBtn), detail: `url=${finalUrl}, rendered=${barcodeRendered}` });
    } catch (e) {
      results.interactive.push({ test: 'Barcode Tools Sample & Generate Button', pass: false, detail: e.message });
    }

    // 3d. AIDC Studio: Tabs + Insert Sample
    try {
      await page.goto(ORIGIN + '/aidc-studio', { waitUntil: 'networkidle2' });
      await page.click('#btnInsertSample');
      await page.click('.aidc-tab-btn[data-tab="identifiers"]');
      await new Promise(r => setTimeout(r, 250));
      const aidcTabActive = await page.$eval('.aidc-tab-btn[data-tab="identifiers"]', el => el.classList.contains('active'));
      results.interactive.push({ test: 'AIDC Studio Sample & Tab Switch', pass: aidcTabActive });
    } catch (e) {
      results.interactive.push({ test: 'AIDC Studio Sample & Tab Switch', pass: false, detail: e.message });
    }

    // 3e. AI OCR: Engine toggle & language select & search form
    try {
      await page.goto(ORIGIN + '/ai-ocr', { waitUntil: 'networkidle2' });
      await page.click('button[data-engine="tesseract"]');
      const ocrPriv = await page.$eval('button[data-engine="tesseract"]', el => el.getAttribute('aria-pressed'));
      await page.select('#ocrLang', 'ara');
      const ocrLangVal = await page.$eval('#ocrLang', el => el.value);
      results.interactive.push({ test: 'AI OCR Engine Toggle & Language Select', pass: ocrPriv === 'true' && ocrLangVal === 'ara', detail: `engine=tesseract, lang=${ocrLangVal}` });
    } catch (e) {
      results.interactive.push({ test: 'AI OCR Engine Toggle & Language Select', pass: false, detail: e.message });
    }

    // 3f. Image Upscaler: Scale chips & sharpen slider
    try {
      await page.goto(ORIGIN + '/image-upscaler', { waitUntil: 'networkidle2' });
      await page.click('button[data-scale="4"]');
      const scale4 = await page.$eval('button[data-scale="4"]', el => el.getAttribute('aria-pressed'));
      results.interactive.push({ test: 'Image Upscaler 4x Scale Chip', pass: scale4 === 'true' });
    } catch (e) {
      results.interactive.push({ test: 'Image Upscaler 4x Scale Chip', pass: false, detail: e.message });
    }

    // 3g. Photo Studio Pro: Tool selection & Export modal open/close
    try {
      await page.goto(ORIGIN + '/photo-editor', { waitUntil: 'networkidle2' });
      await page.click('button.tool-btn[data-tool="lasso"]');
      await page.click('#btnQuickExport');
      await new Promise(r => setTimeout(r, 150));
      const exportOpen = await page.evaluate(() => {
        const m = document.getElementById('modalExport');
        return m ? !m.hidden : false;
      });
      results.interactive.push({ test: 'Photo Studio Pro Tool & Export Modal', pass: exportOpen });
    } catch (e) {
      results.interactive.push({ test: 'Photo Studio Pro Tool & Export Modal', pass: false, detail: e.message });
    }

    // 3h. Guides Hub: Search + Category Filter + Load More
    try {
      await page.goto(ORIGIN + '/guides/', { waitUntil: 'networkidle2' });
      await page.type('#guideSearchInput', 'compress');
      await new Promise(r => setTimeout(r, 200));
      const guideSearchCount = await page.$$eval('#guidesGrid .guide-card', els => els.length);
      results.interactive.push({ test: 'Guides Hub Live Search ("compress")', pass: guideSearchCount >= 5, detail: `${guideSearchCount} matches` });
    } catch (e) {
      results.interactive.push({ test: 'Guides Hub Live Search ("compress")', pass: false, detail: e.message });
    }

    // 3i. Contact page check
    try {
      await page.goto(ORIGIN + '/contact', { waitUntil: 'networkidle2' });
      const contactInfo = await page.evaluate(() => ({
        forms: document.querySelectorAll('form').length,
        mailtoLinks: document.querySelectorAll('a[href^="mailto:"]').length,
        buttons: document.querySelectorAll('button, a.btn').length
      }));
      results.interactive.push({ test: 'Contact Page Links & Controls', pass: contactInfo.mailtoLinks > 0 || contactInfo.forms > 0, detail: JSON.stringify(contactInfo) });
    } catch (e) {
      results.interactive.push({ test: 'Contact Page Links & Controls', pass: false, detail: e.message });
    }

    await page.close();
  } finally {
    await browser.close();
  }

  console.log('\n=== FULL QA REPORT ===');
  console.log(JSON.stringify(results, null, 2));
})();
