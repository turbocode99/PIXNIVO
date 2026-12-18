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
  '.jpg': 'image/jpeg'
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

const NEW_GUIDE_SLUGS = [
  'what-is-exif-data-in-photos',
  'how-to-remove-exif-metadata-from-photos',
  'how-to-check-photo-location-and-camera-settings-exif',
  'exif-vs-iptc-vs-xmp-image-metadata',
  'does-removing-exif-data-reduce-image-quality',
  'how-to-protect-privacy-when-sharing-photos-online'
];

(async () => {
  await new Promise(r => server.listen(4310, r));
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(err.message));

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    // 1. Verify exact navigation order across key pages
    const expectedNav = ['Image Tools', 'Photo Studio', 'PDF Tools', 'AI OCR', 'AIDC Studio', 'EXIF Tools', 'Guides'];
    for (const p of ['/', '/exif-metadata-viewer-remover', '/pdf-tools', '/aidc-studio', '/guides/']) {
      await page.goto(`http://localhost:4310${p}`, { waitUntil: 'domcontentloaded' });
      const navInfo = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('#navLinks > a.nav-link:not(.nav-secondary)'));
        return links.map(a => ({
          text: a.querySelector('span')?.textContent.trim(),
          href: a.getAttribute('href'),
          current: a.getAttribute('aria-current')
        }));
      });
      const texts = navInfo.map(x => x.text);
      const orderOk = JSON.stringify(texts) === JSON.stringify(expectedNav);
      const activeOk = p !== '/exif-metadata-viewer-remover' || navInfo[5]?.current === 'page';
      check(`navOrder(${p})`, orderOk && activeOk, texts.join(' -> '));
    }

    // 2. Load EXIF page and run full Viewer + Remover E2E tests
    await page.goto('http://localhost:4310/exif-metadata-viewer-remover', { waitUntil: 'networkidle2' });

    const seo = await page.evaluate(() => ({
      title: document.title,
      desc: document.querySelector('meta[name="description"]')?.content || '',
      canonical: document.querySelector('link[rel="canonical"]')?.href || '',
      h1: document.querySelector('h1')?.textContent.trim() || '',
      hasSchema: !!document.querySelector('script[type="application/ld+json"]')
    }));
    check('exifPageSEO',
      seo.title.includes('EXIF Metadata Viewer') && seo.desc.length >= 115 && seo.canonical === 'https://pixnivo.app/exif-metadata-viewer-remover' && seo.hasSchema,
      `title="${seo.title}"`
    );

    const functional = await page.evaluate(async () => {
      const out = {};

      // Helper: create a real JPEG File with full EXIF + GPS using Canvas + piexifjs
      async function makeSampleJpeg(withExif) {
        const c = document.createElement('canvas');
        c.width = 320; c.height = 240;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#1e293b'; ctx.fillRect(0, 0, 320, 240);
        ctx.fillStyle = '#f97316'; ctx.fillRect(40, 40, 120, 120);
        const dataUrl = c.toDataURL('image/jpeg', 0.92);

        let finalDataUrl = dataUrl;
        if (withExif) {
          const zeroth = {};
          const exif = {};
          const gps = {};
          zeroth[piexif.ImageIFD.Make] = 'Apple';
          zeroth[piexif.ImageIFD.Model] = 'iPhone 15 Pro';
          zeroth[piexif.ImageIFD.Software] = 'iOS 18.1';
          zeroth[piexif.ImageIFD.DateTime] = '2026:11:15 14:32:10';
          zeroth[piexif.ImageIFD.Orientation] = 1;

          exif[piexif.ExifIFD.DateTimeOriginal] = '2026:11:15 14:32:10';
          exif[piexif.ExifIFD.ISOSpeedRatings] = 400;
          exif[piexif.ExifIFD.ExposureTime] = [1, 250];
          exif[piexif.ExifIFD.FNumber] = [18, 10];
          exif[piexif.ExifIFD.FocalLength] = [26, 1];
          exif[piexif.ExifIFD.LensModel] = 'iPhone 15 Pro back triple camera 6.765mm f/1.78';

          gps[piexif.GPSIFD.GPSLatitudeRef] = 'N';
          gps[piexif.GPSIFD.GPSLatitude] = [[37, 1], [46, 1], [2964, 100]]; // 37.7749 N
          gps[piexif.GPSIFD.GPSLongitudeRef] = 'W';
          gps[piexif.GPSIFD.GPSLongitude] = [[122, 1], [25, 1], [984, 100]]; // 122.4194 W
          gps[piexif.GPSIFD.GPSAltitudeRef] = 0;
          gps[piexif.GPSIFD.GPSAltitude] = [42, 1];

          const exifBytes = piexif.dump({ '0th': zeroth, 'Exif': exif, 'GPS': gps });
          finalDataUrl = piexif.insert(exifBytes, dataUrl);
        }

        const res = await fetch(finalDataUrl);
        const blob = await res.blob();
        return new File([blob], withExif ? 'sample_with_gps.jpg' : 'clean_no_exif.jpg', { type: 'image/jpeg' });
      }

      // Helper: create PNG with injected tEXt chunk (Software = Adobe Photoshop 2026)
      async function makePngWithTextChunk() {
        const c = document.createElement('canvas');
        c.width = 160; c.height = 120;
        const ctx = c.getContext('2d');
        ctx.fillStyle = 'rgba(249, 115, 22, 0.7)';
        ctx.fillRect(20, 20, 120, 80);
        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        const orig = new Uint8Array(await blob.arrayBuffer());

        // Build valid tEXt chunk: "Software\0Adobe Photoshop 2026"
        const keyVal = new TextEncoder().encode('Software\0Adobe Photoshop 2026');
        const chunk = new Uint8Array(12 + keyVal.length);
        const dv = new DataView(chunk.buffer);
        dv.setUint32(0, keyVal.length, false);
        chunk.set([0x74, 0x45, 0x58, 0x74], 4); // tEXt
        chunk.set(keyVal, 8);
        // CRC32 not required for our chunk reader, set 0 (browsers ignore bad CRC on non-critical tEXt, or compute simple CRC)
        const insertAt = 33; // right after 8-byte sig + 25-byte IHDR
        const combined = new Uint8Array(orig.length + chunk.length);
        combined.set(orig.subarray(0, insertAt), 0);
        combined.set(chunk, insertAt);
        combined.set(orig.subarray(insertAt), insertAt + chunk.length);
        return new File([combined], 'sample_meta.png', { type: 'image/png' });
      }

      function uploadFileToInput(file) {
        const dt = new DataTransfer();
        dt.items.add(file);
        const input = document.getElementById('exifFileInput');
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }

      const wait = ms => new Promise(r => setTimeout(r, ms));

      // TEST A: JPEG with full EXIF + GPS
      const sampleExifFile = await makeSampleJpeg(true);
      const origSize = sampleExifFile.size;
      uploadFileToInput(sampleExifFile);
      await wait(450);

      const containerText = document.getElementById('exifSectionsContainer').textContent;
      const gpsAlertVisible = !document.getElementById('exifGpsAlert').hidden;
      const gpsCoordsText = document.getElementById('exifGpsAlertCoords').textContent;
      out.viewerJpegWithExif = {
        ok: containerText.includes('Apple') && containerText.includes('iPhone 15 Pro') &&
            containerText.includes('400') && containerText.includes('1/250 s') &&
            containerText.includes('f/1.8') && containerText.includes('2026-11-15 14:32:10') &&
            gpsAlertVisible && gpsCoordsText.startsWith('37.77'),
        detail: `gpsAlert=${gpsAlertVisible}, coords=${gpsCoordsText}`
      };

      // TEST B: Search filter
      const searchIn = document.getElementById('exifSearchInput');
      searchIn.value = 'ISO';
      searchIn.dispatchEvent(new Event('input'));
      const filteredRows = document.querySelectorAll('#exifSectionsContainer .exif-row').length;
      searchIn.value = '';
      searchIn.dispatchEvent(new Event('input'));
      out.searchFilter = { ok: filteredRows >= 1 && filteredRows <= 4, detail: `rows=${filteredRows}` };

      // TEST C: Selective JPEG Removal (GPS ONLY -> GPS removed, Camera kept!)
      document.getElementById('chkRemoveAll').click(); // uncheck all
      document.getElementById('chkRemoveGps').checked = true;
      document.getElementById('chkRemoveCamera').checked = false;
      document.getElementById('chkRemoveDateTime').checked = false;
      document.getElementById('chkRemoveSoftware').checked = false;
      document.getElementById('chkRemoveOther').checked = false;
      document.getElementById('btnRemoveMetadata').click();
      await wait(400);

      const selText = document.getElementById('exifCleanDetails').textContent;
      document.getElementById('btnInspectClean').click();
      await wait(400);
      const afterSelGpsHidden = document.getElementById('exifGpsAlert').hidden;
      const afterSelText = document.getElementById('exifSectionsContainer').textContent;
      out.selectiveGpsRemoval = {
        ok: selText.includes('Verified Clean') && afterSelGpsHidden && afterSelText.includes('iPhone 15 Pro') && afterSelText.includes('No GPS location data found'),
        detail: `gpsHidden=${afterSelGpsHidden}, cameraKept=${afterSelText.includes('iPhone 15 Pro')}`
      };

      // TEST D: Full JPEG Removal (Remove ALL -> all EXIF/Camera/GPS/Date/Software gone, original untouched!)
      uploadFileToInput(sampleExifFile);
      await wait(350);
      document.getElementById('chkRemoveAll').checked = true;
      document.getElementById('chkRemoveAll').dispatchEvent(new Event('change'));
      document.getElementById('btnRemoveMetadata').click();
      await wait(400);
      const fullCleanText = document.getElementById('exifCleanDetails').textContent;
      document.getElementById('btnInspectClean').click();
      await wait(400);
      const afterFullText = document.getElementById('exifSectionsContainer').textContent;
      const origStillIntact = sampleExifFile.size === origSize;
      out.fullJpegRemoval = {
        ok: fullCleanText.includes('Verified Clean') && !afterFullText.includes('iPhone 15 Pro') &&
            afterFullText.includes('No GPS location data found') && afterFullText.includes('320 × 240 px') && origStillIntact,
        detail: `verified=${fullCleanText.includes('Verified Clean')}, dimsPreserved=${afterFullText.includes('320 × 240 px')}, origIntact=${origStillIntact}`
      };

      // TEST E: PNG with tEXt metadata -> lossless strip & verify
      const pngFile = await makePngWithTextChunk();
      uploadFileToInput(pngFile);
      await wait(350);
      const pngBefore = document.getElementById('exifSectionsContainer').textContent;
      document.getElementById('btnRemoveMetadata').click();
      await wait(350);
      const pngVerify = document.getElementById('exifCleanDetails').textContent;
      document.getElementById('btnInspectClean').click();
      await wait(350);
      const pngAfter = document.getElementById('exifSectionsContainer').textContent;
      out.pngLosslessStrip = {
        ok: pngBefore.includes('Adobe Photoshop 2026') && pngVerify.includes('Verified Clean') && !pngAfter.includes('Adobe Photoshop 2026'),
        detail: `detected=${pngBefore.includes('Adobe Photoshop 2026')}, stripped=${!pngAfter.includes('Adobe Photoshop 2026')}`
      };

      // TEST F: Image with NO EXIF
      const cleanFile = await makeSampleJpeg(false);
      uploadFileToInput(cleanFile);
      await wait(350);
      const cleanBadges = document.getElementById('exifSummaryBadges').textContent;
      out.cleanImageNoExif = {
        ok: cleanBadges.includes('No GPS Found') && cleanBadges.includes('No EXIF Metadata'),
        detail: cleanBadges
      };

      // TEST G: Unsupported file (.txt)
      const badFile = new File(['hello world'], 'notes.txt', { type: 'text/plain' });
      uploadFileToInput(badFile);
      await wait(250);
      const errVisible1 = !document.getElementById('exifError').hidden;
      const errText1 = document.getElementById('exifErrorMsg').textContent;
      out.unsupportedFileError = { ok: errVisible1 && errText1.includes('Unsupported'), detail: errText1 };

      // TEST H: Corrupted JPEG file
      const corruptFile = new File([new Uint8Array([0x00, 0x11, 0x22, 0x33, 0x44, 0x55])], 'broken.jpg', { type: 'image/jpeg' });
      uploadFileToInput(corruptFile);
      await wait(250);
      const errVisible2 = !document.getElementById('exifError').hidden;
      const errText2 = document.getElementById('exifErrorMsg').textContent;
      out.corruptedFileError = { ok: errVisible2 && errText2.toLowerCase().includes('damaged'), detail: errText2 };

      return out;
    });

    for (const [k, v] of Object.entries(functional)) {
      check(k, v.ok, v.detail);
    }

    // 3. Mobile responsiveness check (375x812)
    await page.setViewport({ width: 375, height: 812 });
    await page.goto('http://localhost:4310/exif-metadata-viewer-remover', { waitUntil: 'networkidle2' });
    const mobileOk = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth
    }));
    check('mobileLayoutNoOverflow', mobileOk.overflow, `scrollW=${mobileOk.scrollW}, innerW=${mobileOk.innerW}`);

    // 4. Verify all 6 new EXIF guides exist, load HTTP 200, have valid SEO & tool links
    await page.setViewport({ width: 1440, height: 900 });
    for (const slug of NEW_GUIDE_SLUGS) {
      const resp = await page.goto(`http://localhost:4310/guides/${slug}/`, { waitUntil: 'domcontentloaded' });
      const gInfo = await page.evaluate(() => ({
        h1: document.querySelector('h1')?.textContent.trim() || '',
        title: document.title,
        desc: document.querySelector('meta[name="description"]')?.content || '',
        canonical: document.querySelector('link[rel="canonical"]')?.href || '',
        hasToolLink: !!document.querySelector('a[href="/exif-metadata-viewer-remover"]')
      }));
      check(`guide(${slug})`,
        resp.status() === 200 && gInfo.h1.length > 10 && gInfo.desc.length >= 115 && gInfo.hasToolLink,
        `status=${resp.status()}, toolLink=${gInfo.hasToolLink}`
      );
    }

    // 5. Sitemap & guides-index.json check
    const sitemapXml = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const sitemapHasTool = sitemapXml.includes('https://pixnivo.app/exif-metadata-viewer-remover');
    const sitemapHasAllGuides = NEW_GUIDE_SLUGS.every(s => sitemapXml.includes(`https://pixnivo.app/guides/${s}/`));
    check('sitemapUpdated', sitemapHasTool && sitemapHasAllGuides, `tool=${sitemapHasTool}, all6Guides=${sitemapHasAllGuides}`);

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
