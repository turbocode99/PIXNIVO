/**
 * PIXNIVO Video Background Remover — Main Application State Machine
 *
 * Manages upload/webcam lifecycle, live segmentation preview loop, background controls,
 * client-side memory guardrails, export/cancel via AbortController, and strict resource cleanup.
 */

import { VideoSegmentationEngine } from './segmentation-engine.js?v=20261224_2';
import { VideoCompositor } from './video-compositor.js?v=20261224_2';
import { detectRecordingCapabilities, exportProcessedVideo } from './video-exporter.js?v=20261224_2';

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

// Client-side guardrails (guidance warnings — no fake paywalls!)
const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const RECOMMENDED_MAX_DURATION_SEC = IS_MOBILE ? 20 : 45;
const RECOMMENDED_MAX_HEIGHT = IS_MOBILE ? 720 : 1080;
const HARD_MAX_BYTES = (IS_MOBILE ? 250 : 600) * 1024 * 1024;
const MAX_CANVAS_HEIGHT = IS_MOBILE ? 720 : 1080;

// State
const engine = new VideoSegmentationEngine();
let compositor = null;
let currentFile = null;
let videoObjUrl = null;
let bgImgObjUrl = null;
let outObjUrl = null;
let outBlob = null;
let customBgImage = null;

let webcamStream = null;
let isWebcamMode = false;
let isPreviewLoopRunning = false;
let previewRafId = 0;
let isExporting = false;
let exportAbort = null;
let engineReady = false;

// DOM Refs
const dropzone = $('vbrDropzone');
const fileInput = $('vbrFileInput');
const browseBtn = $('vbrBrowseBtn');
const webcamStartBtn = $('vbrWebcamBtn');
const errorBanner = $('vbrErrorBanner');
const warnBanner = $('vbrWarnBanner');
const engineBadge = $('vbrEngineBadge');

const workspace = $('vbrWorkspace');
const fileNameEl = $('vbrFileName');
const metaDimsEl = $('vbrMetaDims');
const metaDurEl = $('vbrMetaDur');
const replaceBtn = $('vbrReplaceBtn');
const stopWebcamBtn = $('vbrStopWebcamBtn');

const sourceVideo = $('vbrSourceVideo');
const previewCanvas = $('vbrPreviewCanvas');
const playPauseBtn = $('vbrPlayPauseBtn');
const timeReadout = $('vbrTimeReadout');
const splitToggle = $('vbrSplitToggle');

const modelSelect = $('vbrModelSelect');
const resSelect = $('vbrResSelect');
const bgModeBtns = Array.from(document.querySelectorAll('.vbr-mode-btn'));
const solidControls = $('vbrSolidControls');
const solidColorIn = $('vbrSolidColor');
const solidPresets = Array.from(document.querySelectorAll('.vbr-swatch'));
const blurControls = $('vbrBlurControls');
const blurRadiusIn = $('vbrBlurRadius');
const blurRadiusVal = $('vbrBlurRadiusVal');
const imageControls = $('vbrImageControls');
const bgImageInput = $('vbrBgImageInput');
const alphaNotice = $('vbrAlphaNotice');

const thresholdIn = $('vbrThreshold');
const thresholdVal = $('vbrThresholdVal');
const featherIn = $('vbrFeather');
const featherVal = $('vbrFeatherVal');
const smoothingIn = $('vbrSmoothing');
const smoothingVal = $('vbrSmoothingVal');

const exportBtn = $('vbrExportBtn');
const cancelBtn = $('vbrCancelBtn');
const resetBtn = $('vbrResetBtn');

const progressCard = $('vbrProgressCard');
const progressStatus = $('vbrProgressStatus');
const progressPct = $('vbrProgressPct');
const progressFill = $('vbrProgressFill');
const progressMeta = $('vbrProgressMeta');

const resultCard = $('vbrResultCard');
const resultVideo = $('vbrResultVideo');
const resultMeta = $('vbrResultMeta');
const downloadBtn = $('vbrDownloadBtn');
const anotherBtn = $('vbrAnotherBtn');

let bgMode = 'transparent'; // transparent | green | solid | blur | image

compositor = new VideoCompositor(previewCanvas);
const recCaps = detectRecordingCapabilities();

// ============================================================================
// HELPERS
// ============================================================================
function showAlert(el, msg, type = 'error') {
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ''; return; }
  el.className = `vbr-alert ${type}`;
  el.textContent = msg;
  el.hidden = false;
}

function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getCurrentOptions() {
  return {
    bgMode,
    solidColor: solidColorIn.value || '#0f172a',
    blurRadius: parseInt(blurRadiusIn.value, 10) || 14,
    bgImage: customBgImage,
    threshold: (parseInt(thresholdIn.value, 10) || 50) / 100,
    feather: parseInt(featherIn.value, 10) || 3,
    temporalSmoothing: (parseInt(smoothingIn?.value, 10) || 55) / 100,
    splitCompare: splitToggle.checked
  };
}

function syncBgModeUI() {
  bgModeBtns.forEach(b => {
    const on = b.dataset.bg === bgMode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  solidControls.hidden = bgMode !== 'solid';
  blurControls.hidden = bgMode !== 'blur';
  imageControls.hidden = bgMode !== 'image';
  previewCanvas.classList.toggle('checkerboard', bgMode === 'transparent');

  if (alphaNotice) {
    alphaNotice.hidden = !(bgMode === 'transparent' && !recCaps.alphaWebm);
  }
  renderSingleFrameNow();
}

async function ensureEngineReady() {
  if (engineReady && engine.mode === modelSelect.value) return;
  const backend = await engine.init(modelSelect.value, msg => {
    engineBadge.textContent = msg;
  });
  engineReady = true;
  engineBadge.textContent = backend;
}

function renderSingleFrameNow() {
  if (!engineReady || isExporting || sourceVideo.readyState < 2) return;
  const seg = engine.segmentVideoFrame(sourceVideo, performance.now());
  compositor.renderFrame(sourceVideo, seg, getCurrentOptions());
}

function startPreviewLoop() {
  if (isPreviewLoopRunning) return;
  isPreviewLoopRunning = true;
  const tick = now => {
    if (!isPreviewLoopRunning || isExporting) return;
    if (sourceVideo.readyState >= 2) {
      const seg = engine.segmentVideoFrame(sourceVideo, now);
      compositor.renderFrame(sourceVideo, seg, getCurrentOptions());
      if (!isWebcamMode) {
        timeReadout.textContent = `${fmtTime(sourceVideo.currentTime)} / ${fmtTime(sourceVideo.duration)}`;
      }
    }
    if (isWebcamMode || !sourceVideo.paused) {
      previewRafId = requestAnimationFrame(tick);
    } else {
      isPreviewLoopRunning = false;
    }
  };
  previewRafId = requestAnimationFrame(tick);
}

function stopPreviewLoop() {
  isPreviewLoopRunning = false;
  cancelAnimationFrame(previewRafId);
}

function getTargetMaxHeight() {
  const val = resSelect ? resSelect.value : 'auto';
  if (val === 'auto') return MAX_CANVAS_HEIGHT;
  const parsed = parseInt(val, 10);
  return isFinite(parsed) && parsed > 0 ? parsed : MAX_CANVAS_HEIGHT;
}

function fitCanvasToVideo() {
  const vw = sourceVideo.videoWidth || 640;
  const vh = sourceVideo.videoHeight || 360;
  const capH = getTargetMaxHeight();
  const scale = Math.min(1, capH / Math.max(1, vh));
  compositor.resize(Math.round(vw * scale), Math.round(vh * scale));
}

// ============================================================================
// FILE UPLOAD & WEBCAM MODES
// ============================================================================
async function handleVideoFile(file) {
  if (isExporting) return;
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  if (!file) return;

  if (file.size === 0) {
    showAlert(errorBanner, `"${file.name}" is empty (0 bytes). Select a valid MP4, WebM, or MOV video.`, 'error');
    return;
  }
  if (file.size > HARD_MAX_BYTES) {
    showAlert(errorBanner, `"${file.name}" (${P.formatBytes(file.size)}) exceeds the safe in-browser memory cap (${IS_MOBILE ? '250 MB' : '600 MB'}). Trim or compress the video first.`, 'error');
    return;
  }
  const ext = (file.name.includes('.') ? file.name.split('.').pop() : '').toLowerCase();
  if (!(file.type || '').startsWith('video/') && !['mp4', 'webm', 'mov', 'm4v'].includes(ext)) {
    showAlert(errorBanner, `"${file.name}" is not a supported browser video format. Use MP4, WebM, or MOV.`, 'error');
    return;
  }

  stopWebcam();
  stopPreviewLoop();
  if (videoObjUrl) { try { URL.revokeObjectURL(videoObjUrl); } catch {} }
  videoObjUrl = URL.createObjectURL(file);
  currentFile = file;
  isWebcamMode = false;

  sourceVideo.srcObject = null;
  sourceVideo.src = videoObjUrl;
  sourceVideo.loop = false;
  sourceVideo.muted = true;

  const loaded = await new Promise(resolve => {
    const t = setTimeout(() => resolve(false), 6000);
    sourceVideo.onloadeddata = () => { clearTimeout(t); resolve(true); };
    sourceVideo.onerror = () => { clearTimeout(t); resolve(false); };
    sourceVideo.load();
  });

  if (!loaded || !sourceVideo.videoWidth) {
    showAlert(errorBanner, `"${file.name}" could not be decoded by your browser (unsupported codec or damaged file).`, 'error');
    return;
  }

  compositor.resetTemporalState();
  fitCanvasToVideo();
  fileNameEl.textContent = file.name;
  metaDimsEl.textContent = `${sourceVideo.videoWidth}×${sourceVideo.videoHeight}`;
  metaDurEl.textContent = fmtTime(sourceVideo.duration);
  timeReadout.textContent = `00:00 / ${fmtTime(sourceVideo.duration)}`;

  // Helpful non-blocking device guardrails
  const notes = [];
  if (sourceVideo.duration > RECOMMENDED_MAX_DURATION_SEC) {
    notes.push(`This video is ${fmtTime(sourceVideo.duration)} long (recommended ≤ ${RECOMMENDED_MAX_DURATION_SEC}s on ${IS_MOBILE ? 'mobile' : 'desktop'} for smooth RAM usage). You can still proceed or shorten it in Video Trimmer.`);
  }
  if (sourceVideo.videoHeight > RECOMMENDED_MAX_HEIGHT) {
    notes.push(`Input is ${sourceVideo.videoHeight}p; preview & export will scale cleanly to ${MAX_CANVAS_HEIGHT}p for browser stability.`);
  }
  if (notes.length) showAlert(warnBanner, notes.join(' '), 'warn');

  dropzone.hidden = true;
  workspace.hidden = false;
  workspace.classList.add('active');
  resultCard.hidden = true;
  progressCard.hidden = true;
  stopWebcamBtn.hidden = true;
  exportBtn.hidden = false;
  exportBtn.disabled = false;
  playPauseBtn.hidden = false;

  try {
    await ensureEngineReady();
    renderSingleFrameNow();
  } catch (err) {
    showAlert(errorBanner, err.message || 'Could not initialize AI segmentation.', 'error');
  }
}

async function startWebcamMode() {
  if (isExporting) return;
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showAlert(errorBanner, 'Webcam access is not available in this browser or context.', 'error');
    return;
  }

  try {
    stopWebcam();
    webcamStream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    isWebcamMode = true;
    currentFile = null;
    sourceVideo.removeAttribute('src');
    sourceVideo.srcObject = webcamStream;
    await sourceVideo.play();
    compositor.resetTemporalState();
  fitCanvasToVideo();

    fileNameEl.textContent = 'Live Webcam Preview';
    metaDimsEl.textContent = `${sourceVideo.videoWidth}×${sourceVideo.videoHeight}`;
    metaDurEl.textContent = 'Live';
    timeReadout.textContent = 'Live Preview';

    dropzone.hidden = true;
    workspace.hidden = false;
    workspace.classList.add('active');
    resultCard.hidden = true;
    stopWebcamBtn.hidden = false;
    exportBtn.hidden = true;
    playPauseBtn.hidden = true;

    await ensureEngineReady();
    startPreviewLoop();
  } catch (err) {
    showAlert(errorBanner, `Webcam could not start: ${err.message || 'Permission denied or no camera found.'}`, 'error');
  }
}

function stopWebcam() {
  if (webcamStream) {
    webcamStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
    webcamStream = null;
  }
  isWebcamMode = false;
}

// ============================================================================
// VIDEO EXPORT PIPELINE
// ============================================================================
async function runExport() {
  if (!currentFile || isExporting || isWebcamMode) return;
  isExporting = true;
  stopPreviewLoop();
  showAlert(errorBanner, '');
  resultCard.hidden = true;
  progressCard.hidden = false;
  exportBtn.disabled = true;
  cancelBtn.hidden = false;
  replaceBtn.disabled = true;

  exportAbort = new AbortController();

  try {
    await ensureEngineReady();
    progressStatus.textContent = 'Processing frames & encoding WebM locally…';
    progressPct.textContent = '0%';
    progressFill.style.width = '0%';

    const res = await exportProcessedVideo({
      videoEl: sourceVideo,
      outputCanvas: previewCanvas,
      engine,
      compositor,
      getOptions: getCurrentOptions,
      signal: exportAbort.signal,
      onProgress: ({ pct, elapsedSec, etaSec }) => {
        progressPct.textContent = `${pct}%`;
        progressFill.style.width = `${pct}%`;
        progressMeta.textContent = `Elapsed: ${elapsedSec.toFixed(1)}s${etaSec !== null ? ` · Est. remaining: ~${etaSec}s` : ''}`;
      }
    });

    if (outObjUrl) { try { URL.revokeObjectURL(outObjUrl); } catch {} }
    outBlob = res.blob;
    outObjUrl = URL.createObjectURL(res.blob);
    resultVideo.src = outObjUrl;
    resultVideo.load();
    const outName = `${currentFile ? P.baseName(currentFile.name) : 'video'}-no-bg.webm`;
    if (downloadBtn) {
      downloadBtn.href = outObjUrl;
      downloadBtn.download = outName;
    }
    const modeLabel = bgMode === 'transparent'
      ? (res.alphaSupported ? 'Transparent WebM (VP9 Alpha)' : 'Opaque WebM — browser lacks alpha recording (use Green Screen for transparency)')
      : `${res.codecLabel || 'WebM'} · ${bgMode}`;
    const audioLabel = res.hasAudio ? 'Audio preserved' : 'No audio track';
    resultMeta.textContent = `${P.formatBytes(res.blob.size)} · ${modeLabel} · ${audioLabel}`;

    progressStatus.textContent = 'Export complete!';
    progressPct.textContent = '100%';
    progressFill.style.width = '100%';
    resultCard.hidden = false;
    resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    P.toast('Background removed! Video is ready to download.', { type: 'success' });
  } catch (err) {
    if (err && err.message === 'CANCELLED') {
      showAlert(warnBanner, 'Video export cancelled.', 'warn');
    } else {
      showAlert(errorBanner, (err && err.message) || 'Video background removal failed.', 'error');
    }
    progressCard.hidden = true;
  } finally {
    isExporting = false;
    exportAbort = null;
    exportBtn.disabled = !currentFile;
    cancelBtn.hidden = true;
    replaceBtn.disabled = false;
  }
}

function resetAll() {
  if (isExporting && exportAbort) exportAbort.abort();
  stopPreviewLoop();
  stopWebcam();
  sourceVideo.pause();
  sourceVideo.srcObject = null;
  sourceVideo.removeAttribute('src');
  sourceVideo.load();
  resultVideo.removeAttribute('src');

  if (videoObjUrl) { try { URL.revokeObjectURL(videoObjUrl); } catch {} videoObjUrl = null; }
  if (outObjUrl) { try { URL.revokeObjectURL(outObjUrl); } catch {} outObjUrl = null; }
  currentFile = null;
  outBlob = null;

  workspace.hidden = true;
  workspace.classList.remove('active');
  resultCard.hidden = true;
  progressCard.hidden = true;
  dropzone.hidden = false;
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
}

// ============================================================================
// WIRE EVENTS & CLEANUP
// ============================================================================
P.wireDropzone(dropzone, fileInput, files => { if (files && files[0]) handleVideoFile(files[0]); });
browseBtn?.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
replaceBtn?.addEventListener('click', () => { if (!isExporting) fileInput.click(); });
webcamStartBtn?.addEventListener('click', e => { e.stopPropagation(); startWebcamMode(); });
stopWebcamBtn?.addEventListener('click', resetAll);
resetBtn?.addEventListener('click', resetAll);
anotherBtn?.addEventListener('click', () => { resetAll(); fileInput.click(); });

playPauseBtn?.addEventListener('click', () => {
  if (isExporting || isWebcamMode) return;
  if (sourceVideo.paused) {
    sourceVideo.play().then(() => startPreviewLoop()).catch(() => {});
  } else {
    sourceVideo.pause();
    stopPreviewLoop();
  }
});
sourceVideo.addEventListener('play', () => { playPauseBtn.textContent = 'Pause Preview'; });
sourceVideo.addEventListener('pause', () => { playPauseBtn.textContent = 'Play Preview'; });

bgModeBtns.forEach(btn => btn.addEventListener('click', () => {
  bgMode = btn.dataset.bg;
  syncBgModeUI();
}));

solidPresets.forEach(sw => sw.addEventListener('click', () => {
  solidColorIn.value = sw.dataset.color;
  bgMode = 'solid';
  syncBgModeUI();
}));
solidColorIn?.addEventListener('input', () => { bgMode = 'solid'; syncBgModeUI(); });
blurRadiusIn?.addEventListener('input', () => { blurRadiusVal.textContent = `${blurRadiusIn.value}px`; renderSingleFrameNow(); });

bgImageInput?.addEventListener('change', () => {
  const f = bgImageInput.files && bgImageInput.files[0];
  if (!f) return;
  if (bgImgObjUrl) { try { URL.revokeObjectURL(bgImgObjUrl); } catch {} }
  bgImgObjUrl = URL.createObjectURL(f);
  const im = new Image();
  im.onload = () => { customBgImage = im; bgMode = 'image'; syncBgModeUI(); };
  im.src = bgImgObjUrl;
});

thresholdIn?.addEventListener('input', () => { thresholdVal.textContent = `${thresholdIn.value}%`; renderSingleFrameNow(); });
featherIn?.addEventListener('input', () => { featherVal.textContent = `${featherIn.value}px`; renderSingleFrameNow(); });
smoothingIn?.addEventListener('input', () => { smoothingVal.textContent = `${smoothingIn.value}%`; renderSingleFrameNow(); });
splitToggle?.addEventListener('change', renderSingleFrameNow);

resSelect?.addEventListener('change', () => {
  if (!currentFile && !isWebcamMode) return;
  fitCanvasToVideo();
  renderSingleFrameNow();
});

modelSelect?.addEventListener('change', async () => {
  if (!currentFile && !isWebcamMode) return;
  engineReady = false;
  await ensureEngineReady();
  renderSingleFrameNow();
});

exportBtn?.addEventListener('click', runExport);
cancelBtn?.addEventListener('click', () => { if (exportAbort) exportAbort.abort(); });

downloadBtn?.addEventListener('click', e => {
  if (!outBlob) { e.preventDefault(); return; }
  const base = currentFile ? P.baseName(currentFile.name) : 'video';
  P.toast(`Downloading ${base}-no-bg.webm (${P.formatBytes(outBlob.size)})`, { type: 'success' });
});

syncBgModeUI();

window.addEventListener('beforeunload', () => {
  stopPreviewLoop();
  stopWebcam();
  engine.dispose();
  compositor.dispose();
  if (videoObjUrl) { try { URL.revokeObjectURL(videoObjUrl); } catch {} }
  if (bgImgObjUrl) { try { URL.revokeObjectURL(bgImgObjUrl); } catch {} }
  if (outObjUrl) { try { URL.revokeObjectURL(outObjUrl); } catch {} }
});
