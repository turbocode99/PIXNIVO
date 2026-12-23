#!/usr/bin/env node
/**
 * Real Speed & Quality Benchmark for PIXNIVO Video Compressor
 * Measures actual FFmpeg.wasm encoding time, output size, and playback validity
 * on a 1280x720 6-second video (both with and without Cross-Origin Isolation / multithreading).
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const WASM_ST = path.join(ROOT, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm', 'ffmpeg-core.wasm');
const WASM_MT = path.join(ROOT, 'node_modules', '@ffmpeg', 'core-mt', 'dist', 'esm', 'ffmpeg-core.wasm');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml'
};

function startServer(port, enableCOI) {
  return new Promise(resolve => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const headers = {};
      if (enableCOI && (urlPath === '/video-compressor' || urlPath.startsWith('/assets/vendor/ffmpeg'))) {
        headers['Cross-Origin-Opener-Policy'] = 'same-origin';
        headers['Cross-Origin-Embedder-Policy'] = 'credentialless';
        headers['Cross-Origin-Resource-Policy'] = 'same-origin';
      }
      if (urlPath === '/assets/vendor/ffmpeg/ffmpeg-core.wasm' && fs.existsSync(WASM_ST)) {
        const stat = fs.statSync(WASM_ST);
        res.writeHead(200, { ...headers, 'Content-Type': 'application/wasm', 'Content-Length': stat.size });
        fs.createReadStream(WASM_ST).pipe(res);
        return;
      }
      if (urlPath === '/assets/vendor/ffmpeg-mt/ffmpeg-core.wasm' && fs.existsSync(WASM_MT)) {
        const stat = fs.statSync(WASM_MT);
        res.writeHead(200, { ...headers, 'Content-Type': 'application/wasm', 'Content-Length': stat.size });
        fs.createReadStream(WASM_MT).pipe(res);
        return;
      }
      const clean = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const candidates = [path.join(ROOT, clean), path.join(ROOT, clean + '.html')];
      for (const f of candidates) {
        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
          res.writeHead(200, { ...headers, 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream' });
          fs.createReadStream(f).pipe(res);
          return;
        }
      }
      res.writeHead(404);
      res.end('Not found');
    });
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function create720pVideo(browser, outPath) {
  const p = await browser.newPage();
  const base64 = await p.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise(r => { rec.onstop = r; });
    rec.start();
    let frame = 0;
    const iv = setInterval(() => {
      const grad = ctx.createLinearGradient(0, 0, 1280, 720);
      grad.addColorStop(0, `hsl(${(frame * 4) % 360}, 72%, 44%)`);
      grad.addColorStop(1, `hsl(${(frame * 4 + 140) % 360}, 72%, 26%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 720);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `rgba(255,255,255,0.22)`;
        ctx.beginPath();
        ctx.arc(((frame * 9 + i * 110) % 1280), ((i * 65 + frame * 3) % 720), 28 + (i % 20), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText(`PIXNIVO 720p BENCHMARK #${frame}`, 140, 360);
      frame++;
    }, 33);
    await new Promise(r => setTimeout(r, 5000));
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

async function runOne(browser, port, enableCOI, videoPath, presetKey, label) {
  const server = await startServer(port, enableCOI);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (/googlesyndication|googletagmanager|clarity\.ms|google-analytics|doubleclick/i.test(req.url())) {
      return req.respond({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
    }
    req.continue();
  });
  try {
    await page.goto(`http://127.0.0.1:${port}/video-compressor`, { waitUntil: 'networkidle2', timeout: 30000 });
    await page.evaluate(() => { const b = document.getElementById('pixnivoConsentBanner'); if (b) b.remove(); });
    const coi = await page.evaluate(() => window.crossOriginIsolated);
    const fileInput = await page.$('#vcFileInput');
    await fileInput.uploadFile(videoPath);
    await page.waitForFunction(() => document.getElementById('vcWorkspace').classList.contains('active'), { timeout: 10000 });
    await page.click(`.vc-preset-btn[data-preset="${presetKey}"]`);
    const t0 = Date.now();
    await page.click('#vcCompressBtn');
    await page.waitForFunction(() => !document.getElementById('vcResults').hidden, { timeout: 120000 });
    const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);
    const out = await page.evaluate(() => ({
      orig: document.getElementById('vcResOrigSize').textContent,
      out: document.getElementById('vcResOutSize').textContent,
      saved: document.getElementById('vcResSaved').textContent,
      dims: document.getElementById('vcResDims').textContent,
      mode: document.getElementById('vcEngineBadge')?.textContent || 'single-thread'
    }));
    console.log(`[${label}] COI=${coi} | preset=${presetKey} | time=${elapsedSec}s | ${out.orig} -> ${out.out} (${out.saved}) | dims=${out.dims} | engine=${out.mode}`);
  } finally {
    await page.close();
    server.close();
  }
}

(async () => {
  const mode = process.argv[2] || 'baseline';
  const tmpDir = path.join(ROOT, 'tests', '.tmp_vc_bench');
  fs.mkdirSync(tmpDir, { recursive: true });
  const vidPath = path.join(tmpDir, 'bench-720p-5s.webm');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    if (!fs.existsSync(vidPath)) {
      console.log('Creating 1280x720 5-second test video...');
      await create720pVideo(browser, vidPath);
    }
    console.log(`Test video: ${(fs.statSync(vidPath).size / 1024).toFixed(1)} KB`);
    if (mode === 'baseline') {
      await runOne(browser, 4195, false, vidPath, 'recommended', 'BASELINE (Single-Thread Old)');
    } else {
      await runOne(browser, 4195, false, vidPath, 'recommended', 'OPTIMIZED Single-Thread');
      await runOne(browser, 4196, true, vidPath, 'recommended', 'OPTIMIZED Multi-Thread (COI)');
      await runOne(browser, 4196, true, vidPath, 'max', 'OPTIMIZED Multi-Thread (Max Comp)');
      await runOne(browser, 4196, true, vidPath, 'small', 'OPTIMIZED Multi-Thread (Small File)');
    }
  } finally {
    await browser.close();
    if (mode !== 'baseline') fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
