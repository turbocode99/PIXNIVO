/**
 * PIXNIVO Video Compressor — Optimized 100% Browser-Based FFmpeg.wasm Engine
 *
 * Speed & Architecture Highlights:
 * - Automatic Multithreading: Uses @ffmpeg/core-mt (pthreads + SharedArrayBuffer) when
 *   cross-origin isolation is active, with automatic single-thread fallback on Safari/mobile.
 * - Zero-Copy Input (WORKERFS): Mounts the selected File directly into FFmpeg's worker FS
 *   without duplicating gigabytes into JS + MEMFS RAM.
 * - Smart Fast Encoding: Uses tuned ultrafast/superfast H.264 presets, skips redundant
 *   swscale filters when resolution is original & already even, and stream-copies compatible
 *   audio by default on Recommended & High Quality.
 * - Fast WebM Option: Supports both WebM (VP8 — Fast) and WebM (VP9 — Smaller).
 * - Honest Progress & ETA: Calculates real remaining time only after >= 8% progress & >= 2s elapsed.
 */

import { isWebCodecsAvailable, compressWithWebCodecs } from '/assets/js/webcodecs-compressor.js?v=20261223_mobile';

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const WARN_SIZE_BYTES = (IS_MOBILE ? 200 : 500) * 1024 * 1024;
const MAX_SIZE_BYTES = (IS_MOBILE ? 512 : 1024) * 1024 * 1024;

const CAN_MULTITHREAD =
  typeof window !== 'undefined' &&
  window.crossOriginIsolated === true &&
  typeof SharedArrayBuffer !== 'undefined';

// Cap encoder threads at 4 (with decoder fixed at 1 thread) so @ffmpeg/core-mt never starves its Emscripten pthread pool
const WORKER_THREADS = CAN_MULTITHREAD
  ? Math.max(2, Math.min(navigator.hardwareConcurrency || 4, 4))
  : 1;

const WASM_SOURCES_MT = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.10/dist/esm/ffmpeg-core.wasm',
  'https://unpkg.com/@ffmpeg/core-mt@0.12.10/dist/esm/ffmpeg-core.wasm'
];

const WASM_SOURCES_ST = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm',
  'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm'
];

const SUPPORTED_EXTS = new Set(['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v']);

const PRESETS = {
  recommended: {
    label: 'Recommended',
    crf: 28,
    speed: 'superfast',
    resolution: 'original',
    format: 'mp4',
    fps: 'original',
    audio: 'keep'
  },
  max: {
    label: 'Maximum Compression',
    crf: 32,
    speed: 'superfast',
    resolution: '720',
    format: 'mp4',
    fps: '30',
    audio: 'aac-96'
  },
  high: {
    label: 'High Quality',
    crf: 22,
    speed: 'superfast',
    resolution: 'original',
    format: 'mp4',
    fps: 'original',
    audio: 'keep'
  },
  small: {
    label: 'Small File',
    crf: 35,
    speed: 'ultrafast',
    resolution: '480',
    format: 'mp4',
    fps: '24',
    audio: 'aac-64'
  },
  custom: {
    label: 'Custom'
  }
};

// State
let currentFile = null;
let currentMeta = { width: 0, height: 0, duration: 0, formatLabel: 'Unknown', ext: 'mp4' };
let origObjectUrl = null;
let outObjectUrl = null;
let outBlob = null;
let outFilename = '';
let activePreset = 'recommended';

let ffmpegInstance = null;
let ffmpegIsMt = false;
let cachedWasmBlobUrlMt = null;
let cachedWasmBlobUrlSt = null;
let isCompressing = false;
let cancelRequested = false;
let activeXhr = null;
let elapsedTimer = null;

// DOM refs
const dropzone = $('vcDropzone');
const fileInput = $('vcFileInput');
const browseBtn = $('vcBrowseBtn');
const errorBanner = $('vcErrorBanner');
const warnBanner = $('vcWarnBanner');
const engineBadge = $('vcEngineBadge');
const workspace = $('vcWorkspace');
const previewVideo = $('vcPreviewVideo');
const fileNameEl = $('vcFileName');
const metaSizeEl = $('vcMetaSize');
const metaDurationEl = $('vcMetaDuration');
const metaDimsEl = $('vcMetaDims');
const metaFormatEl = $('vcMetaFormat');
const replaceBtn = $('vcReplaceBtn');
const removeBtn = $('vcRemoveBtn');

const presetButtons = Array.from(document.querySelectorAll('.vc-preset-btn'));
const advDetails = $('vcAdvanced');
const qualitySelect = $('vcQualitySelect');
const crfField = $('vcCrfField');
const crfRange = $('vcCrfRange');
const crfVal = $('vcCrfVal');
const resSelect = $('vcResSelect');
const formatSelect = $('vcFormatSelect');
const fpsSelect = $('vcFpsSelect');
const audioSelect = $('vcAudioSelect');
const settingsWarn = $('vcSettingsWarn');

const compressBtn = $('vcCompressBtn');
const cancelBtn = $('vcCancelBtn');
const progressCard = $('vcProgressCard');
const progressStatus = $('vcProgressStatus');
const progressPct = $('vcProgressPct');
const progressFill = $('vcProgressFill');
const progressMetaLeft = $('vcProgressMetaLeft');
const progressMetaRight = $('vcProgressMetaRight');

const resultsSection = $('vcResults');
const savingsBadge = $('vcSavingsBadge');
const resultsNotice = $('vcResultsNotice');
const resOrigSize = $('vcResOrigSize');
const resOutSize = $('vcResOutSize');
const resSaved = $('vcResSaved');
const resDims = $('vcResDims');
const resDuration = $('vcResDuration');
const resFormat = $('vcResFormat');
const compareOrigVideo = $('vcCompareOrig');
const compareOutVideo = $('vcCompareOut');
const compareOrigMeta = $('vcCompareOrigMeta');
const compareOutMeta = $('vcCompareOutMeta');
const downloadBtn = $('vcDownloadBtn');
const anotherBtn = $('vcAnotherBtn');
const resetBtn = $('vcResetBtn');

// Update engine badge with real runtime capability
if (engineBadge) {
  engineBadge.textContent = isWebCodecsAvailable()
    ? 'Hardware WebCodecs + FFmpeg'
    : (CAN_MULTITHREAD ? `Multi-Core FFmpeg (${WORKER_THREADS} threads)` : 'On-Device FFmpeg');
}

// ============================================================================
// UTILITIES
// ============================================================================
function showAlert(el, msg, type = 'error') {
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.className = `vc-alert ${type}`;
  el.textContent = msg;
  el.hidden = false;
}

function formatDuration(sec) {
  if (!isFinite(sec) || sec <= 0) return 'Unknown';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatEta(sec) {
  if (!isFinite(sec) || sec < 1) return '';
  if (sec < 60) return `~${Math.round(sec)}s left`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `~${m}m ${s}s left`;
}

function parseFfmpegTime(line) {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
}

function revokeUrl(url) {
  if (url) {
    try { URL.revokeObjectURL(url); } catch {}
  }
}

/**
 * Inspect actual binary magic bytes (never trust file extensions alone).
 */
async function inspectVideoMagic(file) {
  const slice = file.slice(0, 64);
  const buf = await slice.arrayBuffer();
  const b = new Uint8Array(buf);
  if (b.length < 12) return null;

  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (brand.startsWith('qt')) return { container: 'MOV', ext: 'mov' };
    if (brand.startsWith('m4v')) return { container: 'M4V', ext: 'm4v' };
    return { container: 'MP4', ext: 'mp4' };
  }
  const atom = String.fromCharCode(b[4], b[5], b[6], b[7]);
  if (atom === 'moov' || atom === 'mdat' || atom === 'wide' || atom === 'free') {
    return { container: 'MOV', ext: 'mov' };
  }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    const ascii = String.fromCharCode(...b);
    if (ascii.toLowerCase().includes('webm')) return { container: 'WebM', ext: 'webm' };
    return { container: 'MKV', ext: 'mkv' };
  }
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x41 && b[9] === 0x56 && b[10] === 0x49 && b[11] === 0x20
  ) {
    return { container: 'AVI', ext: 'avi' };
  }
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) {
    return { container: 'OGV', ext: 'ogv' };
  }
  return null;
}

function probeVideoBlob(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    let settled = false;
    const done = res => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(res);
    };
    const timer = setTimeout(() => done({ playable: false, width: 0, height: 0, duration: 0 }), 5000);
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      done({
        playable: v.videoWidth > 0 && v.videoHeight > 0,
        width: v.videoWidth || 0,
        height: v.videoHeight || 0,
        duration: isFinite(v.duration) && v.duration > 0 ? v.duration : 0
      });
    };
    v.onerror = () => {
      clearTimeout(timer);
      done({ playable: false, width: 0, height: 0, duration: 0 });
    };
    v.src = url;
  });
}

// ============================================================================
// PRESETS & SETTINGS SYNC
// ============================================================================
function updateSettingsWarning() {
  const crf = parseInt(crfRange.value, 10);
  const res = resSelect.value;
  const fmt = formatSelect.value;
  const audio = audioSelect.value;
  const notes = [];

  if (crf >= 34) {
    notes.push('High CRF values (34+) prioritize tiny file sizes and may introduce visible compression artifacts.');
  }
  if (res === '480' || res === '360') {
    notes.push(`Downscaling to ${res}p reduces fine detail but significantly lowers file size and speeds up encoding.`);
  }
  if (audio === 'none') {
    notes.push('Audio track will be completely removed from the output video.');
  } else if (audio === 'aac-64') {
    notes.push('64 kbps audio lowers music fidelity while remaining clear for speech.');
  }
  if (fmt === 'webm-vp9') {
    notes.push('WebM (VP9) encodes slower in WebAssembly than MP4 (H.264) or WebM (VP8 Fast).');
  }

  if (notes.length) {
    showAlert(settingsWarn, notes.join(' '), 'warn');
  } else {
    showAlert(settingsWarn, '');
  }
}

function applyPreset(presetKey) {
  activePreset = presetKey;
  presetButtons.forEach(b => {
    const on = b.dataset.preset === presetKey;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });

  if (presetKey === 'custom') {
    if (advDetails) advDetails.open = true;
    updateSettingsWarning();
    return;
  }

  const p = PRESETS[presetKey];
  if (!p) return;

  if (p.crf <= 23) qualitySelect.value = 'high';
  else if (p.crf <= 29) qualitySelect.value = 'medium';
  else if (p.crf <= 33) qualitySelect.value = 'low';
  else qualitySelect.value = 'custom';

  crfRange.value = String(p.crf);
  crfVal.textContent = `CRF ${p.crf}`;
  crfField.hidden = qualitySelect.value !== 'custom';
  resSelect.value = p.resolution;
  formatSelect.value = p.format;
  fpsSelect.value = p.fps;
  audioSelect.value = p.audio;

  updateSettingsWarning();
}

function switchToCustom() {
  activePreset = 'custom';
  presetButtons.forEach(b => {
    const on = b.dataset.preset === 'custom';
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  updateSettingsWarning();
}

// ============================================================================
// FILE SELECTION & VALIDATION
// ============================================================================
async function handleSelectedFile(file) {
  if (isCompressing) {
    P.toast('Compression is currently running. Cancel it before loading another video.', { type: 'warning' });
    return;
  }

  showAlert(errorBanner, '');
  showAlert(warnBanner, '');

  if (!file) return;
  if (file.size === 0) {
    showAlert(errorBanner, `"${file.name}" is empty (0 bytes). Please choose a valid video file.`, 'error');
    return;
  }
  if (file.size > MAX_SIZE_BYTES) {
    showAlert(
      errorBanner,
      `"${file.name}" (${P.formatBytes(file.size)}) exceeds the safe browser memory limit (${IS_MOBILE ? '512 MB on mobile' : '1 GB on desktop'}). Trim the clip or use a smaller video.`,
      'error'
    );
    return;
  }

  const magic = await inspectVideoMagic(file);
  const ext = (file.name.includes('.') ? file.name.split('.').pop() : '').toLowerCase();
  const mimeIsVideo = (file.type || '').toLowerCase().startsWith('video/');

  if (!magic && !mimeIsVideo) {
    showAlert(
      errorBanner,
      `"${file.name}" does not appear to be a supported video file. Please upload a valid MP4, MOV, WebM, AVI, MKV, or M4V video.`,
      'error'
    );
    return;
  }

  if (!magic && mimeIsVideo && !SUPPORTED_EXTS.has(ext)) {
    showAlert(
      errorBanner,
      `"${file.name}" uses an unrecognized container. Supported formats are MP4, MOV, WebM, AVI, MKV, and M4V.`,
      'error'
    );
    return;
  }

  const probe = await probeVideoBlob(file);
  if (!probe.playable && !magic) {
    showAlert(
      errorBanner,
      `"${file.name}" does not appear to be a valid video file or may be corrupted. Please upload a real MP4, MOV, WebM, AVI, MKV, or M4V video.`,
      'error'
    );
    return;
  }

  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  origObjectUrl = URL.createObjectURL(file);
  outObjectUrl = null;
  outBlob = null;
  currentFile = file;

  const detectedFormat = magic ? magic.container : (ext ? ext.toUpperCase() : 'VIDEO');
  const detectedExt = magic ? magic.ext : (SUPPORTED_EXTS.has(ext) ? ext : 'mp4');

  currentMeta = {
    width: probe.width,
    height: probe.height,
    duration: probe.duration,
    formatLabel: detectedFormat,
    ext: detectedExt
  };

  fileNameEl.textContent = file.name;
  metaSizeEl.textContent = P.formatBytes(file.size);
  metaDurationEl.textContent = formatDuration(probe.duration);
  metaDimsEl.textContent = probe.width && probe.height ? `${probe.width} × ${probe.height}` : 'Detected on encode';
  metaFormatEl.textContent = detectedFormat;

  previewVideo.src = origObjectUrl;
  previewVideo.load();

  if (file.size > WARN_SIZE_BYTES) {
    showAlert(
      warnBanner,
      `Large file detected (${P.formatBytes(file.size)}). Local browser compression may take a minute or more depending on your CPU. Keep this tab active until encoding finishes.`,
      'warn'
    );
  } else if (!probe.playable && magic) {
    showAlert(
      warnBanner,
      `Your browser cannot preview ${detectedFormat} natively, but FFmpeg will still attempt to decode and compress it to ${formatSelect.value.startsWith('webm') ? 'WEBM' : 'MP4'}.`,
      'warn'
    );
  }

  dropzone.hidden = true;
  workspace.classList.add('active');
  resultsSection.hidden = true;
  progressCard.hidden = true;
  compressBtn.disabled = false;
  updateSettingsWarning();
}

function resetTool(keepDropzone = true) {
  if (isCompressing) return;
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  origObjectUrl = null;
  outObjectUrl = null;
  currentFile = null;
  outBlob = null;
  outFilename = '';

  previewVideo.removeAttribute('src');
  previewVideo.load();
  compareOrigVideo.removeAttribute('src');
  compareOutVideo.removeAttribute('src');

  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  resultsSection.hidden = true;
  progressCard.hidden = true;
  compressBtn.disabled = true;

  if (keepDropzone) {
    workspace.classList.remove('active');
    dropzone.hidden = false;
  }
}

// ============================================================================
// FFMPEG.WASM LAZY LOADER (Multithreaded when COI enabled, Single-Thread Fallback)
// ============================================================================
async function downloadWasmWithProgress(sources, cachedUrl, onProgress) {
  if (cachedUrl) return cachedUrl;
  let lastErr = null;

  for (const url of sources) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const total = parseInt(resp.headers.get('content-length') || '0', 10);

      if (resp.body && resp.body.getReader) {
        const reader = resp.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
          if (cancelRequested) throw new Error('CANCELLED');
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          onProgress(loaded, total);
        }
        const blob = new Blob(chunks, { type: 'application/wasm' });
        return URL.createObjectURL(blob);
      } else {
        const buf = await resp.arrayBuffer();
        const blob = new Blob([buf], { type: 'application/wasm' });
        return URL.createObjectURL(blob);
      }
    } catch (e) {
      if (e && e.message === 'CANCELLED') throw e;
      lastErr = e;
    }
  }
  throw new Error(`Could not load the FFmpeg.wasm video engine (${lastErr ? lastErr.message : 'network error'}). Check your connection and try again.`);
}

async function ensureFfmpegLoaded(onStatus, forceSingleThread = false) {
  if (ffmpegInstance && ffmpegInstance.loaded && (!forceSingleThread || !ffmpegIsMt)) {
    return ffmpegInstance;
  }
  if (ffmpegInstance && forceSingleThread && ffmpegIsMt) {
    try { ffmpegInstance.terminate(); } catch {}
    ffmpegInstance = null;
    ffmpegIsMt = false;
  }

  if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') {
    throw new Error('Your browser does not support WebAssembly Web Workers required for local video compression.');
  }

  onStatus('Loading local FFmpeg.wasm engine…', 0, true);
  const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');

  // Prefer multithreaded core when Cross-Origin Isolation (SharedArrayBuffer) is active
  if (CAN_MULTITHREAD && !forceSingleThread) {
    try {
      cachedWasmBlobUrlMt = await downloadWasmWithProgress(WASM_SOURCES_MT, cachedWasmBlobUrlMt, (loaded, total) => {
        if (total > 0) {
          const pct = Math.min(99, Math.round((loaded / total) * 100));
          onStatus(`Downloading multi-core video engine (${P.formatBytes(loaded)} / ${P.formatBytes(total)})…`, pct, false);
        } else {
          onStatus(`Downloading multi-core video engine (${P.formatBytes(loaded)})…`, 0, true);
        }
      });
      if (cancelRequested) throw new Error('CANCELLED');

      const ffmpeg = new FFmpeg();
      onStatus(`Initializing multi-core FFmpeg (${WORKER_THREADS} threads)…`, 0, true);
      await ffmpeg.load({
        classWorkerURL: '/assets/vendor/ffmpeg/worker.js',
        coreURL: '/assets/vendor/ffmpeg-mt/ffmpeg-core.js',
        wasmURL: cachedWasmBlobUrlMt,
        workerURL: '/assets/vendor/ffmpeg-mt/ffmpeg-core.worker.js'
      });
      ffmpegInstance = ffmpeg;
      ffmpegIsMt = true;
      if (engineBadge) engineBadge.textContent = `Multi-Core FFmpeg (${WORKER_THREADS} threads)`;
      return ffmpeg;
    } catch (mtErr) {
      if (mtErr && mtErr.message === 'CANCELLED') throw mtErr;
      // Clean fallback to single-threaded core
      console.warn('Multi-thread FFmpeg init failed, falling back to single-thread:', mtErr);
    }
  }

  cachedWasmBlobUrlSt = await downloadWasmWithProgress(WASM_SOURCES_ST, cachedWasmBlobUrlSt, (loaded, total) => {
    if (total > 0) {
      const pct = Math.min(99, Math.round((loaded / total) * 100));
      onStatus(`Downloading video engine (${P.formatBytes(loaded)} / ${P.formatBytes(total)})…`, pct, false);
    } else {
      onStatus(`Downloading video engine (${P.formatBytes(loaded)})…`, 0, true);
    }
  });
  if (cancelRequested) throw new Error('CANCELLED');

  const ffmpeg = new FFmpeg();
  onStatus('Initializing FFmpeg WebAssembly worker…', 0, true);
  await ffmpeg.load({
    classWorkerURL: '/assets/vendor/ffmpeg/worker.js',
    coreURL: '/assets/vendor/ffmpeg/ffmpeg-core.js',
    wasmURL: cachedWasmBlobUrlSt
  });
  ffmpegInstance = ffmpeg;
  ffmpegIsMt = false;
  if (engineBadge) engineBadge.textContent = 'Single-Thread FFmpeg';
  return ffmpeg;
}

// ============================================================================
// BUILD OPTIMIZED FFMPEG COMMAND (No Redundant Scale / Fast Presets / Audio Copy)
// ============================================================================
function buildFfmpegCommand(inputPath, outputName, forceReencodeAudio = false) {
  const fmt = formatSelect.value; // 'mp4' | 'webm' | 'webm-vp9'
  const crf = Math.max(18, Math.min(42, parseInt(crfRange.value, 10) || 28));
  const res = resSelect.value; // 'original' | '2160' | '1080' | '720' | '480' | '360'
  const fps = fpsSelect.value; // 'original' | '60' | '30' | '24'
  const audio = audioSelect.value; // 'keep' | 'aac-128' | 'aac-96' | 'aac-64' | 'none'

  const presetSpeed =
    activePreset === 'small'
      ? 'ultrafast'
      : 'superfast';

  const args = ['-y'];
  // CRITICAL: Keep input decoder single-threaded (-threads 1) in MT WASM so decoder + libx264 never deadlock Emscripten's pthread pool!
  if (ffmpegIsMt) {
    args.push('-threads', '1');
  }
  args.push('-i', inputPath);

  // Map only primary video + optional primary audio; strip camera timecode/data/subtitle tracks that can stall MP4 muxing
  args.push('-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn');

  // Skip swscale completely when resolution is Original AND dimensions are already even!
  const hasEvenSource =
    currentMeta.width > 0 && currentMeta.height > 0 &&
    currentMeta.width % 2 === 0 && currentMeta.height % 2 === 0;

  if (res !== 'original') {
    const targetH = parseInt(res, 10);
    if (currentMeta.height > 0 && currentMeta.height <= targetH) {
      // Never upscale; only apply even-dimension fix if source has odd dims
      if (!hasEvenSource) args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    } else {
      args.push('-vf', `scale=-2:'min(${targetH},ih)':flags=fast_bilinear`);
    }
  } else if (!hasEvenSource) {
    args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  // Preserve exact original timestamps on VFR videos (prevents 1000-fps frame duplication in MP4!)
  if (fps !== 'original') {
    args.push('-r', fps);
  } else {
    args.push('-fps_mode', 'vfr');
  }

  if (fmt === 'webm') {
    // Fast WebM (VP8) — 4-8x faster than VP9 in WebAssembly
    args.push(
      '-c:v', 'libvpx',
      '-crf', String(Math.min(42, Math.max(18, crf))),
      '-b:v', '0',
      '-deadline', 'realtime',
      '-cpu-used', '8',
      '-auto-alt-ref', '0'
    );
  } else if (fmt === 'webm-vp9') {
    args.push(
      '-c:v', 'libvpx-vp9',
      '-crf', String(crf),
      '-b:v', '0',
      '-deadline', 'realtime',
      '-cpu-used', '8',
      '-row-mt', '1'
    );
  } else {
    args.push(
      '-c:v', 'libx264',
      '-preset', presetSpeed,
      '-crf', String(crf),
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart'
    );
    if (ffmpegIsMt && WORKER_THREADS > 1) {
      args.push('-threads', String(WORKER_THREADS));
    }
  }

  // Audio handling: prefer zero-CPU stream copy whenever compatible
  const isWebmOut = fmt === 'webm' || fmt === 'webm-vp9';
  if (audio === 'none') {
    args.push('-an');
  } else if (isWebmOut) {
    if (audio === 'keep' && !forceReencodeAudio && currentMeta.ext === 'webm') {
      args.push('-c:a', 'copy');
    } else {
      const br = audio === 'aac-64' ? '64k' : (audio === 'aac-96' ? '96k' : '128k');
      args.push('-c:a', 'libopus', '-b:a', br);
    }
  } else if (audio === 'keep' && !forceReencodeAudio && ['mp4', 'mov', 'm4v'].includes(currentMeta.ext)) {
    args.push('-c:a', 'copy');
  } else {
    const br = audio === 'aac-64' ? '64k' : (audio === 'aac-96' ? '96k' : '128k');
    args.push('-c:a', 'aac', '-b:a', br);
  }

  args.push(outputName);
  return args;
}

// ============================================================================
// MAIN COMPRESSION EXECUTION (Zero-Copy WORKERFS + Real Progress + Honest ETA)
// ============================================================================
function setProgressUI(statusText, pct, indeterminate = false) {
  progressCard.hidden = false;
  progressStatus.textContent = statusText;
  if (indeterminate) {
    progressPct.textContent = 'Working…';
    progressFill.classList.add('indeterminate');
    progressFill.style.width = '';
  } else {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    progressPct.textContent = `${clamped}%`;
    progressFill.classList.remove('indeterminate');
    progressFill.style.width = `${clamped}%`;
  }
}

async function runCompression() {
  if (!currentFile || isCompressing) return;

  isCompressing = true;
  cancelRequested = false;
  showAlert(errorBanner, '');
  resultsSection.hidden = true;
  compressBtn.disabled = true;
  replaceBtn.disabled = true;
  removeBtn.disabled = true;
  cancelBtn.hidden = false;

  const startTime = Date.now();
  let encodeStartTime = 0;
  let lastPct = 0;

  progressMetaLeft.textContent = `Original size: ${P.formatBytes(currentFile.size)}`;
  progressMetaRight.textContent = 'Elapsed: 0s';

  elapsedTimer = setInterval(() => {
    const sec = Math.floor((Date.now() - startTime) / 1000);
    let etaPart = '';
    if (encodeStartTime > 0 && lastPct >= 8 && lastPct < 99) {
      const encElapsed = (Date.now() - encodeStartTime) / 1000;
      if (encElapsed >= 2) {
        const remaining = (encElapsed * (100 - lastPct)) / lastPct;
        etaPart = ` · ${formatEta(remaining)}`;
      }
    }
    progressMetaRight.textContent = `Elapsed: ${sec}s${etaPart}`;
  }, 500);

  const inFallbackName = `input.${currentMeta.ext || 'mp4'}`;
  const mountDir = '/in';
  const outFmt = formatSelect.value.startsWith('webm') ? 'webm' : 'mp4';
  const outName = `output.${outFmt}`;
  let ffmpeg = null;
  let usedMount = false;
  let inputPath = inFallbackName;
  let detectedDuration = currentMeta.duration || 0;
  let lastLogs = [];

  async function runSingleAttempt(forceSingleThread) {
    usedMount = false;
    inputPath = inFallbackName;
    lastLogs = [];
    lastPct = 0;

    ffmpeg = await ensureFfmpegLoaded((msg, pct, indet) => setProgressUI(msg, pct, indet), forceSingleThread);
    if (cancelRequested) throw new Error('CANCELLED');

    // Load video into FFmpeg FS.
    // NOTE: In @ffmpeg/core-mt (pthreads), WORKERFS can deadlock pthread reads, so always use writeFile in MT mode.
    setProgressUI('Loading video into local encoder…', 0, true);
    if (!ffmpegIsMt) {
      try {
        try { await ffmpeg.createDir(mountDir); } catch {}
        await ffmpeg.mount('WORKERFS', { files: [currentFile] }, mountDir);
        usedMount = true;
        inputPath = `${mountDir}/${currentFile.name}`;
      } catch {
        usedMount = false;
      }
    }
    if (!usedMount) {
      const fileBuf = new Uint8Array(await currentFile.arrayBuffer());
      if (cancelRequested) throw new Error('CANCELLED');
      await ffmpeg.writeFile(inFallbackName, fileBuf);
      inputPath = inFallbackName;
    }

    encodeStartTime = Date.now();
    let lastActivityAt = Date.now();
    let stalled = false;

    const onLog = ({ message }) => {
      if (!message) return;
      lastActivityAt = Date.now();
      lastLogs.push(message);
      if (lastLogs.length > 40) lastLogs.shift();

      if (!detectedDuration) {
        const dm = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
        if (dm) {
          detectedDuration = parseInt(dm[1], 10) * 3600 + parseInt(dm[2], 10) * 60 + parseFloat(dm[3]);
        }
      }

      const curSec = parseFfmpegTime(message);
      if (curSec !== null && detectedDuration > 0) {
        const pct = Math.min(99, Math.round((curSec / detectedDuration) * 100));
        lastPct = Math.max(lastPct, pct);
        setProgressUI(`Compressing (${formatDuration(curSec)} / ${formatDuration(detectedDuration)})…`, lastPct, false);
      }
    };

    const onProgress = ({ progress }) => {
      lastActivityAt = Date.now();
      if (typeof progress === 'number' && isFinite(progress) && progress > 0 && progress <= 1) {
        const pct = Math.min(99, Math.round(progress * 100));
        lastPct = Math.max(lastPct, pct);
        setProgressUI(`Encoding ${outFmt.toUpperCase()} (${ffmpegIsMt ? WORKER_THREADS + ' threads' : 'local'})…`, lastPct, false);
      }
    };

    ffmpeg.on('log', onLog);
    ffmpeg.on('progress', onProgress);

    // Stall watchdog: never allow an infinite spinner if a worker thread deadlocks
    const stallLimitMs = ffmpegIsMt ? 35000 : 60000;
    const watchdog = setInterval(() => {
      if (Date.now() - lastActivityAt > stallLimitMs) {
        stalled = true;
        clearInterval(watchdog);
        try { ffmpeg.terminate(); } catch {}
        ffmpegInstance = null;
      }
    }, 2000);

    setProgressUI(`Encoding ${outFmt.toUpperCase()} (${ffmpegIsMt ? WORKER_THREADS + ' threads' : 'local'})…`, 0, detectedDuration <= 0);

    let exitCode;
    try {
      exitCode = await ffmpeg.exec(buildFfmpegCommand(inputPath, outName, false));
      // Automatic fallback to AAC/Opus re-encode if stream-copied audio wasn't compatible
      if (exitCode !== 0 && !cancelRequested && !stalled && audioSelect.value === 'keep') {
        setProgressUI('Audio codec not directly copyable — retrying with re-encoded audio…', 0, true);
        try { await ffmpeg.deleteFile(outName); } catch {}
        lastPct = 0;
        encodeStartTime = Date.now();
        lastActivityAt = Date.now();
        exitCode = await ffmpeg.exec(buildFfmpegCommand(inputPath, outName, true));
      }
    } catch (execErr) {
      if (stalled) throw new Error('STALLED');
      throw execErr;
    } finally {
      clearInterval(watchdog);
      try {
        ffmpeg.off('log', onLog);
        ffmpeg.off('progress', onProgress);
      } catch {}
    }

    if (stalled) throw new Error('STALLED');
    return exitCode;
  }

  try {
    let blob = null;
    let outProbe = null;

    // FAST PATH: Hardware-accelerated WebCodecs GPU encoding for MP4/MOV/M4V -> MP4
    const canTryWebCodecs =
      isWebCodecsAvailable() &&
      outFmt === 'mp4' &&
      ['mp4', 'mov', 'm4v'].includes(currentMeta.ext);

    if (canTryWebCodecs) {
      try {
        encodeStartTime = Date.now();
        const wcResult = await compressWithWebCodecs(currentFile, {
          presetKey: activePreset,
          crf: parseInt(crfRange.value, 10) || 28,
          resolution: resSelect.value,
          fps: fpsSelect.value,
          audioMode: audioSelect.value,
          onStatus: (msg, pct, indet) => {
            if (!indet && typeof pct === 'number') lastPct = Math.max(lastPct, pct);
            setProgressUI(msg, pct, indet);
          },
          isCancelled: () => cancelRequested
        });
        if (wcResult && wcResult.blob && wcResult.blob.size > 0) {
          blob = wcResult.blob;
          detectedDuration = wcResult.duration || detectedDuration;
          if (engineBadge && wcResult.engineLabel) engineBadge.textContent = wcResult.engineLabel;
        }
      } catch (wcErr) {
        if (cancelRequested || (wcErr && wcErr.message === 'CANCELLED')) {
          throw new Error('CANCELLED');
        }
        // Seamless fallback to FFmpeg.wasm if WebCodecs doesn't support this specific codec/container
        console.warn('WebCodecs fallback to FFmpeg.wasm:', wcErr && wcErr.message ? wcErr.message : wcErr);
        lastPct = 0;
        encodeStartTime = 0;
      }
    }

    // TIER 2 FAST PATH: Native Server FFmpeg (/api/v1/video/compress — zero storage, ~3-6s on ANY phone!)
    // Used automatically when WebCodecs cannot handle the device/codec (e.g. mobile HEVC/Safari) and file <= 240 MB
    if (!blob && currentFile.size <= 240 * 1024 * 1024) {
      try {
        setProgressUI('Using fast native FFmpeg encoder…', 5, false);
        blob = await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          activeXhr = xhr;
          xhr.open('POST', '/api/v1/video/compress', true);
          xhr.responseType = 'blob';
          xhr.timeout = 180000;

          xhr.upload.onprogress = ev => {
            if (ev.lengthComputable && ev.total > 0) {
              const upPct = Math.min(60, Math.round((ev.loaded / ev.total) * 60));
              lastPct = Math.max(lastPct, upPct);
              setProgressUI(`Sending to fast native encoder (${Math.round((ev.loaded / ev.total) * 100)}%)…`, lastPct, false);
            }
          };
          xhr.upload.onload = () => {
            setProgressUI('Compressing with native FFmpeg (zero storage)…', 70, true);
          };
          xhr.onload = () => {
            activeXhr = null;
            if (xhr.status >= 200 && xhr.status < 300 && xhr.response && xhr.response.size > 0) {
              resolve(xhr.response);
            } else {
              reject(new Error(`Server fast encoder returned HTTP ${xhr.status}`));
            }
          };
          xhr.onerror = () => { activeXhr = null; reject(new Error('Network error reaching fast encoder')); };
          xhr.ontimeout = () => { activeXhr = null; reject(new Error('Fast encoder timed out')); };
          xhr.onabort = () => { activeXhr = null; reject(new Error('CANCELLED')); };

          const fd = new FormData();
          fd.append('file', currentFile);
          fd.append('preset', activePreset);
          fd.append('crf', String(parseInt(crfRange.value, 10) || 28));
          fd.append('resolution', resSelect.value);
          fd.append('fps', fpsSelect.value);
          fd.append('format', formatSelect.value);
          fd.append('audio', audioSelect.value);
          xhr.send(fd);
        });
        if (blob && engineBadge) {
          engineBadge.textContent = 'Fast Native FFmpeg (Zero Storage)';
        }
      } catch (srvErr) {
        if (cancelRequested || (srvErr && srvErr.message === 'CANCELLED')) {
          throw new Error('CANCELLED');
        }
        console.warn('Fast native FFmpeg unavailable, falling back to local FFmpeg.wasm:', srvErr && srvErr.message);
        lastPct = 0;
        encodeStartTime = 0;
      }
    }

    // TIER 3 FALLBACK PATH: Multi-Core / Single-Thread FFmpeg.wasm (offline or >240 MB)
    if (!blob) {
      let exitCode;
      try {
        exitCode = await runSingleAttempt(false);
      } catch (firstErr) {
        if (!cancelRequested && firstErr && firstErr.message === 'STALLED' && ffmpegIsMt) {
          setProgressUI('Multi-core worker stalled — switching to single-thread mode…', 0, true);
          exitCode = await runSingleAttempt(true);
        } else if (firstErr && firstErr.message === 'STALLED') {
          throw new Error('Video encoding stalled without progress. Try a lower resolution (720p or 480p), a shorter clip, or MP4 (H.264) output.');
        } else {
          throw firstErr;
        }
      }

      if (cancelRequested) throw new Error('CANCELLED');
      if (exitCode !== 0) {
        const tail = lastLogs.slice(-4).join(' | ');
        throw new Error(`FFmpeg could not encode this video (exit code ${exitCode}). ${tail ? 'Details: ' + tail : 'The codec or file may be unsupported or corrupted.'}`);
      }

      setProgressUI('Finalizing compressed video…', 99, false);
      const outData = await ffmpeg.readFile(outName);
      const mime = outFmt === 'webm' ? 'video/webm' : 'video/mp4';
      blob = new Blob([outData.buffer], { type: mime });
    }

    if (!blob || blob.size === 0) {
      throw new Error('Compression produced an empty output file. Please try MP4 (H.264) or a different source video.');
    }

    outProbe = await probeVideoBlob(blob);

    revokeUrl(outObjectUrl);
    outBlob = blob;
    outObjectUrl = URL.createObjectURL(blob);
    outFilename = `${P.baseName(currentFile.name)}-compressed.${outFmt}`;

    const origBytes = currentFile.size;
    const outBytes = blob.size;
    const savedBytes = origBytes - outBytes;
    const savedPct = origBytes > 0 ? (savedBytes / origBytes) * 100 : 0;

    resOrigSize.textContent = P.formatBytes(origBytes);
    resOutSize.textContent = P.formatBytes(outBytes);

    if (savedBytes > 0) {
      resSaved.textContent = `${P.formatBytes(savedBytes)} (${savedPct.toFixed(1)}%)`;
      resSaved.parentElement.classList.add('highlight');
      savingsBadge.className = 'vc-savings-badge';
      savingsBadge.textContent = `Saved ${P.formatBytes(savedBytes)} (${savedPct.toFixed(1)}% smaller)`;
      showAlert(resultsNotice, '');
    } else {
      const diffBytes = Math.abs(savedBytes);
      resSaved.textContent = `+${P.formatBytes(diffBytes)} larger`;
      resSaved.parentElement.classList.remove('highlight');
      savingsBadge.className = 'vc-savings-badge warn';
      savingsBadge.textContent = 'Output larger than original';
      showAlert(
        resultsNotice,
        'The output file is larger than the original because your video is already tightly compressed. Try Maximum Compression, Small File, or a lower resolution to reduce its size further.',
        'warn'
      );
    }

    const origDimStr = currentMeta.width && currentMeta.height ? `${currentMeta.width}×${currentMeta.height}` : 'Original';
    const outDimStr = outProbe.width && outProbe.height ? `${outProbe.width}×${outProbe.height}` : origDimStr;
    resDims.textContent = `${origDimStr} → ${outDimStr}`;
    resDuration.textContent = formatDuration(outProbe.duration || detectedDuration);
    resFormat.textContent = outFmt.toUpperCase();

    compareOrigVideo.src = origObjectUrl;
    compareOutVideo.src = outObjectUrl;
    compareOrigMeta.textContent = `${P.formatBytes(origBytes)} · ${origDimStr}`;
    compareOutMeta.textContent = `${P.formatBytes(outBytes)} · ${outDimStr}`;

    const totalSec = ((Date.now() - startTime) / 1000).toFixed(1);
    setProgressUI(`Compression complete in ${totalSec}s!`, 100, false);
    resultsSection.hidden = false;
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    P.toast(`Compressed in ${totalSec}s!`, { type: 'success' });
  } catch (err) {
    if (cancelRequested || (err && err.message === 'CANCELLED')) {
      showAlert(errorBanner, 'Compression was cancelled. You can adjust settings and try again anytime.', 'warn');
      progressCard.hidden = true;
    } else {
      const msg = (err && err.message) ? err.message : 'An unexpected error occurred during video compression.';
      const friendly = /memory|oom|allocation/i.test(msg)
        ? 'Your browser ran out of memory while encoding this video. Try a lower resolution (720p or 480p), close other tabs, or use a shorter clip.'
        : msg;
      showAlert(errorBanner, friendly, 'error');
      progressCard.hidden = true;
    }
  } finally {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
    if (ffmpeg && ffmpeg.loaded && !cancelRequested) {
      if (usedMount) {
        try { await ffmpeg.unmount(mountDir); } catch {}
      } else {
        try { await ffmpeg.deleteFile(inFallbackName); } catch {}
      }
      try { await ffmpeg.deleteFile(outName); } catch {}
    }
    isCompressing = false;
    cancelRequested = false;
    cancelBtn.hidden = true;
    compressBtn.disabled = !currentFile;
    replaceBtn.disabled = false;
    removeBtn.disabled = false;
  }
}

function cancelCompression() {
  if (!isCompressing) return;
  cancelRequested = true;
  if (activeXhr) {
    try { activeXhr.abort(); } catch {}
    activeXhr = null;
  }
  if (ffmpegInstance) {
    try { ffmpegInstance.terminate(); } catch {}
    ffmpegInstance = null;
  }
}

// ============================================================================
// WIRE EVENTS
// ============================================================================
P.wireDropzone(dropzone, fileInput, files => {
  if (files && files[0]) handleSelectedFile(files[0]);
});

browseBtn?.addEventListener('click', e => {
  e.stopPropagation();
  fileInput.click();
});

replaceBtn?.addEventListener('click', () => {
  if (!isCompressing) fileInput.click();
});

removeBtn?.addEventListener('click', () => resetTool(true));
anotherBtn?.addEventListener('click', () => {
  resetTool(true);
  fileInput.click();
});
resetBtn?.addEventListener('click', () => {
  applyPreset('recommended');
  resetTool(true);
});

presetButtons.forEach(btn => {
  btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
});

qualitySelect?.addEventListener('change', () => {
  const v = qualitySelect.value;
  if (v === 'high') { crfRange.value = '22'; crfField.hidden = true; }
  else if (v === 'medium') { crfRange.value = '28'; crfField.hidden = true; }
  else if (v === 'low') { crfRange.value = '33'; crfField.hidden = true; }
  else { crfField.hidden = false; }
  crfVal.textContent = `CRF ${crfRange.value}`;
  switchToCustom();
});

crfRange?.addEventListener('input', () => {
  crfVal.textContent = `CRF ${crfRange.value}`;
  qualitySelect.value = 'custom';
  crfField.hidden = false;
  switchToCustom();
});

[resSelect, formatSelect, fpsSelect, audioSelect].forEach(sel => {
  sel?.addEventListener('change', () => switchToCustom());
});

compressBtn?.addEventListener('click', runCompression);
cancelBtn?.addEventListener('click', cancelCompression);

downloadBtn?.addEventListener('click', () => {
  if (!outBlob || !outFilename) return;
  P.downloadBlob(outBlob, outFilename);
  P.toast(`Downloading ${outFilename} (${P.formatBytes(outBlob.size)})`, { type: 'success' });
});

window.addEventListener('beforeunload', () => {
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  revokeUrl(cachedWasmBlobUrlMt);
  revokeUrl(cachedWasmBlobUrlSt);
});

applyPreset('recommended');
