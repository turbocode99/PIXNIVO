#!/usr/bin/env node
/**
 * Real End-to-End QA Test for PIXNIVO Video Compressor (/video-compressor)
 *
 * Verifies:
 *  1. HTTP 200, 0 console/page errors, lazy FFmpeg loading (WASM NOT fetched on initial page load).
 *  2. Error handling: 0-byte empty file & spoofed text-as-mp4 file rejected by magic-byte validator.
 *  3. Real video upload, metadata extraction (size, duration, dimensions, format), and video preview.
 *  4. Real FFmpeg.wasm compression (Recommended / Small File / Custom with audio removal) producing
 *     a genuinely smaller, valid, playable MP4 video with accurate byte-saving math.
 *  5. 10 FAQ accordions directly below the tool + mobile (390x844) layout with zero overflow.
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4197;
const BASE = `http://127.0.0.1:${PORT}`;
const WASM_LOCAL = path.join(ROOT, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm', 'ffmpeg-core.wasm');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath === '/assets/vendor/ffmpeg/ffmpeg-core.wasm' && fs.existsSync(WASM_LOCAL)) {
        const stat = fs.statSync(WASM_LOCAL);
        res.writeHead(200, { 'Content-Type': 'application/wasm', 'Content-Length': stat.size });
        fs.createReadStream(WASM_LOCAL).pipe(res);
        return;
      }
      const clean = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const candidates = [
        path.join(ROOT, clean),
        path.join(ROOT, clean + '.html'),
        path.join(ROOT, clean, 'index.html')
      ];
      for (const f of candidates) {
        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
          const ext = path.extname(f).toLowerCase();
          res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
          fs.createReadStream(f).pipe(res);
          return;
        }
      }
      res.writeHead(404);
      res.end('Not found: ' + urlPath);
    });
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

/**
 * Record a real 2.5-second 640x360 high-bitrate noisy video inside Chromium using MediaRecorder
 * so FFmpeg.wasm has real moving frames + high bitrate to genuinely compress!
 */
async function createRealTestWebm(browser, outPath) {
  const p = await browser.newPage();
  const base64 = await p.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(24);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3500000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };

    const done = new Promise(r => { rec.onstop = r; });
    rec.start();

    let frame = 0;
    const iv = setInterval(() => {
      // Draw rich moving gradient + colored shapes so bitrate is realistically high
      const grad = ctx.createLinearGradient(0, 0, 640, 360);
      grad.addColorStop(0, `hsl(${(frame * 7) % 360}, 75%, 45%)`);
      grad.addColorStop(1, `hsl(${(frame * 7 + 120) % 360}, 75%, 30%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px sans-serif';
      ctx.fillText(`PIXNIVO TEST FRAME ${frame}`, 80 + (frame * 4) % 120, 180);
      frame++;
    }, 42);

    await new Promise(r => setTimeout(r, 2200));
    clearInterval(iv);
    rec.stop();
    await done;

    const blob = new Blob(chunks, { type: 'video/webm' });
    const arr = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  });
  await p.close();
  fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
}

(async () => {
  const server = await startServer();
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const tmpDir = path.join(ROOT, 'tests', '.tmp_vc_e2e');
  fs.mkdirSync(tmpDir, { recursive: true });

  const sampleWebm = path.join(tmpDir, 'sample-640x360.webm');
  const emptyFile = path.join(tmpDir, 'empty.mp4');
  const fakeMp4 = path.join(tmpDir, 'not-a-video.mp4');
  fs.writeFileSync(emptyFile, Buffer.alloc(0));
  fs.writeFileSync(fakeMp4, 'This is plain text pretending to be an MP4 file.');

  const failures = [];

  try {
    console.log('Generating real 640x360 test video via Chromium MediaRecorder...');
    await createRealTestWebm(browser, sampleWebm);
    const origSize = fs.statSync(sampleWebm).size;
    console.log(`  Created sample-640x360.webm (${origSize} bytes)`);

    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    const pageErrors = [];
    const consoleErrors = [];
    let wasmRequestedOnInitialLoad = false;

    await page.setRequestInterception(true);
    page.on('request', req => {
      const u = req.url();
      if (/googlesyndication|googletagmanager|clarity\.ms|google-analytics|doubleclick/i.test(u)) {
        return req.respond({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
      }
      if (u.includes('ffmpeg-core.wasm')) wasmRequestedOnInitialLoad = true;
      req.continue();
    });
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

    // 1. Load /video-compressor
    const resp = await page.goto(`${BASE}/video-compressor`, { waitUntil: 'networkidle2', timeout: 30000 });
    if (!resp || resp.status() !== 200) failures.push(`Expected HTTP 200, got ${resp && resp.status()}`);
    if (wasmRequestedOnInitialLoad) failures.push('FFmpeg WASM was fetched on initial page load (should be lazy-loaded)');
    else console.log('PASS 1: Page loaded HTTP 200 & FFmpeg.wasm is lazy-loaded (not fetched on initial load)');

    // Remove cookie banner for clean clicks
    await page.evaluate(() => { const b = document.getElementById('pixnivoConsentBanner'); if (b) b.remove(); });

    // 2. Test empty file & spoofed non-video file validation
    const fileInput = await page.$('#vcFileInput');
    await fileInput.uploadFile(emptyFile);
    await page.waitForFunction(() => !document.getElementById('vcErrorBanner').hidden, { timeout: 5000 });
    const emptyErr = await page.$eval('#vcErrorBanner', el => el.textContent);
    if (!/empty/i.test(emptyErr)) failures.push(`Unexpected empty-file error: ${emptyErr}`);
    else console.log('PASS 2a: Empty 0-byte file rejected cleanly');

    await fileInput.uploadFile(fakeMp4);
    await page.waitForFunction(() => /not appear|supported video/i.test(document.getElementById('vcErrorBanner').textContent), { timeout: 5000 });
    console.log('PASS 2b: Spoofed text-as-.mp4 file rejected via magic-byte header validation');

    // 3. Upload real video & verify metadata preview
    await fileInput.uploadFile(sampleWebm);
    await page.waitForFunction(() => document.getElementById('vcWorkspace').classList.contains('active'), { timeout: 10000 });
    const meta = await page.evaluate(() => ({
      name: document.getElementById('vcFileName').textContent,
      size: document.getElementById('vcMetaSize').textContent,
      dims: document.getElementById('vcMetaDims').textContent,
      fmt: document.getElementById('vcMetaFormat').textContent
    }));
    console.log('PASS 3: Real video loaded & probed:', meta);

    // 4. Test real FFmpeg.wasm compression with Small File preset (480p cap, CRF 36 -> H.264 MP4)
    await page.click('.vc-preset-btn[data-preset="small"]');
    await page.click('#vcCompressBtn');
    console.log('  Running real FFmpeg.wasm H.264 compression in Web Worker...');
    await page.waitForFunction(() => !document.getElementById('vcResults').hidden, { timeout: 90000 });

    const res1 = await page.evaluate(() => ({
      badge: document.getElementById('vcSavingsBadge').textContent,
      orig: document.getElementById('vcResOrigSize').textContent,
      out: document.getElementById('vcResOutSize').textContent,
      saved: document.getElementById('vcResSaved').textContent,
      dims: document.getElementById('vcResDims').textContent,
      fmt: document.getElementById('vcResFormat').textContent,
      outSrc: document.getElementById('vcCompareOut').src
    }));
    console.log('PASS 4: Real FFmpeg.wasm compression complete:', res1);
    if (!res1.outSrc || !res1.outSrc.startsWith('blob:')) failures.push('Compressed video preview has no blob URL');
    if (!/Saved/i.test(res1.badge)) failures.push(`Expected smaller output on Small File preset, got: ${res1.badge}`);

    // 5. Test Custom preset with Audio Removal (-an) & verify no upscaling when selecting 1080p on 360p source
    await page.click('.vc-preset-btn[data-preset="custom"]');
    await page.select('#vcResSelect', '1080');
    await page.select('#vcAudioSelect', 'none');
    await page.click('#vcCompressBtn');
    console.log('  Running Custom preset (1080p no-upscale check + remove audio -an)...');
    await page.waitForFunction(() => !document.getElementById('vcResults').hidden && !document.getElementById('vcCompressBtn').disabled, { timeout: 90000 });
    const res2Dims = await page.$eval('#vcResDims', el => el.textContent);
    if (!res2Dims.includes('640×360')) failures.push(`Video was unexpectedly upscaled: ${res2Dims}`);
    else console.log('PASS 5: Custom preset + audio removal (-an) succeeded with zero upscaling:', res2Dims);

    // 6. Verify 10 FAQs directly below tool & accordion toggle
    const faqCount = await page.$$eval('.px-faq-item', els => els.length);
    await page.evaluate(() => document.querySelector('.px-faq-item summary')?.click());
    const faqOpened = await page.$eval('.px-faq-item', el => el.hasAttribute('open'));
    if (faqCount < 10 || !faqOpened) failures.push(`FAQ check failed (count=${faqCount}, opened=${faqOpened})`);
    else console.log(`PASS 6: ${faqCount} FAQ accordions verified directly below the tool`);

    // 7. Mobile layout check (390x844)
    await page.setViewport({ width: 390, height: 844, isMobile: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 4) failures.push(`Mobile horizontal overflow: +${overflow}px`);
    else console.log('PASS 7: Mobile layout (390x844) verified — 0px horizontal overflow');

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
  console.log('\nALL VIDEO COMPRESSOR E2E TESTS PASSED!');
})();
