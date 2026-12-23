/**
 * PIXNIVO Video Trimmer & Cutter — 100% Browser-Based FFmpeg.wasm NLE Engine
 *
 * Features:
 * - Reuses existing self-hosted FFmpeg.wasm worker & core wrappers (lazy-loaded on demand).
 * - Multi-Core FFmpeg (4 encoder threads + 1 decoder thread) when Cross-Origin Isolation is active,
 *   with automatic single-thread fallback and stall watchdog.
 * - Magic-byte container validation + <video> metadata probe (MP4, MOV, WebM, M4V, AVI, MKV).
 * - Interactive pointer-event timeline (mouse + touch) with Start/End handles, scrub playhead,
 *   frame stepping (-1/+1 frame), playback speed, volume/mute, fullscreen, and Preview Selected Clip.
 * - Two processing modes:
 *     1) Fast Trim: instant stream copy (-c copy) with zero re-encoding & 100% original quality.
 *     2) Precise Trim: frame-accurate re-encode (H.264 / WebM VP8) with optional quality/resolution/audio controls.
 * - Remove Unwanted Sections (Multi-Cut): mark one or more middle ranges to exclude and splice
 *   all kept segments seamlessly with accurate audio-video synchronization.
 */

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const WARN_SIZE_BYTES = (IS_MOBILE ? 200 : 500) * 1024 * 1024;
const MAX_SIZE_BYTES = (IS_MOBILE ? 512 : 1024) * 1024 * 1024;
const FRAME_STEP_SEC = 1 / 30;

const CAN_MULTITHREAD =
  typeof window !== 'undefined' &&
  window.crossOriginIsolated === true &&
  typeof SharedArrayBuffer !== 'undefined';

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
const SUPPORTED_EXTS = new Set(['mp4', 'mov', 'webm', 'm4v', 'avi', 'mkv']);

// State
let currentFile = null;
let currentMeta = { width: 0, height: 0, duration: 0, formatLabel: 'Unknown', ext: 'mp4', hasAudio: true };
let origObjectUrl = null;
let outObjectUrl = null;
let outBlob = null;
let outFilename = '';

let trimStart = 0;
let trimEnd = 0;
let cutSegments = []; // [{ id, start, end }] — unwanted middle ranges to remove
let trimMode = 'fast'; // 'fast' | 'precise'
let previewClipActive = false;
let timelineZoom = 1; // 1 | 2 | 3 | 4
let filmstripJobId = 0;

let ffmpegInstance = null;
let ffmpegIsMt = false;
let cachedWasmUrlMt = null;
let cachedWasmUrlSt = null;
let isProcessing = false;
let cancelRequested = false;
let elapsedTimer = null;

// DOM refs
const dropzone = $('vtDropzone');
const fileInput = $('vtFileInput');
const browseBtn = $('vtBrowseBtn');
const errorBanner = $('vtErrorBanner');
const warnBanner = $('vtWarnBanner');
const engineBadge = $('vtEngineBadge');
const workspace = $('vtWorkspace');

const videoEl = $('vtVideo');
const videoWrap = $('vtVideoWrap');
const fileNameEl = $('vtFileName');
const replaceBtn = $('vtReplaceBtn');
const removeBtn = $('vtRemoveBtn');
const metaSizeEl = $('vtMetaSize');
const metaDurationEl = $('vtMetaDuration');
const metaDimsEl = $('vtMetaDims');
const metaFormatEl = $('vtMetaFormat');

// Transport
const playPauseBtn = $('vtPlayPauseBtn');
const stepBackBtn = $('vtStepBackBtn');
const stepFwdBtn = $('vtStepFwdBtn');
const timeReadout = $('vtTimeReadout');
const muteBtn = $('vtMuteBtn');
const volSlider = $('vtVolSlider');
const speedSelect = $('vtSpeedSelect');
const fullscreenBtn = $('vtFullscreenBtn');

// Timeline
const statStartEl = $('vtStatStart');
const statEndEl = $('vtStatEnd');
const statDurationEl = $('vtStatDuration');
const zoomOutBtn = $('vtZoomOutBtn');
const zoomInBtn = $('vtZoomInBtn');
const zoomLabelEl = $('vtZoomLabel');
const timelineScroll = $('vtTimelineScroll');
const timelineInner = $('vtTimelineInner');
const rulerEl = $('vtRuler');
const trackWrap = $('vtTrackWrap');
const filmstripCanvas = $('vtFilmstripCanvas');
const filmstripStatus = $('vtFilmstripStatus');
const dimLeft = $('vtDimLeft');
const dimRight = $('vtDimRight');
const selectionBar = $('vtSelectionBar');
const cutOverlays = $('vtCutOverlays');
const handleLeft = $('vtHandleLeft');
const handleRight = $('vtHandleRight');
const tipLeft = $('vtTipLeft');
const tipRight = $('vtTipRight');
const playhead = $('vtPlayhead');

// Manual inputs & actions
const startInput = $('vtStartInput');
const endInput = $('vtEndInput');
const setStartBtn = $('vtSetStartBtn');
const setEndBtn = $('vtSetEndBtn');
const previewClipBtn = $('vtPreviewClipBtn');
const resetSelBtn = $('vtResetSelBtn');

// Mode & Cut Sections
const modeButtons = Array.from(document.querySelectorAll('.vt-mode-btn'));
const modeNote = $('vtModeNote');
const addCutBtn = $('vtAddCutBtn');
const clearCutsBtn = $('vtClearCutsBtn');
const cutListEl = $('vtCutList');
const cutHintEl = $('vtCutHint');

// Output Settings
const outFormatSelect = $('vtOutFormat');
const outQualitySelect = $('vtOutQuality');
const outCrfField = $('vtOutCrfField');
const outCrfRange = $('vtOutCrfRange');
const outCrfVal = $('vtOutCrfVal');
const outAudioSelect = $('vtOutAudio');
const outResSelect = $('vtOutRes');
const fastTrimSettingsNote = $('vtFastTrimNote');
const reencodeControlsWrap = $('vtReencodeControls');

// Process & Progress
const trimBtn = $('vtTrimBtn');
const cancelBtn = $('vtCancelBtn');
const progressCard = $('vtProgressCard');
const progressStatus = $('vtProgressStatus');
const progressPct = $('vtProgressPct');
const progressFill = $('vtProgressFill');
const progressMetaLeft = $('vtProgressMetaLeft');
const progressMetaRight = $('vtProgressMetaRight');

// Results
const resultsSection = $('vtResults');
const doneBadge = $('vtDoneBadge');
const resOrigDur = $('vtResOrigDur');
const resOutDur = $('vtResOutDur');
const resSizes = $('vtResSizes');
const resRange = $('vtResRange');
const compareOrigVideo = $('vtCompareOrig');
const compareOutVideo = $('vtCompareOut');
const compareOrigMeta = $('vtCompareOrigMeta');
const compareOutMeta = $('vtCompareOutMeta');
const downloadBtn = $('vtDownloadBtn');
const editAgainBtn = $('vtEditAgainBtn');
const anotherBtn = $('vtAnotherBtn');
const resetBtn = $('vtResetBtn');

if (engineBadge) {
  engineBadge.textContent = CAN_MULTITHREAD
    ? `Multi-Core FFmpeg (${WORKER_THREADS} threads)`
    : 'On-Device FFmpeg';
}

// ============================================================================
// TIME FORMATTING & PARSING
// ============================================================================
function showAlert(el, msg, type = 'error') {
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.className = `vt-alert ${type}`;
  el.textContent = msg;
  el.hidden = false;
}

function formatTime(sec, includeHours = false) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const sStr = s.toFixed(2).padStart(5, '0');
  if (includeHours || h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sStr}`;
  }
  return `${String(m).padStart(2, '0')}:${sStr}`;
}

function formatTimeHMS(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  // Floor to centiseconds so formatted End Time never rounds above actual video duration
  const floored = Math.floor(sec * 100 + 1e-6) / 100;
  const h = Math.floor(floored / 3600);
  const m = Math.floor((floored % 3600) / 60);
  const s = floored % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function parseTimeString(str) {
  const clean = String(str || '').trim();
  if (!clean) return NaN;
  if (/^\d+(\.\d+)?$/.test(clean)) return parseFloat(clean);
  const parts = clean.split(':').map(Number);
  if (parts.some(n => !isFinite(n) || n < 0)) return NaN;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}

function parseFfmpegTime(line) {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
}

function revokeUrl(url) {
  if (url) { try { URL.revokeObjectURL(url); } catch {} }
}

// ============================================================================
// MAGIC-BYTE VALIDATION & METADATA PROBE
// ============================================================================
async function inspectVideoMagic(file) {
  const buf = await file.slice(0, 64).arrayBuffer();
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
    return ascii.toLowerCase().includes('webm')
      ? { container: 'WebM', ext: 'webm' }
      : { container: 'MKV', ext: 'mkv' };
  }
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x41 && b[9] === 0x56 && b[10] === 0x49 && b[11] === 0x20
  ) {
    return { container: 'AVI', ext: 'avi' };
  }
  return null;
}

function probeVideoBlob(blob) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    let doneFlag = false;
    const finish = res => {
      if (doneFlag) return;
      doneFlag = true;
      URL.revokeObjectURL(url);
      resolve(res);
    };
    const timer = setTimeout(() => finish({ playable: false, width: 0, height: 0, duration: 0 }), 5000);
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      finish({
        playable: v.videoWidth > 0 && v.videoHeight > 0,
        width: v.videoWidth || 0,
        height: v.videoHeight || 0,
        duration: isFinite(v.duration) && v.duration > 0 ? v.duration : 0
      });
    };
    v.onerror = () => {
      clearTimeout(timer);
      finish({ playable: false, width: 0, height: 0, duration: 0 });
    };
    v.src = url;
  });
}

// ============================================================================
// KEPT SEGMENTS MATH (Supports Trim Range + Multiple Removed Cut Sections)
// ============================================================================
function getRetainedSegments() {
  const dur = currentMeta.duration || 0;
  if (dur <= 0 || trimEnd <= trimStart) return [];

  // Normalize & merge overlapping cut segments clipped inside [trimStart, trimEnd]
  const clipped = cutSegments
    .map(c => ({ start: Math.max(trimStart, c.start), end: Math.min(trimEnd, c.end) }))
    .filter(c => c.end - c.start >= 0.05)
    .sort((a, b) => a.start - b.start);

  const merged = [];
  for (const c of clipped) {
    if (!merged.length || c.start > merged[merged.length - 1].end) {
      merged.push({ ...c });
    } else {
      merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, c.end);
    }
  }

  const kept = [];
  let cursor = trimStart;
  for (const c of merged) {
    if (c.start - cursor >= 0.05) {
      kept.push({ start: cursor, end: c.start });
    }
    cursor = Math.max(cursor, c.end);
  }
  if (trimEnd - cursor >= 0.05) {
    kept.push({ start: cursor, end: trimEnd });
  }
  return kept;
}

function getSelectedDurationSec() {
  return getRetainedSegments().reduce((sum, s) => sum + (s.end - s.start), 0);
}

// ============================================================================
// REAL VIDEO FRAME THUMBNAIL FILMSTRIP GENERATOR
// ============================================================================
function clearFilmstrip(msg = '') {
  filmstripJobId++;
  if (filmstripCanvas) {
    const ctx = filmstripCanvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, filmstripCanvas.width, filmstripCanvas.height);
  }
  if (filmstripStatus) {
    filmstripStatus.textContent = msg;
    filmstripStatus.classList.toggle('hidden', !msg);
  }
}

async function generateFilmstripThumbnails(url, duration) {
  if (!filmstripCanvas || !url || !isFinite(duration) || duration <= 0) {
    clearFilmstrip('');
    return;
  }
  const jobId = ++filmstripJobId;
  const frameCount = IS_MOBILE ? 10 : 14;
  const tileW = 128;
  const tileH = 76;
  filmstripCanvas.width = tileW * frameCount;
  filmstripCanvas.height = tileH;

  const ctx = filmstripCanvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#141720';
  ctx.fillRect(0, 0, filmstripCanvas.width, filmstripCanvas.height);

  if (filmstripStatus) {
    filmstripStatus.textContent = 'Generating video frames…';
    filmstripStatus.classList.remove('hidden');
  }

  const extractor = document.createElement('video');
  extractor.muted = true;
  extractor.playsInline = true;
  extractor.preload = 'auto';
  extractor.crossOrigin = 'anonymous';
  extractor.src = url;

  const waitLoaded = new Promise(resolve => {
    const t = setTimeout(() => resolve(false), 6000);
    extractor.onloadeddata = () => { clearTimeout(t); resolve(true); };
    extractor.onerror = () => { clearTimeout(t); resolve(false); };
  });
  extractor.load();
  const ready = await waitLoaded;
  if (!ready || jobId !== filmstripJobId || extractor.videoWidth === 0) {
    extractor.removeAttribute('src');
    extractor.load();
    if (jobId === filmstripJobId && filmstripStatus) {
      filmstripStatus.textContent = '';
      filmstripStatus.classList.add('hidden');
    }
    return;
  }

  const vw = extractor.videoWidth;
  const vh = extractor.videoHeight;
  const srcAspect = vw / Math.max(1, vh);
  const dstAspect = tileW / tileH;

  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (srcAspect > dstAspect) {
    sw = vh * dstAspect;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / dstAspect;
    sy = (vh - sh) / 2;
  }

  const seekTo = tSec => new Promise(resolve => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      extractor.removeEventListener('seeked', onSeeked);
      resolve();
    };
    const onSeeked = () => finish();
    extractor.addEventListener('seeked', onSeeked, { once: true });
    setTimeout(finish, 900);
    try {
      extractor.currentTime = Math.max(0, Math.min(duration - 0.02, tSec));
    } catch {
      finish();
    }
  });

  for (let i = 0; i < frameCount; i++) {
    if (jobId !== filmstripJobId) break;
    const sampleTime = frameCount === 1 ? 0 : (duration * (i + 0.5)) / frameCount;
    await seekTo(sampleTime);
    if (jobId !== filmstripJobId) break;
    try {
      ctx.drawImage(extractor, sx, sy, sw, sh, i * tileW, 0, tileW, tileH);
      if (i > 0) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(i * tileW, 0, 1, tileH);
      }
      if (i === 0 && filmstripStatus) {
        filmstripStatus.classList.add('hidden');
      }
    } catch {}
  }

  extractor.pause();
  extractor.removeAttribute('src');
  extractor.load();
  if (jobId === filmstripJobId && filmstripStatus) {
    filmstripStatus.classList.add('hidden');
  }
}

// ============================================================================
// TIMELINE & UI SYNCHRONIZATION
// ============================================================================
function setTimelineZoom(nextZoom) {
  timelineZoom = Math.max(1, Math.min(4, nextZoom));
  if (timelineInner) {
    timelineInner.style.width = `${timelineZoom * 100}%`;
  }
  if (zoomLabelEl) zoomLabelEl.textContent = `${timelineZoom}×`;
  if (zoomOutBtn) zoomOutBtn.disabled = timelineZoom <= 1;
  if (zoomInBtn) zoomInBtn.disabled = timelineZoom >= 4;
  renderRuler();
}

function renderRuler() {
  if (!rulerEl) return;
  const dur = currentMeta.duration || 0;
  const ticks = (IS_MOBILE ? 4 : 6) * timelineZoom;
  const labels = [];
  for (let i = 0; i <= ticks; i++) {
    labels.push(`<span>${formatTime((dur * i) / ticks)}</span>`);
  }
  rulerEl.innerHTML = labels.join('');
}

function updateTimelineUI() {
  const dur = currentMeta.duration || 0;
  if (dur <= 0) return;

  const leftPct = Math.max(0, Math.min(100, (trimStart / dur) * 100));
  const rightPct = Math.max(leftPct, Math.min(100, (trimEnd / dur) * 100));

  dimLeft.style.width = `${leftPct}%`;
  dimRight.style.width = `${100 - rightPct}%`;
  selectionBar.style.left = `${leftPct}%`;
  selectionBar.style.width = `${rightPct - leftPct}%`;
  handleLeft.style.left = `${leftPct}%`;
  handleRight.style.left = `${rightPct}%`;

  handleLeft.setAttribute('aria-valuenow', trimStart.toFixed(2));
  handleLeft.setAttribute('aria-valuemax', dur.toFixed(2));
  handleRight.setAttribute('aria-valuenow', trimEnd.toFixed(2));
  handleRight.setAttribute('aria-valuemax', dur.toFixed(2));

  // Render red striped overlays for excluded cut sections
  cutOverlays.innerHTML = cutSegments
    .map(c => {
      const l = (Math.max(0, c.start) / dur) * 100;
      const w = (Math.max(0, Math.min(dur, c.end) - Math.max(0, c.start)) / dur) * 100;
      return `<div class="vt-cut-band" style="left:${l}%;width:${w}%;"></div>`;
    })
    .join('');

  const keptDur = getSelectedDurationSec();
  const startFmt = formatTime(trimStart);
  const endFmt = formatTime(trimEnd);
  statStartEl.textContent = startFmt;
  statEndEl.textContent = endFmt;
  statDurationEl.textContent = `${keptDur.toFixed(2)}s`;
  if (tipLeft) tipLeft.textContent = startFmt;
  if (tipRight) tipRight.textContent = endFmt;

  if (document.activeElement !== startInput) startInput.value = formatTimeHMS(trimStart);
  if (document.activeElement !== endInput) endInput.value = formatTimeHMS(trimEnd);

  renderCutList();
  syncModeAndSettingsUI();
}

function updatePlayheadUI() {
  const dur = currentMeta.duration || 0;
  const cur = videoEl ? videoEl.currentTime || 0 : 0;
  const pct = dur > 0 ? Math.max(0, Math.min(100, (cur / dur) * 100)) : 0;
  playhead.style.left = `${pct}%`;
  timeReadout.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
}

function renderCutList() {
  if (!cutListEl) return;
  if (!cutSegments.length) {
    cutListEl.innerHTML = '';
    clearCutsBtn.hidden = true;
    cutHintEl.textContent = 'Select a range on the timeline and click "Mark Range to Remove" to cut out unwanted middle sections.';
    return;
  }
  clearCutsBtn.hidden = false;
  cutHintEl.textContent = `${cutSegments.length} unwanted section${cutSegments.length > 1 ? 's' : ''} marked in red will be removed and the remaining clips joined seamlessly.`;
  cutListEl.innerHTML = cutSegments
    .map(c => `
      <div class="vt-cut-chip">
        <span>Cut: ${formatTime(c.start)} → ${formatTime(c.end)} (-${(c.end - c.start).toFixed(1)}s)</span>
        <button type="button" data-del-cut="${c.id}" aria-label="Remove cut segment">&times;</button>
      </div>`)
    .join('');
}

function syncModeAndSettingsUI() {
  const hasCuts = cutSegments.length > 0;
  const fmtMismatch = outFormatSelect.value === 'webm' && currentMeta.ext !== 'webm';
  const resChanged = outResSelect.value !== 'original';
  const qualChanged = outQualitySelect.value !== 'original';

  // Multi-cut or format/resolution/quality changes require Precise Trim (re-encoding)
  const mustPrecise = hasCuts || fmtMismatch || resChanged || qualChanged;
  if (mustPrecise && trimMode === 'fast') {
    trimMode = 'precise';
  }

  modeButtons.forEach(b => {
    const on = b.dataset.mode === trimMode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });

  const isFast = trimMode === 'fast';
  if (reencodeControlsWrap) {
    reencodeControlsWrap.hidden = isFast;
  }
  if (fastTrimSettingsNote) {
    fastTrimSettingsNote.hidden = !isFast;
  }

  if (modeNote) {
    if (hasCuts) {
      modeNote.textContent = 'Multi-section removal automatically uses Precise Trim so retained clips splice together cleanly with locked audio sync.';
      modeNote.hidden = false;
    } else if (isFast) {
      modeNote.textContent = 'Fast Trim uses lossless stream copying (no video re-encoding). Cuts complete in seconds with 100% original quality, aligned to nearest keyframes.';
      modeNote.hidden = false;
    } else {
      modeNote.textContent = 'Precise Trim re-encodes the selected clip for frame-accurate start and end boundaries and supports format, quality, and resolution controls.';
      modeNote.hidden = false;
    }
  }

  trimBtn.disabled = !currentFile || isProcessing || getSelectedDurationSec() < 0.1;
}

// ============================================================================
// TIMELINE POINTER DRAGGING (Mouse + Touch)
// ============================================================================
function timeFromClientX(clientX) {
  const rect = trackWrap.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  return ratio * (currentMeta.duration || 0);
}

function wireHandleDrag(handleEl, which) {
  handleEl.addEventListener('pointerdown', e => {
    if (!currentMeta.duration) return;
    e.preventDefault();
    e.stopPropagation();
    handleEl.classList.add('dragging');
    try { handleEl.setPointerCapture(e.pointerId); } catch {}
    const onMove = ev => {
      const t = timeFromClientX(ev.clientX);
      if (which === 'left') {
        trimStart = Math.max(0, Math.min(t, trimEnd - 0.1));
        if (videoEl) videoEl.currentTime = trimStart;
      } else {
        trimEnd = Math.min(currentMeta.duration, Math.max(t, trimStart + 0.1));
        if (videoEl) videoEl.currentTime = trimEnd;
      }
      updateTimelineUI();
      updatePlayheadUI();
    };
    const onUp = ev => {
      handleEl.classList.remove('dragging');
      try { handleEl.releasePointerCapture(ev.pointerId); } catch {}
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });

  // Keyboard accessibility for handles
  handleEl.addEventListener('keydown', e => {
    const step = e.shiftKey ? 1 : 0.1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' ? -step : step;
      if (which === 'left') {
        trimStart = Math.max(0, Math.min(trimStart + delta, trimEnd - 0.1));
        if (videoEl) videoEl.currentTime = trimStart;
      } else {
        trimEnd = Math.min(currentMeta.duration, Math.max(trimEnd + delta, trimStart + 0.1));
        if (videoEl) videoEl.currentTime = trimEnd;
      }
      updateTimelineUI();
      updatePlayheadUI();
    }
  });
}

wireHandleDrag(handleLeft, 'left');
wireHandleDrag(handleRight, 'right');

// Scrubbing on timeline track
trackWrap.addEventListener('pointerdown', e => {
  if (handleLeft.contains(e.target) || handleRight.contains(e.target)) return;
  if (!currentMeta.duration) return;
  e.preventDefault();
  try { trackWrap.setPointerCapture(e.pointerId); } catch {}
  const seek = ev => {
    const t = timeFromClientX(ev.clientX);
    if (videoEl) videoEl.currentTime = t;
    updatePlayheadUI();
  };
  seek(e);
  const onUp = ev => {
    try { trackWrap.releasePointerCapture(ev.pointerId); } catch {}
    window.removeEventListener('pointermove', seek);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
  window.addEventListener('pointermove', seek);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
});

// ============================================================================
// FILE LOADING & VALIDATION
// ============================================================================
async function handleSelectedFile(file) {
  if (isProcessing) {
    P.toast('Trimming is currently running. Cancel it before loading another video.', { type: 'warning' });
    return;
  }

  showAlert(errorBanner, '');
  showAlert(warnBanner, '');

  if (!file) return;
  if (file.size === 0) {
    showAlert(errorBanner, `"${file.name}" is empty (0 bytes). Please select a valid video file.`, 'error');
    return;
  }
  if (file.size > MAX_SIZE_BYTES) {
    showAlert(
      errorBanner,
      `"${file.name}" (${P.formatBytes(file.size)}) exceeds the safe browser RAM limit (${IS_MOBILE ? '512 MB on mobile' : '1 GB on desktop'}). Please use a smaller file.`,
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
      `"${file.name}" does not appear to be a supported video file. Upload a valid MP4, MOV, WebM, M4V, AVI, or MKV video.`,
      'error'
    );
    return;
  }
  if (!magic && mimeIsVideo && !SUPPORTED_EXTS.has(ext)) {
    showAlert(
      errorBanner,
      `"${file.name}" uses an unsupported container. Supported formats are MP4, MOV, WebM, M4V, AVI, and MKV.`,
      'error'
    );
    return;
  }

  const probe = await probeVideoBlob(file);
  if (!probe.playable && !magic) {
    showAlert(
      errorBanner,
      `"${file.name}" could not be read. The file may be corrupted or not a valid video.`,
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

  trimStart = 0;
  trimEnd = probe.duration || 0;
  cutSegments = [];
  trimMode = 'fast';
  outFormatSelect.value = detectedExt === 'webm' ? 'webm' : 'mp4';
  outQualitySelect.value = 'original';
  outResSelect.value = 'original';
  outAudioSelect.value = 'keep';

  fileNameEl.textContent = file.name;
  metaSizeEl.textContent = P.formatBytes(file.size);
  metaDurationEl.textContent = formatTime(probe.duration);
  metaDimsEl.textContent = probe.width && probe.height ? `${probe.width} × ${probe.height}` : 'Detected on trim';
  metaFormatEl.textContent = detectedFormat;

  videoEl.src = origObjectUrl;
  videoEl.load();

  if (file.size > WARN_SIZE_BYTES) {
    showAlert(
      warnBanner,
      `Large file (${P.formatBytes(file.size)}). Use Fast Trim for instant lossless cutting with lower memory usage.`,
      'warn'
    );
  } else if (!probe.playable && magic) {
    showAlert(
      warnBanner,
      `Your browser cannot preview ${detectedFormat} natively, so timeline scrubbing may be limited. Enter Start/End times manually and use Precise Trim to export a playable MP4.`,
      'warn'
    );
  }

  dropzone.hidden = true;
  workspace.classList.add('active');
  resultsSection.hidden = true;
  progressCard.hidden = true;

  setTimelineZoom(1);
  updateTimelineUI();
  updatePlayheadUI();
  if (probe.playable && probe.duration > 0) {
    generateFilmstripThumbnails(origObjectUrl, probe.duration);
  } else {
    clearFilmstrip('');
  }
}

function resetAll(showDrop = true) {
  if (isProcessing) return;
  clearFilmstrip('');
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  origObjectUrl = null;
  outObjectUrl = null;
  currentFile = null;
  outBlob = null;
  outFilename = '';
  trimStart = 0;
  trimEnd = 0;
  cutSegments = [];
  previewClipActive = false;

  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();
  compareOrigVideo.removeAttribute('src');
  compareOutVideo.removeAttribute('src');

  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  resultsSection.hidden = true;
  progressCard.hidden = true;
  trimBtn.disabled = true;

  if (showDrop) {
    workspace.classList.remove('active');
    dropzone.hidden = false;
  }
}

// ============================================================================
// FFMPEG.WASM LAZY INITIALIZATION (Reuses PIXNIVO Shared Vendor Workers)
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
        return URL.createObjectURL(new Blob(chunks, { type: 'application/wasm' }));
      }
      const buf = await resp.arrayBuffer();
      return URL.createObjectURL(new Blob([buf], { type: 'application/wasm' }));
    } catch (e) {
      if (e && e.message === 'CANCELLED') throw e;
      lastErr = e;
    }
  }
  throw new Error(`Could not load the FFmpeg.wasm video engine (${lastErr ? lastErr.message : 'network error'}).`);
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
    throw new Error('Your browser does not support WebAssembly Web Workers required for local video trimming.');
  }

  onStatus('Loading local FFmpeg.wasm engine…', 0, true);
  const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');

  if (CAN_MULTITHREAD && !forceSingleThread) {
    try {
      cachedWasmUrlMt = await downloadWasmWithProgress(WASM_SOURCES_MT, cachedWasmUrlMt, (loaded, total) => {
        if (total > 0) {
          onStatus(`Downloading video engine (${P.formatBytes(loaded)} / ${P.formatBytes(total)})…`, Math.min(99, Math.round((loaded / total) * 100)), false);
        } else {
          onStatus(`Downloading video engine (${P.formatBytes(loaded)})…`, 0, true);
        }
      });
      if (cancelRequested) throw new Error('CANCELLED');
      const ff = new FFmpeg();
      onStatus(`Initializing multi-core engine (${WORKER_THREADS} threads)…`, 0, true);
      await ff.load({
        classWorkerURL: '/assets/vendor/ffmpeg/worker.js',
        coreURL: '/assets/vendor/ffmpeg-mt/ffmpeg-core.js',
        wasmURL: cachedWasmUrlMt,
        workerURL: '/assets/vendor/ffmpeg-mt/ffmpeg-core.worker.js'
      });
      ffmpegInstance = ff;
      ffmpegIsMt = true;
      return ff;
    } catch (mtErr) {
      if (mtErr && mtErr.message === 'CANCELLED') throw mtErr;
    }
  }

  cachedWasmUrlSt = await downloadWasmWithProgress(WASM_SOURCES_ST, cachedWasmUrlSt, (loaded, total) => {
    if (total > 0) {
      onStatus(`Downloading video engine (${P.formatBytes(loaded)} / ${P.formatBytes(total)})…`, Math.min(99, Math.round((loaded / total) * 100)), false);
    } else {
      onStatus(`Downloading video engine (${P.formatBytes(loaded)})…`, 0, true);
    }
  });
  if (cancelRequested) throw new Error('CANCELLED');

  const ff = new FFmpeg();
  onStatus('Initializing FFmpeg WebAssembly worker…', 0, true);
  await ff.load({
    classWorkerURL: '/assets/vendor/ffmpeg/worker.js',
    coreURL: '/assets/vendor/ffmpeg/ffmpeg-core.js',
    wasmURL: cachedWasmUrlSt
  });
  ffmpegInstance = ff;
  ffmpegIsMt = false;
  return ff;
}

// ============================================================================
// BUILD FFMPEG TRIM / MULTI-CUT COMMANDS
// ============================================================================
function buildTrimCommand(inputPath, outputName, keptSegments, options) {
  const { mode, outFmt, crf, res, audioMode, includeAudio } = options;
  const args = ['-y'];
  if (ffmpegIsMt) args.push('-threads', '1');

  // CASE 1: FAST TRIM (Single segment, stream copy — instant & 100% lossless)
  if (mode === 'fast' && keptSegments.length === 1) {
    const seg = keptSegments[0];
    args.push('-ss', seg.start.toFixed(3), '-to', seg.end.toFixed(3), '-i', inputPath);
    args.push('-map', '0:v:0');
    if (audioMode === 'none') {
      args.push('-an');
    } else {
      args.push('-map', '0:a:0?');
    }
    args.push('-sn', '-dn', '-c', 'copy', '-avoid_negative_ts', 'make_zero');
    if (outFmt === 'mp4') args.push('-movflags', '+faststart');
    args.push(outputName);
    return args;
  }

  // CASE 2: PRECISE SINGLE-SEGMENT TRIM (Frame-accurate re-encode)
  if (keptSegments.length === 1) {
    const seg = keptSegments[0];
    args.push('-i', inputPath);
    args.push('-ss', seg.start.toFixed(3), '-to', seg.end.toFixed(3));
    args.push('-map', '0:v:0');
    if (audioMode !== 'none') args.push('-map', '0:a:0?');
    args.push('-sn', '-dn');

    const hasEven = currentMeta.width > 0 && currentMeta.height > 0 && currentMeta.width % 2 === 0 && currentMeta.height % 2 === 0;
    if (res !== 'original') {
      const targetH = parseInt(res, 10);
      if (currentMeta.height > 0 && currentMeta.height <= targetH) {
        if (!hasEven) args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
      } else {
        args.push('-vf', `scale=-2:'min(${targetH},ih)':flags=fast_bilinear`);
      }
    } else if (!hasEven) {
      args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    }

    appendEncoderArgs(args, outFmt, crf, audioMode);
    args.push(outputName);
    return args;
  }

  // CASE 3: MULTI-SEGMENT CUT (Remove unwanted middle sections & splice cleanly)
  args.push('-i', inputPath);
  const n = keptSegments.length;
  const filterParts = [];
  const concatInputs = [];

  const scaleFilter = (() => {
    const hasEven = currentMeta.width > 0 && currentMeta.height > 0 && currentMeta.width % 2 === 0 && currentMeta.height % 2 === 0;
    if (res !== 'original') {
      const targetH = parseInt(res, 10);
      if (!(currentMeta.height > 0 && currentMeta.height <= targetH)) {
        return `,scale=-2:'min(${targetH},ih)':flags=fast_bilinear`;
      }
    }
    return hasEven ? '' : ',scale=trunc(iw/2)*2:trunc(ih/2)*2';
  })();

  const withAudio = includeAudio && audioMode !== 'none';
  keptSegments.forEach((seg, idx) => {
    filterParts.push(`[0:v]trim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},setpts=PTS-STARTPTS${scaleFilter}[v${idx}]`);
    if (withAudio) {
      filterParts.push(`[0:a]atrim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},asetpts=PTS-STARTPTS[a${idx}]`);
      concatInputs.push(`[v${idx}][a${idx}]`);
    } else {
      concatInputs.push(`[v${idx}]`);
    }
  });

  if (withAudio) {
    filterParts.push(`${concatInputs.join('')}concat=n=${n}:v=1:a=1[outv][outa]`);
    args.push('-filter_complex', filterParts.join(';'), '-map', '[outv]', '-map', '[outa]');
  } else {
    filterParts.push(`${concatInputs.join('')}concat=n=${n}:v=1:a=0[outv]`);
    args.push('-filter_complex', filterParts.join(';'), '-map', '[outv]');
  }

  appendEncoderArgs(args, outFmt, crf, withAudio ? audioMode : 'none');
  args.push(outputName);
  return args;
}

function appendEncoderArgs(args, outFmt, crf, audioMode) {
  if (outFmt === 'webm') {
    args.push('-c:v', 'libvpx', '-crf', String(crf), '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '8', '-auto-alt-ref', '0');
    if (audioMode === 'none') args.push('-an');
    else args.push('-c:a', 'libopus', '-b:a', '128k');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'superfast', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
    if (ffmpegIsMt && WORKER_THREADS > 1) args.push('-threads', String(WORKER_THREADS));
    if (audioMode === 'none') args.push('-an');
    else args.push('-c:a', 'aac', '-b:a', '128k');
  }
}

// ============================================================================
// MAIN TRIM EXECUTION
// ============================================================================
function setProgressUI(statusText, pct, indeterminate = false) {
  progressCard.hidden = false;
  progressStatus.textContent = statusText;
  if (indeterminate) {
    progressPct.textContent = 'Working…';
    progressFill.classList.add('indeterminate');
    progressFill.style.width = '';
  } else {
    const c = Math.max(0, Math.min(100, Math.round(pct)));
    progressPct.textContent = `${c}%`;
    progressFill.classList.remove('indeterminate');
    progressFill.style.width = `${c}%`;
  }
}

async function runTrim() {
  if (!currentFile || isProcessing) return;

  const keptSegments = getRetainedSegments();
  const targetDur = getSelectedDurationSec();
  if (!keptSegments.length || targetDur < 0.1) {
    showAlert(errorBanner, 'Your selection is empty. Make sure End Time is greater than Start Time and at least 0.1s remains.', 'error');
    return;
  }

  isProcessing = true;
  cancelRequested = false;
  showAlert(errorBanner, '');
  resultsSection.hidden = true;
  trimBtn.disabled = true;
  replaceBtn.disabled = true;
  removeBtn.disabled = true;
  cancelBtn.hidden = false;

  const startTime = Date.now();
  const effectiveMode = keptSegments.length > 1 ? 'precise' : trimMode;
  const outFmt = effectiveMode === 'fast'
    ? (['mp4', 'mov', 'm4v', 'webm', 'mkv'].includes(currentMeta.ext) ? (currentMeta.ext === 'webm' ? 'webm' : 'mp4') : 'mp4')
    : (outFormatSelect.value === 'webm' ? 'webm' : 'mp4');

  const crf = outQualitySelect.value === 'high' ? 20 : (outQualitySelect.value === 'custom' ? parseInt(outCrfRange.value, 10) || 24 : 24);
  const res = outResSelect.value;
  const audioMode = outAudioSelect.value;

  progressMetaLeft.textContent = `Mode: ${effectiveMode === 'fast' ? 'Fast Trim (Stream Copy)' : 'Precise Trim'} · Target: ${targetDur.toFixed(1)}s`;
  progressMetaRight.textContent = 'Elapsed: 0s';
  elapsedTimer = setInterval(() => {
    progressMetaRight.textContent = `Elapsed: ${Math.floor((Date.now() - startTime) / 1000)}s`;
  }, 500);

  const inName = `input.${currentMeta.ext || 'mp4'}`;
  const outName = `trimmed.${outFmt}`;
  let ffmpeg = null;
  let lastLogs = [];

  try {
    ffmpeg = await ensureFfmpegLoaded((msg, pct, indet) => setProgressUI(msg, pct, indet), false);
    if (cancelRequested) throw new Error('CANCELLED');

    setProgressUI('Loading video into local workspace…', 0, true);
    const fileBuf = new Uint8Array(await currentFile.arrayBuffer());
    if (cancelRequested) throw new Error('CANCELLED');
    await ffmpeg.writeFile(inName, fileBuf);

    let lastActivityAt = Date.now();
    let stalled = false;
    let lastPct = 0;

    const onLog = ({ message }) => {
      if (!message) return;
      lastActivityAt = Date.now();
      lastLogs.push(message);
      if (lastLogs.length > 40) lastLogs.shift();
      const curSec = parseFfmpegTime(message);
      if (curSec !== null && targetDur > 0) {
        const pct = Math.min(99, Math.round((curSec / targetDur) * 100));
        lastPct = Math.max(lastPct, pct);
        setProgressUI(`Trimming video (${formatTime(curSec)} / ${formatTime(targetDur)})…`, lastPct, false);
      }
    };

    ffmpeg.on('log', onLog);

    const watchdog = setInterval(() => {
      if (Date.now() - lastActivityAt > 45000) {
        stalled = true;
        clearInterval(watchdog);
        try { ffmpeg.terminate(); } catch {}
        ffmpegInstance = null;
      }
    }, 2000);

    setProgressUI(
      effectiveMode === 'fast' ? 'Fast trimming (lossless stream copy)…' : 'Precise trimming (frame-accurate encoding)…',
      0,
      true
    );

    let exitCode;
    try {
      const cmd = buildTrimCommand(inName, outName, keptSegments, {
        mode: effectiveMode,
        outFmt,
        crf,
        res,
        audioMode,
        includeAudio: true
      });
      exitCode = await ffmpeg.exec(cmd);

      // If multi-cut failed because input has no audio stream (0:a missing), retry video-only multi-cut!
      if (exitCode !== 0 && !cancelRequested && !stalled && keptSegments.length > 1) {
        const noAudioErr = lastLogs.some(l => /Stream specifier :a|matches no streams|Invalid argument/i.test(l));
        if (noAudioErr) {
          setProgressUI('Video-only track detected — splicing video segments…', 0, true);
          try { await ffmpeg.deleteFile(outName); } catch {}
          const videoOnlyCmd = buildTrimCommand(inName, outName, keptSegments, {
            mode: 'precise',
            outFmt,
            crf,
            res,
            audioMode: 'none',
            includeAudio: false
          });
          exitCode = await ffmpeg.exec(videoOnlyCmd);
        }
      }

      // If Fast Trim stream-copy failed due to incompatible codec/container, auto-fallback to Precise Trim!
      if (exitCode !== 0 && !cancelRequested && !stalled && effectiveMode === 'fast') {
        setProgressUI('Stream copy incompatible with container — switching to Precise Trim…', 0, true);
        try { await ffmpeg.deleteFile(outName); } catch {}
        const fallbackCmd = buildTrimCommand(inName, outName, keptSegments, {
          mode: 'precise',
          outFmt,
          crf,
          res,
          audioMode,
          includeAudio: true
        });
        exitCode = await ffmpeg.exec(fallbackCmd);
      }
    } finally {
      clearInterval(watchdog);
      try { ffmpeg.off('log', onLog); } catch {}
    }

    if (cancelRequested) throw new Error('CANCELLED');
    if (stalled) throw new Error('Video trimming stalled. Try Fast Trim or a shorter clip.');
    if (exitCode !== 0) {
      const tail = lastLogs.slice(-3).join(' | ');
      throw new Error(`Could not trim this video (exit code ${exitCode}). ${tail || 'Unsupported codec or damaged file.'}`);
    }

    setProgressUI('Verifying trimmed video…', 99, false);
    const outData = await ffmpeg.readFile(outName);
    const mime = outFmt === 'webm' ? 'video/webm' : 'video/mp4';
    const blob = new Blob([outData.buffer], { type: mime });

    if (!blob || blob.size === 0) {
      throw new Error('Trimming produced an empty file. Try Precise Trim mode.');
    }

    const outProbe = await probeVideoBlob(blob);

    revokeUrl(outObjectUrl);
    outBlob = blob;
    outObjectUrl = URL.createObjectURL(blob);
    outFilename = `${P.baseName(currentFile.name)}-trimmed.${outFmt}`;

    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    doneBadge.textContent = `Trimmed in ${elapsedSec}s (${effectiveMode === 'fast' ? 'Fast Trim' : 'Precise Trim'})`;
    resOrigDur.textContent = formatTime(currentMeta.duration);
    resOutDur.textContent = formatTime(outProbe.duration || targetDur);
    resSizes.textContent = `${P.formatBytes(currentFile.size)} → ${P.formatBytes(blob.size)}`;
    resRange.textContent = cutSegments.length
      ? `${formatTime(trimStart)}–${formatTime(trimEnd)} (-${cutSegments.length} cut${cutSegments.length > 1 ? 's' : ''}) · ${outFmt.toUpperCase()}`
      : `${formatTime(trimStart)} → ${formatTime(trimEnd)} · ${outFmt.toUpperCase()}`;

    compareOrigVideo.src = origObjectUrl;
    compareOutVideo.src = outObjectUrl;
    compareOrigMeta.textContent = `${formatTime(currentMeta.duration)} · ${P.formatBytes(currentFile.size)}`;
    compareOutMeta.textContent = `${formatTime(outProbe.duration || targetDur)} · ${P.formatBytes(blob.size)}`;

    setProgressUI(`Trimming complete in ${elapsedSec}s!`, 100, false);
    resultsSection.hidden = false;
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    P.toast('Video trimmed successfully!', { type: 'success' });
  } catch (err) {
    if (cancelRequested || (err && err.message === 'CANCELLED')) {
      showAlert(errorBanner, 'Trimming was cancelled. Your selection is still preserved.', 'warn');
      progressCard.hidden = true;
    } else {
      const msg = (err && err.message) ? err.message : 'Unexpected error while trimming video.';
      showAlert(errorBanner, /memory|oom|allocation/i.test(msg) ? 'Browser ran out of memory. Try Fast Trim or a shorter clip.' : msg, 'error');
      progressCard.hidden = true;
    }
  } finally {
    clearInterval(elapsedTimer);
    elapsedTimer = null;
    if (ffmpeg && ffmpeg.loaded && !cancelRequested) {
      try { await ffmpeg.deleteFile(inName); } catch {}
      try { await ffmpeg.deleteFile(outName); } catch {}
    }
    isProcessing = false;
    cancelRequested = false;
    cancelBtn.hidden = true;
    replaceBtn.disabled = false;
    removeBtn.disabled = false;
    syncModeAndSettingsUI();
  }
}

// ============================================================================
// WIRE EVENTS & TRANSPORT CONTROLS
// ============================================================================
P.wireDropzone(dropzone, fileInput, files => {
  if (files && files[0]) handleSelectedFile(files[0]);
});

browseBtn?.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
replaceBtn?.addEventListener('click', () => { if (!isProcessing) fileInput.click(); });
removeBtn?.addEventListener('click', () => resetAll(true));
anotherBtn?.addEventListener('click', () => { resetAll(true); fileInput.click(); });
editAgainBtn?.addEventListener('click', () => {
  resultsSection.hidden = true;
  progressCard.hidden = true;
  workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
resetBtn?.addEventListener('click', () => resetAll(true));

// Video player events
videoEl.addEventListener('timeupdate', () => {
  updatePlayheadUI();
  if (previewClipActive) {
    const cur = videoEl.currentTime;
    // Automatically jump over any excluded cut section during Preview Selected Clip!
    for (const c of cutSegments) {
      if (cur >= c.start && cur < c.end - 0.04) {
        videoEl.currentTime = c.end;
        return;
      }
    }
    if (cur >= trimEnd) {
      videoEl.pause();
      previewClipActive = false;
    }
  }
});

videoEl.addEventListener('play', () => {
  playPauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg><span>Pause</span>';
});
videoEl.addEventListener('pause', () => {
  playPauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg><span>Play</span>';
});

playPauseBtn?.addEventListener('click', () => {
  previewClipActive = false;
  if (videoEl.paused) videoEl.play().catch(() => {});
  else videoEl.pause();
});

videoWrap?.addEventListener('click', () => {
  if (!currentFile) return;
  previewClipActive = false;
  if (videoEl.paused) videoEl.play().catch(() => {});
  else videoEl.pause();
});

zoomOutBtn?.addEventListener('click', () => setTimelineZoom(timelineZoom - 1));
zoomInBtn?.addEventListener('click', () => setTimelineZoom(timelineZoom + 1));

stepBackBtn?.addEventListener('click', () => {
  videoEl.pause();
  videoEl.currentTime = Math.max(0, (videoEl.currentTime || 0) - FRAME_STEP_SEC);
  updatePlayheadUI();
});
stepFwdBtn?.addEventListener('click', () => {
  videoEl.pause();
  videoEl.currentTime = Math.min(currentMeta.duration || 0, (videoEl.currentTime || 0) + FRAME_STEP_SEC);
  updatePlayheadUI();
});

muteBtn?.addEventListener('click', () => {
  videoEl.muted = !videoEl.muted;
  muteBtn.setAttribute('aria-pressed', videoEl.muted ? 'true' : 'false');
  muteBtn.textContent = videoEl.muted ? 'Unmute' : 'Mute';
});

volSlider?.addEventListener('input', () => {
  videoEl.volume = parseFloat(volSlider.value);
  videoEl.muted = videoEl.volume === 0;
  muteBtn.textContent = videoEl.muted ? 'Unmute' : 'Mute';
});

speedSelect?.addEventListener('change', () => {
  videoEl.playbackRate = parseFloat(speedSelect.value) || 1;
});

fullscreenBtn?.addEventListener('click', () => {
  if (videoEl.requestFullscreen) videoEl.requestFullscreen().catch(() => {});
  else if (videoEl.webkitEnterFullscreen) videoEl.webkitEnterFullscreen();
});

// Start / End manual inputs & buttons
setStartBtn?.addEventListener('click', () => {
  const cur = videoEl.currentTime || 0;
  if (cur < trimEnd - 0.1) {
    trimStart = cur;
    updateTimelineUI();
  } else {
    showAlert(errorBanner, 'Start Time must be earlier than End Time.', 'warn');
  }
});
setEndBtn?.addEventListener('click', () => {
  const cur = videoEl.currentTime || 0;
  if (cur > trimStart + 0.1) {
    trimEnd = cur;
    updateTimelineUI();
  } else {
    showAlert(errorBanner, 'End Time must be later than Start Time.', 'warn');
  }
});

function applyManualTime(which) {
  showAlert(errorBanner, '');
  const dur = currentMeta.duration || 0;
  let val = parseTimeString(which === 'start' ? startInput.value : endInput.value);
  if (!isFinite(val)) {
    showAlert(errorBanner, 'Invalid time format. Use HH:MM:SS or MM:SS (for example 00:00:05.00).', 'error');
    updateTimelineUI();
    return;
  }
  // Tolerance for centisecond display rounding (e.g. 10.006s shown as 00:00:10.01)
  if (val < 0 && val >= -0.05) val = 0;
  if (val > dur && val <= dur + 0.05) val = dur;
  if (val < 0 || val > dur) {
    showAlert(errorBanner, `Timestamp must be between 00:00.00 and ${formatTime(dur)}.`, 'error');
    updateTimelineUI();
    return;
  }
  if (which === 'start') {
    if (val >= trimEnd - 0.05) {
      showAlert(errorBanner, 'Start Time must be less than End Time.', 'error');
      updateTimelineUI();
      return;
    }
    trimStart = val;
    videoEl.currentTime = trimStart;
  } else {
    if (val <= trimStart + 0.05) {
      showAlert(errorBanner, 'End Time must be greater than Start Time.', 'error');
      updateTimelineUI();
      return;
    }
    trimEnd = val;
    videoEl.currentTime = trimEnd;
  }
  updateTimelineUI();
  updatePlayheadUI();
}

startInput?.addEventListener('change', () => applyManualTime('start'));
endInput?.addEventListener('change', () => applyManualTime('end'));

previewClipBtn?.addEventListener('click', () => {
  if (!currentMeta.duration) return;
  const kept = getRetainedSegments();
  if (!kept.length) return;
  previewClipActive = true;
  videoEl.currentTime = kept[0].start;
  videoEl.play().catch(() => {});
});

resetSelBtn?.addEventListener('click', () => {
  trimStart = 0;
  trimEnd = currentMeta.duration || 0;
  cutSegments = [];
  showAlert(errorBanner, '');
  updateTimelineUI();
});

// Multi-cut: Mark current selection range to REMOVE from full video
addCutBtn?.addEventListener('click', () => {
  const dur = currentMeta.duration || 0;
  if (dur <= 0) return;
  if (trimEnd - trimStart < 0.1 || (trimStart <= 0.05 && trimEnd >= dur - 0.05)) {
    showAlert(errorBanner, 'Drag the Start and End handles around the unwanted section you want to remove (not the entire video).', 'warn');
    return;
  }
  cutSegments.push({ id: String(Date.now() + Math.random()), start: trimStart, end: trimEnd });
  // Reset outer trim handles back to full video so user sees the red removed section clearly
  trimStart = 0;
  trimEnd = dur;
  showAlert(errorBanner, '');
  updateTimelineUI();
  P.toast('Unwanted section marked for removal!', { type: 'info' });
});

clearCutsBtn?.addEventListener('click', () => {
  cutSegments = [];
  updateTimelineUI();
});

cutListEl?.addEventListener('click', e => {
  const btn = e.target.closest('[data-del-cut]');
  if (!btn) return;
  cutSegments = cutSegments.filter(c => c.id !== btn.dataset.delCut);
  updateTimelineUI();
});

// Processing mode buttons
modeButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.mode === 'fast' && cutSegments.length > 0) {
      showAlert(errorBanner, 'Multi-section removal requires Precise Trim. Clear removed sections to use Fast Trim.', 'warn');
      return;
    }
    trimMode = btn.dataset.mode;
    if (trimMode === 'fast') {
      outQualitySelect.value = 'original';
      outResSelect.value = 'original';
      outFormatSelect.value = currentMeta.ext === 'webm' ? 'webm' : 'mp4';
    }
    showAlert(errorBanner, '');
    syncModeAndSettingsUI();
  });
});

outQualitySelect?.addEventListener('change', () => {
  outCrfField.hidden = outQualitySelect.value !== 'custom';
  syncModeAndSettingsUI();
});
outCrfRange?.addEventListener('input', () => {
  outCrfVal.textContent = `CRF ${outCrfRange.value}`;
});
[outFormatSelect, outResSelect, outAudioSelect].forEach(sel => {
  sel?.addEventListener('change', () => syncModeAndSettingsUI());
});

trimBtn?.addEventListener('click', runTrim);
cancelBtn?.addEventListener('click', () => {
  if (!isProcessing) return;
  cancelRequested = true;
  if (ffmpegInstance) {
    try { ffmpegInstance.terminate(); } catch {}
    ffmpegInstance = null;
  }
});

downloadBtn?.addEventListener('click', () => {
  if (!outBlob || !outFilename) return;
  P.downloadBlob(outBlob, outFilename);
  P.toast(`Downloading ${outFilename} (${P.formatBytes(outBlob.size)})`, { type: 'success' });
});

window.addEventListener('beforeunload', () => {
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  revokeUrl(cachedWasmUrlMt);
  revokeUrl(cachedWasmUrlSt);
});
