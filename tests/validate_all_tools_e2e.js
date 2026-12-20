const fs = require('fs');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp'
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath.startsWith('/api/')) {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ detail: 'Local static test server (no backend)' }));
    return;
  }
  let fp = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp) && fs.existsSync(fp + '.html')) fp += '.html';
  if (!fs.existsSync(fp)) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(4330, r));
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' — ' + detail : ''}`);
  };

  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(`${page.url()}: ${e.message}`));

  try {
    // =========================================================================
    // 1. IMAGE COMPRESSOR + QUICK PHOTO EDITOR + BG REMOVER + THEME/CONSENT (/)
    // =========================================================================
    await page.goto('http://localhost:4330/', { waitUntil: 'networkidle2' });
    const homeRes = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const out = {};

      // Make noisy realistic 600x400 PNG so compression actually shrinks it cleanly
      const c = document.createElement('canvas');
      c.width = 600; c.height = 400;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 600, 400);
      g.addColorStop(0, '#0f172a'); g.addColorStop(0.5, '#f97316'); g.addColorStop(1, '#38bdf8');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 600, 400);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(${(i * 37) % 255}, ${(i * 91) % 255}, ${(i * 53) % 255}, 0.6)`;
        ctx.fillRect((i * 23) % 550, (i * 19) % 350, 60, 50);
      }
      const pngBlob = await new Promise(r => c.toBlob(r, 'image/png'));
      const pngFile = new File([pngBlob], 'test_photo.png', { type: 'image/png' });

      // 1A. Image Compressor
      const compIn = document.getElementById('compFile') || document.querySelector('#stage-compress input[type="file"]');
      if (compIn) {
        const dt = new DataTransfer(); dt.items.add(pngFile);
        compIn.files = dt.files; compIn.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(600);
        const dlBtn = document.getElementById('compDownload') || document.querySelector('#stage-compress button[id*="Download"], #stage-compress .btn-primary');
        const stageText = document.getElementById('stage-compress')?.textContent || '';
        out.compressor = {
          ok: !!(dlBtn && !dlBtn.disabled) && (stageText.includes('KB') || stageText.includes('B')),
          detail: `dlEnabled=${!!(dlBtn && !dlBtn.disabled)}`
        };
      } else {
        out.compressor = { ok: false, detail: 'comp file input not found' };
      }

      // 1B. Quick Photo Editor tab
      document.getElementById('tab-edit')?.click();
      await wait(150);
      const editIn = document.querySelector('#stage-edit input[type="file"]');
      if (editIn) {
        const dt = new DataTransfer(); dt.items.add(pngFile);
        editIn.files = dt.files; editIn.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(500);
        const editCanvas = document.querySelector('#stage-edit canvas');
        const faqVisible = !document.querySelector('#homeToolFaqSection [data-faq-tab="edit"]')?.hidden;
        out.quickEditor = {
          ok: !!(editCanvas && editCanvas.width > 0 && editCanvas.height > 0) && faqVisible,
          detail: `canvas=${editCanvas?.width}x${editCanvas?.height}, faqSynced=${faqVisible}`
        };
      } else {
        out.quickEditor = { ok: false, detail: 'edit file input not found' };
      }

      // 1C. Theme toggle persistence
      const beforeTheme = document.documentElement.getAttribute('data-theme');
      document.getElementById('themeToggle')?.click();
      const afterTheme = document.documentElement.getAttribute('data-theme');
      const savedTheme = localStorage.getItem('pixnivo_theme');
      document.getElementById('themeToggle')?.click(); // restore
      out.themeToggle = {
        ok: beforeTheme !== afterTheme && savedTheme === afterTheme,
        detail: `${beforeTheme} -> ${afterTheme}`
      };

      // 1D. Cookie Settings modal
      document.querySelector('[data-open-cookie-settings]')?.click();
      await wait(150);
      const consentModal = document.querySelector('.cookie-modal, #cookieModal, [role="dialog"]');
      out.cookieModal = { ok: !!consentModal, detail: `opened=${!!consentModal}` };

      return out;
    });
    for (const [k, v] of Object.entries(homeRes)) check(`home.${k}`, v.ok, v.detail);

    // =========================================================================
    // 2. IMAGE UPSCALER (/image-upscaler)
    // =========================================================================
    await page.goto('http://localhost:4330/image-upscaler', { waitUntil: 'networkidle2' });
    const upRes = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const c = document.createElement('canvas');
      c.width = 120; c.height = 80;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ea580c'; ctx.fillRect(0, 0, 120, 80);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(20, 20, 80, 40);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const f = new File([blob], 'tiny.png', { type: 'image/png' });

      const inp = document.querySelector('input[type="file"]');
      const dt = new DataTransfer(); dt.items.add(f);
      inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(700);
      const txt = document.body.textContent;
      const dl = document.querySelector('#upDownload, button[id*="Download"], button[id*="Export"]');
      return {
        ok: txt.includes('240') && txt.includes('160'),
        detail: `shows240x160=${txt.includes('240') && txt.includes('160')}, dlBtn=${!!dl}`
      };
    });
    check('imageUpscaler.2xE2E', upRes.ok, upRes.detail);

    // =========================================================================
    // 3. PDF TOOLS EXTENDED PROCESSES (Images->PDF, Watermark, Page Numbers, Compress, Split ZIP)
    // =========================================================================
    await page.goto('http://localhost:4330/pdf-tools#img2pdf', { waitUntil: 'networkidle2' });
    const pdfExt = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const out = {};
      const dlLog = [];
      const origDl = window.Pixnivo.downloadBlob;
      window.Pixnivo.downloadBlob = (blob, name) => dlLog.push({ name, size: blob.size, type: blob.type });

      // Load pdf-lib for test fixtures
      const loadLib = () => new Promise((res, rej) => {
        if (window.PDFLib) return res(window.PDFLib);
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
        s.onload = () => res(window.PDFLib);
        s.onerror = rej;
        document.head.appendChild(s);
      });
      const { PDFDocument } = await loadLib();

      async function makePdf(pages, name) {
        const d = await PDFDocument.create();
        for (let i = 0; i < pages; i++) d.addPage([300, 400]);
        return new File([await d.save()], name, { type: 'application/pdf' });
      }
      async function makeJpg(name) {
        const c = document.createElement('canvas'); c.width = 200; c.height = 150;
        c.getContext('2d').fillStyle = '#f97316'; c.getContext('2d').fillRect(0, 0, 200, 150);
        return new File([await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))], name, { type: 'image/jpeg' });
      }

      // 3A. Images to PDF (2 JPGs -> 2-page PDF + single redownload verification)
      const img1 = await makeJpg('p1.jpg');
      const img2 = await makeJpg('p2.jpg');
      const inImg = document.getElementById('fileI');
      if (inImg) {
        const dt = new DataTransfer(); dt.items.add(img1); dt.items.add(img2);
        inImg.files = dt.files; inImg.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(350);
        document.getElementById('makePdf')?.click();
        await wait(900);
        const last = dlLog[dlLog.length - 1];
        const beforeRedl = dlLog.length;
        document.querySelector('#resI [data-redownload]')?.click();
        const redlDelta = dlLog.length - beforeRedl;
        out.img2pdf = {
          ok: !!(last && last.name.endsWith('.pdf') && last.size > 500) && redlDelta === 1,
          detail: `file=${last?.name}, size=${last?.size}, redlDelta=${redlDelta}`
        };
      } else {
        out.img2pdf = { ok: false, detail: 'fileI missing' };
      }

      // 3B. Split PDF ALL pages into ZIP + invalid range handling
      window.location.hash = '#split';
      await wait(200);
      const pdf3 = await makePdf(3, 'manual.pdf');
      const inSplit = document.getElementById('fileSplit');
      const dtS = new DataTransfer(); dtS.items.add(pdf3);
      inSplit.files = dtS.files; inSplit.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(350);

      // Invalid range 1-9 should NOT download
      const beforeBad = dlLog.length;
      document.getElementById('splitRangeInput').value = '1-9';
      document.getElementById('btnSplit').click();
      await wait(500);
      const blockedBad = dlLog.length === beforeBad;

      // Empty range -> extract all 3 pages as ZIP
      document.getElementById('splitRangeInput').value = '';
      document.getElementById('btnSplit').click();
      await wait(1200);
      const zipDl = dlLog[dlLog.length - 1];
      out.splitZipAndValidation = {
        ok: blockedBad && !!(zipDl && zipDl.name.endsWith('.zip') && zipDl.size > 500),
        detail: `blockedBad=${blockedBad}, zip=${JSON.stringify(zipDl)}`
      };

      // 3C. Watermark PDF
      window.location.hash = '#watermark';
      await wait(200);
      const inWm = document.getElementById('fileWatermark');
      if (inWm) {
        const dtW = new DataTransfer(); dtW.items.add(pdf3);
        inWm.files = dtW.files; inWm.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(300);
        const wmTxt = document.getElementById('wmText');
        if (wmTxt) wmTxt.value = 'CONFIDENTIAL';
        document.getElementById('btnWatermark')?.click();
        await wait(800);
        const wmDl = dlLog[dlLog.length - 1];
        out.watermark = { ok: !!(wmDl && wmDl.name.endsWith('.pdf') && wmDl.size > 500), detail: JSON.stringify(wmDl) };
      } else {
        out.watermark = { ok: false, detail: 'fileWatermark missing' };
      }

      // 3D. Page Numbers
      window.location.hash = '#pagenumbers';
      await wait(200);
      const inPn = document.getElementById('filePageNums');
      if (inPn) {
        const dtP = new DataTransfer(); dtP.items.add(pdf3);
        inPn.files = dtP.files; inPn.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(300);
        document.getElementById('btnPageNums')?.click();
        await wait(800);
        const pnDl = dlLog[dlLog.length - 1];
        out.pageNumbers = { ok: !!(pnDl && pnDl.name.endsWith('.pdf') && pnDl.size > 500), detail: JSON.stringify(pnDl) };
      } else {
        out.pageNumbers = { ok: false, detail: 'filePageNums missing' };
      }

      // 3E. Rotate PDF + fixed redownload button
      window.location.hash = '#rotate';
      await wait(200);
      const inRot = document.getElementById('fileRotate');
      if (inRot) {
        const dtR = new DataTransfer(); dtR.items.add(pdf3);
        inRot.files = dtR.files; inRot.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(250);
        document.getElementById('btnRotate')?.click();
        await wait(700);
        const beforeR = dlLog.length;
        document.querySelector('#resRotate [data-redownload]')?.click();
        const rotRedl = dlLog.length - beforeR;
        out.rotateAndRedownload = { ok: rotRedl === 1, detail: `redlDelta=${rotRedl}` };
      }

      // 3F. Crop PDF + fixed redownload button
      window.location.hash = '#crop';
      await wait(200);
      const inCr = document.getElementById('fileCrop');
      if (inCr) {
        const dtC = new DataTransfer(); dtC.items.add(pdf3);
        inCr.files = dtC.files; inCr.dispatchEvent(new Event('change', { bubbles: true }));
        await wait(250);
        document.getElementById('btnCrop')?.click();
        await wait(700);
        const beforeC = dlLog.length;
        document.querySelector('#resCrop [data-redownload]')?.click();
        const cropRedl = dlLog.length - beforeC;
        out.cropAndRedownload = { ok: cropRedl === 1, detail: `redlDelta=${cropRedl}` };
      }

      window.Pixnivo.downloadBlob = origDl;
      return out;
    });
    for (const [k, v] of Object.entries(pdfExt)) check(`pdf.${k}`, v.ok, v.detail);

    // =========================================================================
    // 4. AIDC STUDIO (Barcode Studio + Bulk Paste Fallback + Identifiers)
    // =========================================================================
    await page.goto('http://localhost:4330/aidc-studio', { waitUntil: 'networkidle2' });
    const aidcRes = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const out = {};

      // 4A. Studio canvas renders barcode
      await wait(500);
      const studioCanvas = document.getElementById('studioCanvas') || document.querySelector('#view_studio canvas');
      out.studioRender = { ok: !!(studioCanvas && studioCanvas.width > 50), detail: `canvas=${studioCanvas?.width}x${studioCanvas?.height}` };

      // 4B. Bulk / Batch paste tab (uses local client-side fallback when /api/ is 503!)
      document.querySelector('.aidc-tab-btn[data-tab="batch"]')?.click();
      await wait(200);
      document.getElementById('btnBatchInsertSample')?.click();
      await wait(100);
      const pastedLines = document.getElementById('batchPasteInput')?.value.split('\n').filter(Boolean).length;
      const btnEnabled = !document.getElementById('btnProcessBatch')?.disabled;
      document.getElementById('btnProcessBatch')?.click();
      await wait(900);
      const rows = document.querySelectorAll('#batchTableBody tr').length;
      const summary = document.getElementById('batchSummaryCounts')?.textContent || '';
      out.bulkPasteBatch = {
        ok: pastedLines === 3 && btnEnabled && rows === 3 && summary.includes('Valid: 3'),
        detail: `pasted=${pastedLines}, rows=${rows}, summary="${summary}"`
      };

      return out;
    });
    for (const [k, v] of Object.entries(aidcRes)) check(`aidc.${k}`, v.ok, v.detail);

    // =========================================================================
    // 5. STANDALONE BULK BARCODE PAGE (/barcode-tools)
    // =========================================================================
    await page.goto('http://localhost:4330/barcode-tools', { waitUntil: 'networkidle2' });
    const bctRes = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const genBtn = document.getElementById('btnGenerate') || document.querySelector('.btn-primary');
      genBtn?.click();
      await wait(700);
      const canvases = document.querySelectorAll('canvas').length;
      return { ok: canvases >= 1, detail: `canvases=${canvases}` };
    });
    check('barcodeTools.generate', bctRes.ok, bctRes.detail);

    // =========================================================================
    // 6. AI OCR PAGE (/ai-ocr)
    // =========================================================================
    await page.goto('http://localhost:4330/ai-ocr', { waitUntil: 'networkidle2' });
    const ocrRes = await page.evaluate(() => {
      const fileIn = document.querySelector('input[type="file"]');
      const langSel = document.querySelector('select');
      const langs = langSel ? langSel.options.length : 0;
      const faqs = document.querySelectorAll('details.px-faq-item').length;
      return { ok: !!fileIn && langs >= 10 && faqs >= 6, detail: `fileIn=${!!fileIn}, langs=${langs}, faqs=${faqs}` };
    });
    check('aiOcr.controlsAndFaqs', ocrRes.ok, ocrRes.detail);

    // =========================================================================
    // 7. GUIDES HUB SEARCH & FILTER (/guides/) + CONTACT (/contact) + MOBILE NAV
    // =========================================================================
    await page.goto('http://localhost:4330/guides/', { waitUntil: 'networkidle2' });
    const guidesRes = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      await wait(400);
      const search = document.querySelector('input[type="search"], #guidesSearchInput, #guideSearch');
      if (search) {
        search.value = 'EXIF';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(200);
      }
      const cards = document.querySelectorAll('.guide-card, article.card, [data-guide-card]').length;
      const bodyTxt = document.body.textContent;
      return {
        ok: bodyTxt.includes('143') && bodyTxt.includes('What Is EXIF Data'),
        detail: `has143=${bodyTxt.includes('143')}, cardsAfterExifSearch=${cards}`
      };
    });
    check('guidesHub.searchAndCount143', guidesRes.ok, guidesRes.detail);

    await page.setViewport({ width: 375, height: 812 });
    await page.goto('http://localhost:4330/contact', { waitUntil: 'networkidle2' });
    const mobContact = await page.evaluate(() => {
      const toggle = document.getElementById('mobileToggle');
      const nav = document.getElementById('navLinks');
      toggle?.click();
      const opened = nav?.classList.contains('open') || toggle?.getAttribute('aria-expanded') === 'true';
      const hasExifInMobMenu = nav?.textContent.includes('EXIF Tools');
      const noOverflow = document.documentElement.scrollWidth <= window.innerWidth + 1;
      return { ok: opened && hasExifInMobMenu && noOverflow, detail: `opened=${opened}, exif=${hasExifInMobMenu}, noOv=${noOverflow}` };
    });
    check('mobileNavAndContact', mobContact.ok, mobContact.detail);

    check('zeroUncaughtPageErrors', pageErrors.length === 0, pageErrors.join(' | '));

    const failed = results.filter(r => !r.ok);
    console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} PASSED`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
