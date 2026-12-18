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
  let fp = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp) && fs.existsSync(fp + '.html')) fp += '.html';
  if (!fs.existsSync(fp)) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

const EXIF_GUIDES_4 = [
  'what-is-exif-data-in-photos',
  'how-to-remove-exif-metadata-from-photos',
  'how-to-check-photo-location-and-camera-settings-exif',
  'exif-vs-iptc-vs-xmp-image-metadata'
];

(async () => {
  await new Promise(r => server.listen(4320, r));
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' — ' + detail : ''}`);
  };

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(e.message));

  try {
    // 1. Verify all 8 pages on Desktop, Tablet, Mobile (0 overflow, valid SEO desc)
    const pagesToCheck = [
      '/', '/photo-editor', '/image-upscaler', '/pdf-tools',
      '/ai-ocr', '/aidc-studio', '/exif-metadata-viewer-remover', '/guides/'
    ];
    for (const u of pagesToCheck) {
      await page.setViewport({ width: 1440, height: 900 });
      await page.goto(`http://localhost:4320${u}`, { waitUntil: 'networkidle2' });
      const d = await page.evaluate(() => ({
        descLen: (document.querySelector('meta[name="description"]')?.content || '').length,
        deskOv: document.documentElement.scrollWidth > window.innerWidth + 1
      }));
      await page.setViewport({ width: 375, height: 812 });
      await new Promise(r => setTimeout(r, 120));
      const m = await page.evaluate(() => ({
        mobOv: document.documentElement.scrollWidth > window.innerWidth + 1,
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth
      }));
      check(`layoutAndSEO(${u})`, !d.deskOv && !m.mobOv && d.descLen >= 110 && d.descLen <= 160, `desc=${d.descLen}, mob=${m.sw}/${m.iw}`);
    }

    // 2. Verify FAQ accordions on EVERY tool page
    await page.setViewport({ width: 1440, height: 900 });
    const faqTargets = [
      { url: '/', minFaqs: 24, name: 'index(4 tools)' },
      { url: '/photo-editor', minFaqs: 6, name: 'photo-editor' },
      { url: '/image-upscaler', minFaqs: 6, name: 'image-upscaler' },
      { url: '/pdf-tools', minFaqs: 30, name: 'pdf-tools(5 panels)' },
      { url: '/ai-ocr', minFaqs: 6, name: 'ai-ocr' },
      { url: '/aidc-studio', minFaqs: 6, name: 'aidc-studio' },
      { url: '/exif-metadata-viewer-remover', minFaqs: 6, name: 'exif-tool' }
    ];
    for (const t of faqTargets) {
      await page.goto(`http://localhost:4320${t.url}`, { waitUntil: 'domcontentloaded' });
      const faqInfo = await page.evaluate(() => {
        const items = document.querySelectorAll('details.px-faq-item');
        if (items.length > 0) {
          items[0].querySelector('summary')?.click();
        }
        return { count: items.length, firstOpened: items[0]?.open || false };
      });
      check(`faq(${t.name})`, faqInfo.count >= t.minFaqs && faqInfo.firstOpened, `count=${faqInfo.count}, opened=${faqInfo.firstOpened}`);
    }

    // 3. Test PDF Merge & Split E2E on Mobile (375x812) — real PDFs, single download, Clear button!
    await page.setViewport({ width: 375, height: 812 });
    await page.goto('http://localhost:4320/pdf-tools#merge', { waitUntil: 'networkidle2' });
    const pdfRes = await page.evaluate(async () => {
      // Load pdf-lib via existing CDN script used by pdf-tools or wait until ready
      const wait = ms => new Promise(r => setTimeout(r, ms));
      // Intercept downloadBlob calls to count exact download triggers
      let downloadCalls = 0;
      const origDl = window.Pixnivo.downloadBlob;
      window.Pixnivo.downloadBlob = (blob, name) => { downloadCalls++; window._lastDl = { size: blob.size, name }; };

      // Helper: create a valid minimal multi-page PDF using pdf-lib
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
        for (let i = 0; i < pages; i++) d.addPage([200, 200]);
        const bytes = await d.save();
        return new File([bytes], name, { type: 'application/pdf' });
      }

      // MERGE TEST
      const pdf1 = await makePdf(1, 'doc1.pdf');
      const pdf2 = await makePdf(2, 'doc2.pdf');
      const dtM = new DataTransfer();
      dtM.items.add(pdf1); dtM.items.add(pdf2);
      const inM = document.getElementById('fileMerge');
      inM.files = dtM.files;
      inM.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(400);

      document.getElementById('btnMerge').click();
      await wait(800);
      const mergeText = document.getElementById('resMerge')?.textContent || '';
      const dlCountAfterMerge = downloadCalls;
      // Click redownload button -> must increment by EXACTLY 1 (not 2!)
      document.querySelector('#resMerge [data-redownload]')?.click();
      const dlCountAfterRedl = downloadCalls;
      document.getElementById('btnClearMerge').click();
      const mergeCleared = document.getElementById('btnMerge').disabled === true;

      // SPLIT TEST
      window.location.hash = '#split';
      await wait(250);
      const pdf3 = await makePdf(3, 'three_pages.pdf');
      const dtS = new DataTransfer();
      dtS.items.add(pdf3);
      const inS = document.getElementById('fileSplit');
      inS.files = dtS.files;
      inS.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(400);

      document.getElementById('splitRangeInput').value = '1, 3';
      document.getElementById('btnSplit').click();
      await wait(800);
      const splitText = document.getElementById('resSplit')?.textContent || '';
      const dlBeforeSplitRedl = downloadCalls;
      document.querySelector('#resSplit [data-redownload]')?.click();
      const dlAfterSplitRedl = downloadCalls;
      document.getElementById('btnClearSplit').click();
      const splitCleared = document.getElementById('btnSplit').disabled === true;

      window.Pixnivo.downloadBlob = origDl;
      return {
        mergeOk: mergeText.includes('3 pages') && dlCountAfterMerge === 1 && dlCountAfterRedl === 2 && mergeCleared,
        mergeDetail: `pages3=${mergeText.includes('3 pages')}, dl=${dlCountAfterMerge}->${dlCountAfterRedl}, cleared=${mergeCleared}`,
        splitOk: splitText.includes('2 pages') && (dlAfterSplitRedl - dlBeforeSplitRedl) === 1 && splitCleared,
        splitDetail: `pages2=${splitText.includes('2 pages')}, redlDelta=${dlAfterSplitRedl - dlBeforeSplitRedl}, cleared=${splitCleared}`
      };
    });
    check('pdfMergeMobileE2E', pdfRes.mergeOk, pdfRes.mergeDetail);
    check('pdfSplitMobileE2E', pdfRes.splitOk, pdfRes.splitDetail);

    // 4. Verify WebP lossless EXIF/XMP stripping in EXIF Tool
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:4320/exif-metadata-viewer-remover', { waitUntil: 'networkidle2' });
    const webpRes = await page.evaluate(async () => {
      // Build minimal valid RIFF WEBP with VP8X (EXIF flag set) + VP8L + EXIF chunk
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      c.getContext('2d').fillStyle = '#f97316';
      c.getContext('2d').fillRect(0, 0, 64, 64);
      const blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.9));
      const orig = new Uint8Array(await blob.arrayBuffer());
      // Append a dummy EXIF chunk to RIFF container
      const exifPayload = new TextEncoder().encode('Exif\0\0DummyExifData!');
      const pad = exifPayload.length % 2;
      const chunk = new Uint8Array(8 + exifPayload.length + pad);
      chunk.set([0x45, 0x58, 0x49, 0x46], 0); // 'EXIF'
      new DataView(chunk.buffer).setUint32(4, exifPayload.length, true);
      chunk.set(exifPayload, 8);

      const combined = new Uint8Array(orig.length + chunk.length);
      combined.set(orig, 0);
      combined.set(chunk, orig.length);
      new DataView(combined.buffer).setUint32(4, combined.length - 8, true);

      const stripped = window.PixnivoExif.stripWebpMetadataLossless(combined);
      const hasExifBefore = new TextDecoder().decode(combined).includes('EXIF');
      const hasExifAfter = new TextDecoder().decode(stripped).includes('EXIF');
      return { ok: hasExifBefore && !hasExifAfter && stripped.length === orig.length, before: combined.length, after: stripped.length };
    });
    check('webpLosslessStrip', webpRes.ok, `before=${webpRes.before}, after=${webpRes.after}`);

    // 5. Verify exact 143 Guides count & 4 EXIF guides + sitemap
    const idxData = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'data', 'guides-index.json'), 'utf8'));
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const all4InSitemap = EXIF_GUIDES_4.every(s => sitemap.includes(`/guides/${s}/`));
    const removedGone = !sitemap.includes('does-removing-exif-data-reduce-image-quality') && !sitemap.includes('how-to-protect-privacy-when-sharing-photos-online');
    check('guideCountExactly143', idxData.totalGuides === 143 && idxData.guides.length === 143, `totalGuides=${idxData.totalGuides}`);
    check('sitemap4ExifGuidesClean', all4InSitemap && removedGone && sitemap.includes('/exif-metadata-viewer-remover'), `all4=${all4InSitemap}, cleanedExtra=${removedGone}`);

    check('zeroConsoleErrors', consoleErrors.length === 0, consoleErrors.join('; '));
    check('zeroPageErrors', pageErrors.length === 0, pageErrors.join('; '));

    const failed = results.filter(r => !r.ok);
    console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} PASSED`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
