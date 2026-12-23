/**
 * PIXNIVO Video Compressor — 100% Browser-Based FFmpeg.wasm Engine
 *
 * - Processes videos locally inside a same-origin Web Worker via FFmpeg.wasm (@ffmpeg/ffmpeg 0.12 + @ffmpeg/core 0.12).
 * - Never uploads user videos to any external server.
 * - Lazy-loads the WASM binary only when the user starts compression.
 * - Supports MP4, MOV, WebM, AVI, MKV, M4V input with magic-byte validation.
 * - Provides 5 real encoding presets + expandable Advanced Settings (CRF, resolution without upscaling,
 *   output format MP4/WebM, frame rate without increasing FPS, and audio bitrate/removal).
 * - Cleans up virtual FS files and Object URLs to avoid browser memory leaks.
 */

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const WARN_SIZE_BYTES = (IS_MOBILE ? 200 : 500) * 1024 * 1024;
const MAX_SIZE_BYTES = (IS_MOBILE ? 512 : 1024) * 1024 * 1024;

const WASM_SOURCES = [
  '/assets/vendor/ffmpeg/ffmpeg-core.wasm',
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm',
  'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm'
];

const SUPPORTED_EXTS = new Set(['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v']);

const PRESETS = {
  recommended: {
    label: 'Recommended',
    crf: 26,
    speed: 'veryfast',
    resolution: 'original',
    format: 'mp4',
    fps: 'original',
    audio: 'aac-128'
  },
  max: {
    label: 'Maximum Compression',
    crf: 32,
    speed: 'veryfast',
    resolution: '720',
    format: 'mp4',
    fps: '30',
    audio: 'aac-96'
  },
  high: {
    label: 'High Quality',
    crf: 21,
    speed: 'fast',
    resolution: 'original',
    format: 'mp4',
    fps: 'original',
    audio: 'keep'
  },
  small: {
    label: 'Small File',
    crf: 36,
    speed: 'veryfast',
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
let cachedWasmBlobUrl = null;
let isCompressing = false;
let cancelRequested = false;
let elapsedTimer = null;

// DOM refs
const dropzone = $('vcDropzone');
const fileInput = $('vcFileInput');
const browseBtn = $('vcBrowseBtn');
const errorBanner = $('vcErrorBanner');
const warnBanner = $('vcWarnBanner');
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

  // ISO BMFF: MP4 / MOV / M4V -> "ftyp" at offset 4..7
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (brand.startsWith('qt')) return { container: 'MOV', ext: 'mov' };
    if (brand.startsWith('m4v')) return { container: 'M4V', ext: 'm4v' };
    return { container: 'MP4', ext: 'mp4' };
  }
  // QuickTime older atoms (moov / mdat / wide / free) at offset 4..7
  const atom = String.fromCharCode(b[4], b[5], b[6], b[7]);
  if (atom === 'moov' || atom === 'mdat' || atom === 'wide' || atom === 'free') {
    return { container: 'MOV', ext: 'mov' };
  }
  // EBML: WebM or Matroska (MKV) -> 1A 45 DF A3
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    const ascii = String.fromCharCode(...b);
    if (ascii.toLowerCase().includes('webm')) return { container: 'WebM', ext: 'webm' };
    return { container: 'MKV', ext: 'mkv' };
  }
  // AVI: "RIFF" .... "AVI "
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x41 && b[9] === 0x56 && b[10] === 0x49 && b[11] === 0x20
  ) {
    return { container: 'AVI', ext: 'avi' };
  }
  // Ogg video fallback
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) {
    return { container: 'OGV', ext: 'ogv' };
  }
  return null;
}

/**
 * Probe video dimensions & duration via an off-DOM <video> element.
 */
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
    notes.push(`Downscaling to ${res}p reduces fine detail but significantly lowers file size.`);
  }
  if (audio === 'none') {
    notes.push('Audio track will be completely removed from the output video.');
  } else if (audio === 'aac-64') {
    notes.push('64 kbps audio lowers music fidelity while remaining clear for speech.');
  }
  if (fmt === 'webm') {
    notes.push('WebM (VP9) encoding runs slower in WebAssembly than MP4 (H.264), especially on mobile.');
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

  if (p.crf <= 22) qualitySelect.value = 'high';
  else if (p.crf <= 28) qualitySelect.value = 'medium';
  else if (p.crf <= 34) qualitySelect.value = 'low';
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

  // Validate actual magic bytes + MIME type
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

  // Probe metadata in browser
  const probe = await probeVideoBlob(file);
  if (!probe.playable && !magic) {
    showAlert(
      errorBanner,
      `"${file.name}" does not appear to be a valid video file or may be corrupted. Please upload a real MP4, MOV, WebM, AVI, MKV, or M4V video.`,
      'error'
    );
    return;
  }

  // Clean up previous state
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

  // Update UI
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
      `Large file detected (${P.formatBytes(file.size)}). Local browser compression may take several minutes and use extra RAM. Keep this tab open until encoding finishes.`,
      'warn'
    );
  } else if (!probe.playable && magic) {
    showAlert(
      warnBanner,
      `Your browser cannot preview ${detectedFormat} natively, but FFmpeg will still attempt to decode and compress it to ${formatSelect.value.toUpperCase()}.`,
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
// FFMPEG.WASM LAZY INITIALIZATION (Single-Thread Web Worker — Zero COOP Needed)
// ============================================================================
async function downloadWasmWithProgress(onProgress) {
  if (cachedWasmBlobUrl) return cachedWasmBlobUrl;
  let lastErr = null;

  for (const url of WASM_SOURCES) {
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
        cachedWasmBlobUrl = URL.createObjectURL(blob);
        return cachedWasmBlobUrl;
      } else {
        const buf = await resp.arrayBuffer();
        const blob = new Blob([buf], { type: 'application/wasm' });
        cachedWasmBlobUrl = URL.createObjectURL(blob);
        return cachedWasmBlobUrl;
      }
    } catch (e) {
      if (e && e.message === 'CANCELLED') throw e;
      lastErr = e;
    }
  }
  throw new Error(`Could not load the FFmpeg.wasm video engine (${lastErr ? lastErr.message : 'network error'}). Check your connection and try again.`);
}

async function ensureFfmpegLoaded(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;

  if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') {
    throw new Error('Your browser does not support WebAssembly Web Workers required for local video compression.');
  }

  onStatus('Loading local FFmpeg.wasm engine…', 0, true);
  const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');

  const wasmURL = await downloadWasmWithProgress((loaded, total) => {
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
    wasmURL
  });

  ffmpegInstance = ffmpeg;
  return ffmpeg;
}

// ============================================================================
// BUILD ACTUAL FFMPEG COMMAND FROM PRESET + ADVANCED SETTINGS
// ============================================================================
function buildFfmpegCommand(inputName, outputName, forceReencodeAudio = false) {
  const fmt = formatSelect.value; // 'mp4' | 'webm'
  const crf = Math.max(18, Math.min(42, parseInt(crfRange.value, 10) || 26));
  const res = resSelect.value; // 'original' | '2160' | '1080' | '720' | '480' | '360'
  const fps = fpsSelect.value; // 'original' | '60' | '30' | '24'
  const audio = audioSelect.value; // 'keep' | 'aac-128' | 'aac-96' | 'aac-64' | 'none'

  const speed = activePreset === 'high' ? 'fast' : 'veryfast';
  const args = ['-y', '-i', inputName];

  // Video filter: NEVER upscale original video; always ensure even dimensions for H.264/VP9
  if (res !== 'original') {
    const targetH = parseInt(res, 10);
    if (currentMeta.height > 0 && currentMeta.height <= targetH) {
      // Source is already <= targetH -> do NOT upscale
      args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    } else {
      args.push('-vf', `scale=-2:'min(${targetH},ih)'`);
    }
  } else {
    args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  // Frame rate: apply cap cleanly without forcing unnecessary upsampling
  if (fps !== 'original') {
    args.push('-r', fps);
  }

  if (fmt === 'webm') {
    args.push(
      '-c:v', 'libvpx-vp9',
      '-crf', String(crf),
      '-b:v', '0',
      '-deadline', 'realtime',
      '-cpu-used', '5',
      '-row-mt', '1'
    );
  } else {
    args.push(
      '-c:v', 'libx264',
      '-preset', speed,
      '-crf', String(crf),
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart'
    );
  }

  // Audio handling
  if (audio === 'none') {
    args.push('-an');
  } else if (fmt === 'webm') {
    const br = audio === 'aac-64' ? '64k' : (audio === 'aac-96' ? '96k' : '128k');
    args.push('-c:a', 'libopus', '-b:a', br);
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
// MAIN COMPRESSION EXECUTION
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
  progressMetaLeft.textContent = `Original size: ${P.formatBytes(currentFile.size)}`;
  progressMetaRight.textContent = 'Elapsed: 0s';

  elapsedTimer = setInterval(() => {
    const sec = Math.floor((Date.now() - startTime) / 1000);
    progressMetaRight.textContent = `Elapsed: ${sec}s`;
  }, 1000);

  const inName = `input.${currentMeta.ext || 'mp4'}`;
  const outFmt = formatSelect.value === 'webm' ? 'webm' : 'mp4';
  const outName = `output.${outFmt}`;
  let ffmpeg = null;
  let detectedDuration = currentMeta.duration || 0;
  let lastLogs = [];

  try {
    ffmpeg = await ensureFfmpegLoaded((msg, pct, indet) => setProgressUI(msg, pct, indet));
    if (cancelRequested) throw new Error('CANCELLED');

    setProgressUI('Reading video into local memory…', 0, true);
    const fileBuf = new Uint8Array(await currentFile.arrayBuffer());
    if (cancelRequested) throw new Error('CANCELLED');

    await ffmpeg.writeFile(inName, fileBuf);

    // Attach real progress & log listeners
    const onLog = ({ message }) => {
      if (!message) return;
      lastLogs.push(message);
      if (lastLogs.length > 40) lastLogs.shift();

      // Parse duration from FFmpeg stream info if <video> couldn't probe it (e.g. MKV/AVI)
      if (!detectedDuration) {
        const dm = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
        if (dm) {
          detectedDuration = parseInt(dm[1], 10) * 3600 + parseInt(dm[2], 10) * 60 + parseFloat(dm[3]);
        }
      }

      const curSec = parseFfmpegTime(message);
      if (curSec !== null && detectedDuration > 0) {
        const pct = Math.min(99, Math.round((curSec / detectedDuration) * 100));
        setProgressUI(`Compressing video (${formatDuration(curSec)} / ${formatDuration(detectedDuration)})…`, pct, false);
      }
    };

    const onProgress = ({ progress }) => {
      if (typeof progress === 'number' && isFinite(progress) && progress > 0 && progress <= 1) {
        const pct = Math.min(99, Math.round(progress * 100));
        setProgressUI(`Encoding ${outFmt.toUpperCase()} locally…`, pct, false);
      }
    };

    ffmpeg.on('log', onLog);
    ffmpeg.on('progress', onProgress);

    setProgressUI(`Encoding ${outFmt.toUpperCase()} locally…`, 0, detectedDuration <= 0);

    let exitCode = await ffmpeg.exec(buildFfmpegCommand(inName, outName, false));

    // If audio stream copy failed due to incompatible codec in container, retry with AAC re-encode
    if (exitCode !== 0 && !cancelRequested && audioSelect.value === 'keep' && outFmt === 'mp4') {
      setProgressUI('Audio codec not MP4-copyable — retrying with AAC audio…', 0, true);
      try { await ffmpeg.deleteFile(outName); } catch {}
      exitCode = await ffmpeg.exec(buildFfmpegCommand(inName, outName, true));
    }

    ffmpeg.off('log', onLog);
    ffmpeg.off('progress', onProgress);

    if (cancelRequested) throw new Error('CANCELLED');
    if (exitCode !== 0) {
      const tail = lastLogs.slice(-4).join(' | ');
      throw new Error(`FFmpeg could not encode this video (exit code ${exitCode}). ${tail ? 'Details: ' + tail : 'The codec or file may be unsupported or corrupted.'}`);
    }

    setProgressUI('Finalizing compressed video…', 99, false);
    const outData = await ffmpeg.readFile(outName);
    const mime = outFmt === 'webm' ? 'video/webm' : 'video/mp4';
    const blob = new Blob([outData.buffer], { type: mime });

    if (!blob || blob.size === 0) {
      throw new Error('Compression produced an empty output file. Please try MP4 (H.264) or a different source video.');
    }

    // Verify compressed video metadata & playability
    const outProbe = await probeVideoBlob(blob);

    revokeUrl(outObjectUrl);
    outBlob = blob;
    outObjectUrl = URL.createObjectURL(blob);
    outFilename = `${P.baseName(currentFile.name)}-compressed.${outFmt}`;

    // Populate real calculated results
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
        'The compressed file ended up larger than the original because your source video is already heavily compressed or uses a lower bitrate than the chosen quality setting. Try Maximum Compression, Small File, or a lower resolution for a smaller output.',
        'warn'
      );
    }

    const origDimStr = currentMeta.width && currentMeta.height ? `${currentMeta.width}×${currentMeta.height}` : 'Original';
    const outDimStr = outProbe.width && outProbe.height ? `${outProbe.width}×${outProbe.height}` : origDimStr;
    resDims.textContent = `${origDimStr} → ${outDimStr}`;
    resDuration.textContent = formatDuration(outProbe.duration || detectedDuration);
    resFormat.textContent = outFmt.toUpperCase();

    // Update side-by-side comparison players
    compareOrigVideo.src = origObjectUrl;
    compareOutVideo.src = outObjectUrl;
    compareOrigMeta.textContent = `${P.formatBytes(origBytes)} · ${origDimStr}`;
    compareOutMeta.textContent = `${P.formatBytes(outBytes)} · ${outDimStr}`;

    setProgressUI('Compression complete!', 100, false);
    resultsSection.hidden = false;
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    P.toast('Video compression complete!', { type: 'success' });
  } catch (err) {
    if (cancelRequested || (err && err.message === 'CANCELLED')) {
      showAlert(errorBanner, 'Compression was cancelled. You can adjust settings and try again anytime.', 'warn');
      progressCard.hidden = true;
    } else {
      const msg = (err && err.message) ? err.message : 'An unexpected error occurred during video compression.';
      const friendly = /memory|oom|allocation/i.test(msg)
        ? 'Your browser ran out of memory while encoding this video. Try a lower resolution (720p or 480p), close other browser tabs, or use a shorter clip.'
        : msg;
      showAlert(errorBanner, friendly, 'error');
      progressCard.hidden = true;
    }
  } finally {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
    // Always clean up virtual FS files to release RAM
    if (ffmpeg && ffmpeg.loaded && !cancelRequested) {
      try { await ffmpeg.deleteFile(inName); } catch {}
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
  if (v === 'high') { crfRange.value = '21'; crfField.hidden = true; }
  else if (v === 'medium') { crfRange.value = '26'; crfField.hidden = true; }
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

// Clean up Object URLs on page unload
window.addEventListener('beforeunload', () => {
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  revokeUrl(cachedWasmBlobUrl);
});

// Initialize default preset
applyPreset('recommended');
