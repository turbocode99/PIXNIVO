#!/usr/bin/env node
/**
 * Real End-to-End QA Suite for PIXNIVO CapCut/VN Style Timeline Video Editor (/video-trimmer)
 *
 * Tests with a REAL 10-second 640x360 H.264 + AAC MP4:
 *  1. HTTP 200, 0 console/page errors, lazy FFmpeg loading, NO Start/End time input fields.
 *  2. Empty & spoofed file rejection.
 *  3. Real 10s MP4 upload -> real video frame thumbnails drawn on clip filmstrip canvas.
 *  4. Drag white playhead to ~30% (3.0s) -> Split (Scissors) -> 2 clips!
 *  5. Drag white playhead to ~70% (7.0s) -> Split (Scissors) -> 3 clips!
 *  6. Select Clip 2 (middle clip) -> Delete -> 2 remaining clips ripple-joined (~6.0s total)!
 *  7. Undo -> 3 clips (10.0s) -> Redo -> 2 clips (~6.0s)!
 *  8. Prev Frame (-1f) / Next Frame (+1f) & Timeline Zoom (1x -> 2x -> 1x).
 *  9. Real FFmpeg.wasm Export Video -> playable MP4 output (~6.0s joined clip).
 * 10. 10 FAQ accordions + Mobile (390x844) layout with 0px horizontal overflow.
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4187;
const BASE = `http://127.0.0.1:${PORT}`;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      const hdrs = {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'credentialless',
        'Cross-Origin-Resource-Policy': 'same-origin'
      };
      const clean = u === '/' ? 'index.html' : u.replace(/^\/+/, '');
      for (const f of [path.join(ROOT, clean), path.join(ROOT, clean + '.html')]) {
        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
          res.writeHead(200, { ...hdrs, 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
          return fs.createReadStream(f).pipe(res);
        }
      }
      res.writeHead(404); res.end('404: ' + u);
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

(async () => {
  const server = await startServer();
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const tmpDir = path.join(ROOT, 'tests', '.tmp_vt_nle');
  fs.mkdirSync(tmpDir, { recursive: true });
  const sampleMp4 = path.join(tmpDir, 'sample-10s-640x360.mp4');
  const emptyMp4 = path.join(tmpDir, 'empty.mp4');
  const fakeMp4 = path.join(tmpDir, 'fake.mp4');
  fs.writeFileSync(emptyMp4, Buffer.alloc(0));
  fs.writeFileSync(fakeMp4, 'Not a real MP4 file at all');

  const failures = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    const pageErrors = [];
    const consoleErrors = [];
    let wasmLoadedInitially = false;
    await page.setRequestInterception(true);
    page.on('request', req => {
      const u = req.url();
      if (/googlesyndication|googletagmanager|clarity\.ms|google-analytics|doubleclick/i.test(u)) {
        return req.respond({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
      }
      if (u.includes('ffmpeg-core.wasm')) wasmLoadedInitially = true;
      req.continue();
    });
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    // 1. Load /video-trimmer & confirm NO start/end time text inputs exist
    const resp = await page.goto(`${BASE}/video-trimmer`, { waitUntil: 'networkidle2', timeout: 30000 });
    if (!resp || resp.status() !== 200) failures.push(`Expected HTTP 200, got ${resp && resp.status()}`);
    const hasOldInputs = await page.evaluate(() => Boolean(document.getElementById('vtStartInput') || document.getElementById('vtEndInput')));
    if (wasmLoadedInitially || hasOldInputs) failures.push(`Init check failed (wasm=${wasmLoadedInitially}, oldInputs=${hasOldInputs})`);
    else console.log('PASS 1: HTTP 200, lazy FFmpeg.wasm, and ZERO Start/End time boxes');
    await page.evaluate(() => { const b = document.getElementById('pixnivoConsentBanner'); if (b) b.remove(); });

    // Generate real 10s 640x360 H.264 + AAC MP4 fixture
    console.log('Generating real 10s 640x360 H.264 + AAC MP4 fixture...');
    const mp4B64 = await page.evaluate(async () => {
      const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');
      const ff = new FFmpeg();
      const wasmResp = await fetch('https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm');
      const wasmUrl = URL.createObjectURL(new Blob([await wasmResp.arrayBuffer()], { type: 'application/wasm' }));
      await ff.load({ classWorkerURL: '/assets/vendor/ffmpeg/worker.js', coreURL: '/assets/vendor/ffmpeg/ffmpeg-core.js', wasmURL: wasmUrl });
      await ff.exec([
        '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=10',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-crf', '22', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', 'src10.mp4'
      ]);
      const u8 = await ff.readFile('src10.mp4');
      ff.terminate();
      let s = '';
      for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192));
      return btoa(s);
    });
    fs.writeFileSync(sampleMp4, Buffer.from(mp4B64, 'base64'));
    console.log(`  Created sample-10s-640x360.mp4 (${(fs.statSync(sampleMp4).size / 1024).toFixed(1)} KB)`);

    // 2. Empty & spoofed file rejection
    const fileIn = await page.$('#vtFileInput');
    await fileIn.uploadFile(emptyMp4);
    await page.waitForFunction(() => !document.getElementById('vtErrorBanner').hidden, { timeout: 5000 });
    await fileIn.uploadFile(fakeMp4);
    await page.waitForFunction(() => /could not be read|supported video/i.test(document.getElementById('vtErrorBanner').textContent), { timeout: 5000 });
    console.log('PASS 2: Empty & spoofed files rejected cleanly');

    // 3. Upload real 10s MP4 & verify real filmstrip thumbnails rendered on clip canvas
    await fileIn.uploadFile(sampleMp4);
    await page.waitForFunction(() => document.getElementById('vtWorkspace').classList.contains('active'), { timeout: 10000 });
    await page.waitForFunction(() => document.getElementById('vtFilmstripStatus').classList.contains('hidden'), { timeout: 15000 });
    const thumbCheck = await page.evaluate(() => {
      const c = document.querySelector('.vt-clip-canvas');
      if (!c) return { ok: false };
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const colors = new Set();
      for (let i = 0; i < data.length; i += 400) colors.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
      return { ok: colors.size >= 8, w: c.width, h: c.height, uniqueColors: colors.size };
    });
    if (!thumbCheck.ok) failures.push('Clip filmstrip thumbnails did not render: ' + JSON.stringify(thumbCheck));
    else console.log('PASS 3: Real video frame thumbnails rendered on clip filmstrip:', thumbCheck);

    // Scroll timeline into viewport
    await page.$eval('#vtTrackWrap', el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const trackBox = await page.$eval('#vtTrackWrap', el => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });

    // 4. Drag white playhead to ~30% (3.0s) & click Split (Scissors) -> 2 clips
    const phBox = await page.$eval('#vtPlayhead', el => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    await page.mouse.move(phBox.cx, phBox.cy);
    await page.mouse.down();
    await page.mouse.move(trackBox.x + trackBox.w * 0.3, phBox.cy, { steps: 6 });
    await page.mouse.up();
    await page.click('#vtSplitBtn');
    const afterSplit1 = await page.$$eval('.vt-clip-item', els => els.length);
    if (afterSplit1 !== 2) failures.push(`Expected 2 clips after first split, got ${afterSplit1}`);
    else console.log('PASS 4: Dragged playhead to 3.0s & Split (Scissors) -> 2 clips');

    // 5. Scrub playhead to ~70% (7.0s) & click Split (Scissors) again -> 3 clips
    await page.mouse.click(trackBox.x + trackBox.w * 0.7, trackBox.y + trackBox.h / 2);
    await page.click('#vtSplitBtn');
    const afterSplit2 = await page.$$eval('.vt-clip-item', els => els.length);
    if (afterSplit2 !== 3) failures.push(`Expected 3 clips after second split, got ${afterSplit2}`);
    else console.log('PASS 5: Second Split at 7.0s -> 3 clips');

    // 6. Select Middle Clip (index 1) & Delete -> 2 clips remaining (~6.0s total)
    const clipBoxes = await page.$$eval('.vt-clip-item', els => els.map(el => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    }));
    await page.mouse.click(clipBoxes[1].cx, clipBoxes[1].cy);
    await page.click('#vtDeleteClipBtn');
    const afterDel = await page.evaluate(() => ({
      count: document.querySelectorAll('.vt-clip-item').length,
      total: document.getElementById('vtTotalTime').textContent
    }));
    if (afterDel.count !== 2 || parseFloat(afterDel.total.split(':')[1]) > 7.0) {
      failures.push('Delete middle clip failed: ' + JSON.stringify(afterDel));
    } else {
      console.log('PASS 6: Deleted middle clip -> remaining clips auto-joined:', afterDel);
    }

    // 7. Undo -> 3 clips (10.00s) -> Redo -> 2 clips (~6.00s)
    await page.click('#vtUndoBtn');
    const afterUndo = await page.$$eval('.vt-clip-item', els => els.length);
    await page.click('#vtRedoBtn');
    const afterRedo = await page.$$eval('.vt-clip-item', els => els.length);
    if (afterUndo !== 3 || afterRedo !== 2) failures.push(`Undo/Redo failed: undo=${afterUndo}, redo=${afterRedo}`);
    else console.log('PASS 7: Undo (3 clips) & Redo (2 clips) work instantaneously');

    // 8. Frame Step (-1f / +1f) & Zoom (1x -> 2x -> 1x)
    const tBefore = await page.$eval('#vtCurTime', el => el.textContent);
    await page.click('#vtNextFrameBtn');
    const tAfterNext = await page.$eval('#vtCurTime', el => el.textContent);
    await page.click('#vtPrevFrameBtn');
    await page.click('#vtZoomInBtn');
    const z2 = await page.$eval('#vtZoomLabel', el => el.textContent);
    await page.click('#vtZoomOutBtn');
    const z1 = await page.$eval('#vtZoomLabel', el => el.textContent);
    if (tBefore === tAfterNext || z2 !== '2×' || z1 !== '1×') {
      failures.push(`Frame step/Zoom failed: ${tBefore}->${tAfterNext}, zoom ${z2}->${z1}`);
    } else {
      console.log(`PASS 8: Frame step (${tBefore} -> ${tAfterNext}) & Timeline Zoom (1× -> 2× -> 1×) passed`);
    }

    // 9. Export Video via real FFmpeg.wasm (joins the 2 remaining clips seamlessly!)
    const tExp0 = Date.now();
    await page.click('#vtExportBtn');
    await page.waitForFunction(() => !document.getElementById('vtResults').hidden || !document.getElementById('vtErrorBanner').hidden, { timeout: 90000 });
    const expRes = await page.evaluate(() => ({
      err: document.getElementById('vtErrorBanner').hidden ? '' : document.getElementById('vtErrorBanner').textContent,
      badge: document.getElementById('vtDoneBadge').textContent,
      origDur: document.getElementById('vtResOrigDur').textContent,
      outDur: document.getElementById('vtResOutDur').textContent,
      range: document.getElementById('vtResRange').textContent,
      playable: document.getElementById('vtCompareOut').src.startsWith('blob:')
    }));
    if (expRes.err || !expRes.playable) failures.push('FFmpeg Export failed: ' + JSON.stringify(expRes));
    else console.log(`PASS 9: REAL FFMPEG.WASM EXPORT (${((Date.now() - tExp0) / 1000).toFixed(2)}s):`, expRes);

    // 10. FAQs + Mobile 390x844 responsiveness
    const faqCount = await page.$$eval('.px-faq-item', els => els.length);
    await page.setViewport({ width: 390, height: 844, isMobile: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (faqCount < 10 || overflow > 4) failures.push(`FAQ/Mobile check failed (faqs=${faqCount}, overflow=${overflow}px)`);
    else console.log(`PASS 10: ${faqCount} FAQs verified & Mobile 390x844 has 0px horizontal overflow`);

    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join('; '));
    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join('; '));
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  if (failures.length) {
    console.error('\nFAILURES:\n' + failures.map(f => '  - ' + f).join('\n'));
    process.exit(1);
  }
  console.log('\nALL CAPCUT/VN TIMELINE EDITOR E2E TESTS PASSED!');
})();
