/**
 * PIXNIVO Timeline Video Editor & Trimmer — CapCut / VN Style NLE Engine
 *
 * 100% client-side browser editing powered by HTML5 + FFmpeg.wasm:
 * - Real clip-based filmstrip timeline (zero Start/End text boxes).
 * - Master video frame thumbnail extractor -> instant per-clip filmstrip rendering.
 * - Draggable vertical white playhead + ruler/track scrubbing + Play/Pause + -1f/+1f frame step.
 * - Split Tool (Scissors) at playhead -> unlimited multi-clip splitting.
 * - Delete Selected Clip -> automatic ripple-join of remaining clips + seamless live playback.
 * - Full Undo / Redo history stack (buttons + Ctrl+Z / Ctrl+Y) + Timeline Zoom (1x-4x).
 * - Multi-Core FFmpeg.wasm export (lossless stream copy for single clip, filter_complex concat for multi-clip).
 */

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const WARN_SIZE_BYTES = (IS_MOBILE ? 200 : 500) * 1024 * 1024;
const MAX_SIZE_BYTES = (IS_MOBILE ? 512 : 1024) * 1024 * 1024;
const FRAME_STEP_SEC = 1 / 30;
const MIN_CLIP_SEC = 0.15;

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

// ============================================================================
// EDITOR STATE
// ============================================================================
let currentFile = null;
let currentMeta = { width: 0, height: 0, duration: 0, formatLabel: 'MP4', ext: 'mp4' };
let origObjectUrl = null;
let outObjectUrl = null;
let outBlob = null;
let outFilename = '';

let clips = [];            // [{ id, srcStart, srcEnd }]
let selectedClipId = null;
let playheadTime = 0;      // Current position in edited timeline seconds
let activePlayClipIdx = 0;
let timelineZoom = 1;      // 1 | 2 | 3 | 4
let nextClipSeq = 1;

let undoStack = [];
let redoStack = [];

// Master extracted filmstrip (drawn once per video, sliced instantaneously into each clip)
let masterFilmstrip = null;
let filmstripReady = false;
let filmstripJobId = 0;

// FFmpeg state
let ffmpegInstance = null;
let ffmpegIsMt = false;
let cachedWasmUrlMt = null;
let cachedWasmUrlSt = null;
let isProcessing = false;
let cancelRequested = false;
let elapsedTimer = null;
let isScrubbing = false;

// ============================================================================
// DOM REFS
// ============================================================================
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
const metaSizeEl = $('vtMetaSize');
const metaDurationEl = $('vtMetaDuration');
const metaDimsEl = $('vtMetaDims');
const metaFormatEl = $('vtMetaFormat');
const resetTimelineBtn = $('vtResetTimelineBtn');
const replaceBtn = $('vtReplaceBtn');
const removeBtn = $('vtRemoveBtn');

// Transport
const playPauseBtn = $('vtPlayPauseBtn');
const prevFrameBtn = $('vtPrevFrameBtn');
const nextFrameBtn = $('vtNextFrameBtn');
const curTimeEl = $('vtCurTime');
const totalTimeEl = $('vtTotalTime');
const muteBtn = $('vtMuteBtn');
const volSlider = $('vtVolSlider');
const speedSelect = $('vtSpeedSelect');
const fullscreenBtn = $('vtFullscreenBtn');

// Timeline
const clipCountBadge = $('vtClipCountBadge');
const selectionHint = $('vtSelectionHint');
const timelineInner = $('vtTimelineInner');
const rulerEl = $('vtRuler');
const trackWrap = $('vtTrackWrap');
const clipsRow = $('vtClipsRow');
const filmstripStatus = $('vtFilmstripStatus');
const playheadEl = $('vtPlayhead');

// Bottom Toolbar
const splitBtn = $('vtSplitBtn');
const deleteClipBtn = $('vtDeleteClipBtn');
const undoBtn = $('vtUndoBtn');
const redoBtn = $('vtRedoBtn');
const zoomOutBtn = $('vtZoomOutBtn');
const zoomInBtn = $('vtZoomInBtn');
const zoomLabelEl = $('vtZoomLabel');
const exportBtn = $('vtExportBtn');
const cancelBtn = $('vtCancelBtn');

// Export options
const outFormatSelect = $('vtOutFormat');
const outResSelect = $('vtOutRes');
const outAudioSelect = $('vtOutAudio');

// Progress & Results
const progressCard = $('vtProgressCard');
const progressStatus = $('vtProgressStatus');
const progressPct = $('vtProgressPct');
const progressFill = $('vtProgressFill');
const progressMetaLeft = $('vtProgressMetaLeft');
const progressMetaRight = $('vtProgressMetaRight');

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
// HELPERS
// ============================================================================
function showAlert(el, msg, type = 'error') {
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ''; return; }
  el.className = `vt-alert ${type}`;
  el.textContent = msg;
  el.hidden = false;
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const sStr = s.toFixed(2).padStart(5, '0');
  return h > 0
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sStr}`
    : `${String(m).padStart(2, '0')}:${sStr}`;
}

function parseFfmpegTime(line) {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line);
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
}

function revokeUrl(url) {
  if (url) { try { URL.revokeObjectURL(url); } catch {} }
}

function getTotalTimelineDuration() {
  return clips.reduce((sum, c) => sum + Math.max(0, c.srcEnd - c.srcStart), 0);
}

function timelineToSource(tSec) {
  const total = getTotalTimelineDuration();
  if (!clips.length || total <= 0) return { clip: null, clipIndex: -1, srcTime: 0, offsetInClip: 0 };
  const clamped = Math.max(0, Math.min(total, tSec));
  let acc = 0;
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    const dur = c.srcEnd - c.srcStart;
    if (clamped <= acc + dur || i === clips.length - 1) {
      const offset = Math.max(0, Math.min(dur, clamped - acc));
      return { clip: c, clipIndex: i, srcTime: c.srcStart + offset, offsetInClip: offset, clipStartTimeline: acc };
    }
    acc += dur;
  }
  const last = clips[clips.length - 1];
  return { clip: last, clipIndex: clips.length - 1, srcTime: last.srcEnd, offsetInClip: last.srcEnd - last.srcStart, clipStartTimeline: total - (last.srcEnd - last.srcStart) };
}

function sourceToTimeline(clipIndex, srcTime) {
  if (clipIndex < 0 || clipIndex >= clips.length) return 0;
  let acc = 0;
  for (let i = 0; i < clipIndex; i++) acc += clips[i].srcEnd - clips[i].srcStart;
  const c = clips[clipIndex];
  return acc + Math.max(0, Math.min(c.srcEnd - c.srcStart, srcTime - c.srcStart));
}

// ============================================================================
// UNDO / REDO HISTORY
// ============================================================================
function cloneState() {
  return {
    clips: clips.map(c => ({ ...c })),
    selectedClipId,
    playheadTime
  };
}

function pushUndoSnapshot() {
  undoStack.push(cloneState());
  if (undoStack.length > 50) undoStack.shift();
  redoStack = [];
  syncToolbarStates();
}

function applySnapshot(snap) {
  clips = snap.clips.map(c => ({ ...c }));
  selectedClipId = snap.selectedClipId;
  playheadTime = Math.max(0, Math.min(getTotalTimelineDuration(), snap.playheadTime));
  renderTimeline();
  seekTimelineTo(playheadTime, true);
  syncToolbarStates();
}

function undoEdit() {
  if (!undoStack.length || isProcessing) return;
  redoStack.push(cloneState());
  applySnapshot(undoStack.pop());
  P.toast('Undid last edit', { type: 'info' });
}

function redoEdit() {
  if (!redoStack.length || isProcessing) return;
  undoStack.push(cloneState());
  applySnapshot(redoStack.pop());
  P.toast('Redid edit', { type: 'info' });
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
    let done = false;
    const finish = res => {
      if (done) return;
      done = true;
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
// MASTER FILMSTRIP THUMBNAIL EXTRACTOR
// ============================================================================
async function extractMasterFilmstrip(url, duration) {
  const jobId = ++filmstripJobId;
  filmstripReady = false;
  masterFilmstrip = null;

  if (!url || !isFinite(duration) || duration <= 0) {
    if (filmstripStatus) filmstripStatus.classList.add('hidden');
    return;
  }

  const frameCount = IS_MOBILE ? 12 : 16;
  const tileW = 128;
  const tileH = 78;
  const canvas = document.createElement('canvas');
  canvas.width = tileW * frameCount;
  canvas.height = tileH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#181c26';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (filmstripStatus) {
    filmstripStatus.textContent = 'Generating video thumbnails…';
    filmstripStatus.classList.remove('hidden');
  }

  const extractor = document.createElement('video');
  extractor.muted = true;
  extractor.playsInline = true;
  extractor.preload = 'auto';
  extractor.src = url;

  const ready = await new Promise(resolve => {
    const t = setTimeout(() => resolve(false), 6000);
    extractor.onloadeddata = () => { clearTimeout(t); resolve(true); };
    extractor.onerror = () => { clearTimeout(t); resolve(false); };
    extractor.load();
  });

  if (!ready || jobId !== filmstripJobId || extractor.videoWidth === 0) {
    extractor.removeAttribute('src');
    extractor.load();
    if (jobId === filmstripJobId && filmstripStatus) filmstripStatus.classList.add('hidden');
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
    const done = () => {
      if (settled) return;
      settled = true;
      extractor.removeEventListener('seeked', done);
      resolve();
    };
    extractor.addEventListener('seeked', done, { once: true });
    setTimeout(done, 850);
    try { extractor.currentTime = Math.max(0, Math.min(duration - 0.02, tSec)); } catch { done(); }
  });

  masterFilmstrip = canvas;

  for (let i = 0; i < frameCount; i++) {
    if (jobId !== filmstripJobId) break;
    const sampleT = (duration * (i + 0.5)) / frameCount;
    await seekTo(sampleT);
    if (jobId !== filmstripJobId) break;
    try {
      ctx.drawImage(extractor, sx, sy, sw, sh, i * tileW, 0, tileW, tileH);
      if (i > 0) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.fillRect(i * tileW, 0, 1, tileH);
      }
      if (i === 0) {
        filmstripReady = true;
        if (filmstripStatus) filmstripStatus.classList.add('hidden');
      }
      paintAllClipCanvases();
    } catch {}
  }

  extractor.pause();
  extractor.removeAttribute('src');
  extractor.load();
  if (jobId === filmstripJobId) {
    filmstripReady = true;
    if (filmstripStatus) filmstripStatus.classList.add('hidden');
    paintAllClipCanvases();
  }
}

function paintAllClipCanvases() {
  if (!masterFilmstrip || !currentMeta.duration) return;
  const origDur = currentMeta.duration;
  const mW = masterFilmstrip.width;
  const mH = masterFilmstrip.height;

  clips.forEach(c => {
    const canvas = clipsRow.querySelector(`canvas[data-clip-canvas="${c.id}"]`);
    if (!canvas) return;
    const sx = Math.max(0, (c.srcStart / origDur) * mW);
    const sw = Math.max(2, ((c.srcEnd - c.srcStart) / origDur) * mW);
    const targetW = Math.max(64, Math.round(sw));
    if (canvas.width !== targetW || canvas.height !== mH) {
      canvas.width = targetW;
      canvas.height = mH;
    }
    const ctx = canvas.getContext('2d');
    ctx.drawImage(masterFilmstrip, sx, 0, sw, mH, 0, 0, canvas.width, canvas.height);
  });
}

// ============================================================================
// TIMELINE RENDERING & PLAYHEAD SYNC
// ============================================================================
function setTimelineZoom(nextZoom) {
  timelineZoom = Math.max(1, Math.min(4, nextZoom));
  if (timelineInner) timelineInner.style.width = `${timelineZoom * 100}%`;
  if (zoomLabelEl) zoomLabelEl.textContent = `${timelineZoom}×`;
  if (zoomOutBtn) zoomOutBtn.disabled = timelineZoom <= 1;
  if (zoomInBtn) zoomInBtn.disabled = timelineZoom >= 4;
  renderRuler();
}

function renderRuler() {
  if (!rulerEl) return;
  const total = getTotalTimelineDuration();
  const ticks = (IS_MOBILE ? 4 : 6) * timelineZoom;
  const labels = [];
  for (let i = 0; i <= ticks; i++) {
    labels.push(`<span>${formatTime((total * i) / ticks)}</span>`);
  }
  rulerEl.innerHTML = labels.join('');
}

function renderTimeline() {
  const total = getTotalTimelineDuration();
  renderRuler();

  clipsRow.innerHTML = clips
    .map((c, idx) => {
      const dur = c.srcEnd - c.srcStart;
      const pct = total > 0 ? (dur / total) * 100 : 100;
      const isSel = c.id === selectedClipId;
      return `
        <div class="vt-clip-item${isSel ? ' selected' : ''}" data-clip-id="${c.id}" role="listitem"
             style="flex: 0 0 ${pct.toFixed(4)}%;" title="Clip ${idx + 1} (${dur.toFixed(2)}s) — Click to select">
          <canvas class="vt-clip-canvas" data-clip-canvas="${c.id}" aria-hidden="true"></canvas>
          <span class="vt-clip-label">Clip ${idx + 1} · ${dur.toFixed(1)}s</span>
        </div>`;
    })
    .join('');

  paintAllClipCanvases();

  if (clipCountBadge) {
    clipCountBadge.textContent = `${clips.length} Clip${clips.length === 1 ? '' : 's'} · ${formatTime(total)}`;
  }
  if (totalTimeEl) totalTimeEl.textContent = formatTime(total);

  updatePlayheadPositionUI();
  syncToolbarStates();
}

function updatePlayheadPositionUI() {
  const total = getTotalTimelineDuration();
  const pct = total > 0 ? Math.max(0, Math.min(100, (playheadTime / total) * 100)) : 0;
  playheadEl.style.left = `${pct}%`;
  playheadEl.setAttribute('aria-valuenow', playheadTime.toFixed(2));
  playheadEl.setAttribute('aria-valuemax', total.toFixed(2));
  if (curTimeEl) curTimeEl.textContent = formatTime(playheadTime);
  if (totalTimeEl) totalTimeEl.textContent = formatTime(total);
}

function seekTimelineTo(tSec, syncVideo = true) {
  const total = getTotalTimelineDuration();
  playheadTime = Math.max(0, Math.min(total, tSec));
  const mapped = timelineToSource(playheadTime);
  activePlayClipIdx = Math.max(0, mapped.clipIndex);
  if (syncVideo && videoEl && mapped.clip) {
    try { videoEl.currentTime = mapped.srcTime; } catch {}
  }
  updatePlayheadPositionUI();
  syncToolbarStates();
}

function syncToolbarStates() {
  const total = getTotalTimelineDuration();
  const hasFile = Boolean(currentFile) && total > 0;
  const mapped = timelineToSource(playheadTime);
  const canSplit = hasFile && !isProcessing && mapped.clip &&
    mapped.offsetInClip >= MIN_CLIP_SEC &&
    (mapped.clip.srcEnd - mapped.clip.srcStart - mapped.offsetInClip) >= MIN_CLIP_SEC;

  if (splitBtn) splitBtn.disabled = !hasFile || isProcessing;
  if (deleteClipBtn) deleteClipBtn.disabled = !hasFile || isProcessing || clips.length <= 1 || !selectedClipId;
  if (undoBtn) undoBtn.disabled = !undoStack.length || isProcessing;
  if (redoBtn) redoBtn.disabled = !redoStack.length || isProcessing;
  if (exportBtn) exportBtn.disabled = !hasFile || isProcessing;

  if (selectionHint && hasFile) {
    if (clips.length === 1) {
      selectionHint.textContent = canSplit
        ? 'Click Split (Scissors) to cut at the white playhead.'
        : 'Drag the white playhead into the clip, then click Split (Scissors) to cut.';
    } else {
      const idx = clips.findIndex(c => c.id === selectedClipId);
      selectionHint.textContent = idx >= 0
        ? `Clip ${idx + 1} selected — click Delete to remove it, or Split again.`
        : 'Click any clip to select it, then press Delete to remove it.';
    }
  }
}

// ============================================================================
// CORE NLE ACTIONS: SPLIT (SCISSORS) & DELETE CLIP
// ============================================================================
function splitAtPlayhead() {
  if (!currentFile || isProcessing) return;
  const mapped = timelineToSource(playheadTime);
  if (!mapped.clip) return;

  const clipDur = mapped.clip.srcEnd - mapped.clip.srcStart;
  if (mapped.offsetInClip < MIN_CLIP_SEC || clipDur - mapped.offsetInClip < MIN_CLIP_SEC) {
    P.toast('Move the playhead inside a clip (at least 0.15s from edges) to split.', { type: 'warning' });
    return;
  }

  pushUndoSnapshot();
  const splitSrc = mapped.srcTime;
  const leftClip = { id: `clip-${nextClipSeq++}`, srcStart: mapped.clip.srcStart, srcEnd: splitSrc };
  const rightClip = { id: `clip-${nextClipSeq++}`, srcStart: splitSrc, srcEnd: mapped.clip.srcEnd };

  clips.splice(mapped.clipIndex, 1, leftClip, rightClip);
  selectedClipId = rightClip.id;
  activePlayClipIdx = mapped.clipIndex + 1;

  renderTimeline();
  P.toast(`Split at ${formatTime(playheadTime)} (${clips.length} clips)`, { type: 'success' });
}

function deleteSelectedClip() {
  if (!currentFile || isProcessing) return;
  if (clips.length <= 1) {
    P.toast('Split the video first so you have at least 2 clips before deleting.', { type: 'warning' });
    return;
  }
  const idx = clips.findIndex(c => c.id === selectedClipId);
  if (idx < 0) return;

  videoEl.pause();
  pushUndoSnapshot();

  // Compute timeline start of deleted clip so playhead lands cleanly at the splice point
  let spliceTimeline = 0;
  for (let i = 0; i < idx; i++) spliceTimeline += clips[i].srcEnd - clips[i].srcStart;

  clips.splice(idx, 1);
  const nextSelIdx = Math.min(idx, clips.length - 1);
  selectedClipId = clips[nextSelIdx].id;

  const newTotal = getTotalTimelineDuration();
  playheadTime = Math.max(0, Math.min(newTotal, spliceTimeline));
  renderTimeline();
  seekTimelineTo(playheadTime, true);
  P.toast(`Clip deleted · ${clips.length} clip${clips.length === 1 ? '' : 's'} remaining (${formatTime(newTotal)})`, { type: 'info' });
}

function resetAllCuts() {
  if (!currentFile || isProcessing) return;
  if (clips.length === 1 && clips[0].srcStart === 0 && Math.abs(clips[0].srcEnd - currentMeta.duration) < 0.01) {
    return;
  }
  videoEl.pause();
  pushUndoSnapshot();
  clips = [{ id: `clip-${nextClipSeq++}`, srcStart: 0, srcEnd: currentMeta.duration }];
  selectedClipId = clips[0].id;
  playheadTime = 0;
  renderTimeline();
  seekTimelineTo(0, true);
  P.toast('Timeline restored to original video', { type: 'info' });
}

// ============================================================================
// TIMELINE POINTER SCRUBBING & CLIP SELECTION (Mouse + Touch)
// ============================================================================
function timeFromClientX(clientX) {
  const rect = trackWrap.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  return ratio * getTotalTimelineDuration();
}

function startPlayheadScrub(e, selectClipOnClick = false) {
  if (!currentFile || !getTotalTimelineDuration()) return;
  e.preventDefault();
  videoEl.pause();
  isScrubbing = true;

  if (selectClipOnClick) {
    const clipEl = e.target.closest('.vt-clip-item');
    if (clipEl && clipEl.dataset.clipId) {
      selectedClipId = clipEl.dataset.clipId;
      clipsRow.querySelectorAll('.vt-clip-item').forEach(el => {
        el.classList.toggle('selected', el.dataset.clipId === selectedClipId);
      });
    }
  }

  seekTimelineTo(timeFromClientX(e.clientX), true);

  const onMove = ev => {
    seekTimelineTo(timeFromClientX(ev.clientX), true);
  };
  const onUp = () => {
    isScrubbing = false;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

playheadEl.addEventListener('pointerdown', e => {
  e.stopPropagation();
  startPlayheadScrub(e, false);
});
trackWrap.addEventListener('pointerdown', e => startPlayheadScrub(e, true));
rulerEl.addEventListener('pointerdown', e => startPlayheadScrub(e, false));

// Keyboard scrubbing on focused playhead
playheadEl.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    const delta = (e.shiftKey ? 1 : FRAME_STEP_SEC) * (e.key === 'ArrowLeft' ? -1 : 1);
    seekTimelineTo(playheadTime + delta, true);
  }
});

// ============================================================================
// FILE LOADING & VALIDATION
// ============================================================================
async function handleSelectedFile(file) {
  if (isProcessing) {
    P.toast('Export is running. Cancel it before loading another video.', { type: 'warning' });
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
    showAlert(errorBanner, `"${file.name}" (${P.formatBytes(file.size)}) exceeds the safe browser RAM limit (${IS_MOBILE ? '512 MB on mobile' : '1 GB on desktop'}).`, 'error');
    return;
  }

  const magic = await inspectVideoMagic(file);
  const ext = (file.name.includes('.') ? file.name.split('.').pop() : '').toLowerCase();
  const mimeIsVideo = (file.type || '').toLowerCase().startsWith('video/');

  if (!magic && !mimeIsVideo) {
    showAlert(errorBanner, `"${file.name}" does not appear to be a supported video file. Upload MP4, MOV, WebM, M4V, AVI, or MKV.`, 'error');
    return;
  }
  if (!magic && mimeIsVideo && !SUPPORTED_EXTS.has(ext)) {
    showAlert(errorBanner, `"${file.name}" uses an unsupported container. Supported formats are MP4, MOV, WebM, M4V, AVI, and MKV.`, 'error');
    return;
  }

  const probe = await probeVideoBlob(file);
  if (!probe.playable && !magic) {
    showAlert(errorBanner, `"${file.name}" could not be read. The file may be corrupted or not a valid video.`, 'error');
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

  nextClipSeq = 1;
  clips = [{ id: `clip-${nextClipSeq++}`, srcStart: 0, srcEnd: probe.duration || 0 }];
  selectedClipId = clips[0].id;
  playheadTime = 0;
  activePlayClipIdx = 0;
  undoStack = [];
  redoStack = [];

  outFormatSelect.value = detectedExt === 'webm' ? 'webm' : 'mp4';
  outResSelect.value = 'original';
  outAudioSelect.value = 'keep';

  fileNameEl.textContent = file.name;
  metaSizeEl.textContent = P.formatBytes(file.size);
  metaDurationEl.textContent = formatTime(probe.duration);
  metaDimsEl.textContent = probe.width && probe.height ? `${probe.width} × ${probe.height}` : 'Auto';
  metaFormatEl.textContent = detectedFormat;

  videoEl.src = origObjectUrl;
  videoEl.load();

  if (file.size > WARN_SIZE_BYTES) {
    showAlert(warnBanner, `Large file (${P.formatBytes(file.size)}). Keep splits minimal for fastest browser export.`, 'warn');
  } else if (!probe.playable && magic) {
    showAlert(warnBanner, `Your browser cannot preview ${detectedFormat} natively, so thumbnail preview may be limited.`, 'warn');
  }

  dropzone.hidden = true;
  workspace.classList.add('active');
  resultsSection.hidden = true;
  progressCard.hidden = true;

  setTimelineZoom(1);
  renderTimeline();
  seekTimelineTo(0, true);

  if (probe.playable && probe.duration > 0) {
    extractMasterFilmstrip(origObjectUrl, probe.duration);
  } else if (filmstripStatus) {
    filmstripStatus.classList.add('hidden');
  }
}

function resetAll(showDrop = true) {
  if (isProcessing) return;
  filmstripJobId++;
  masterFilmstrip = null;
  filmstripReady = false;
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  origObjectUrl = null;
  outObjectUrl = null;
  currentFile = null;
  outBlob = null;
  outFilename = '';
  clips = [];
  selectedClipId = null;
  playheadTime = 0;
  undoStack = [];
  redoStack = [];

  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();
  compareOrigVideo.removeAttribute('src');
  compareOutVideo.removeAttribute('src');

  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  resultsSection.hidden = true;
  progressCard.hidden = true;
  syncToolbarStates();

  if (showDrop) {
    workspace.classList.remove('active');
    dropzone.hidden = false;
  }
}

// ============================================================================
// FFMPEG.WASM LAZY LOADER & EXPORT COMMAND BUILDER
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
  throw new Error(`Could not load FFmpeg.wasm (${lastErr ? lastErr.message : 'network error'}).`);
}

async function ensureFfmpegLoaded(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;
  if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') {
    throw new Error('Your browser does not support WebAssembly Web Workers required for local video editing.');
  }

  onStatus('Loading local FFmpeg.wasm engine…', 0, true);
  const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');

  if (CAN_MULTITHREAD) {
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

function appendEncoderArgs(args, outFmt, audioMode) {
  if (outFmt === 'webm') {
    args.push('-c:v', 'libvpx', '-crf', '26', '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '8', '-auto-alt-ref', '0');
    if (audioMode === 'none') args.push('-an');
    else args.push('-c:a', 'libopus', '-b:a', '128k');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'superfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
    if (ffmpegIsMt && WORKER_THREADS > 1) args.push('-threads', String(WORKER_THREADS));
    if (audioMode === 'none') args.push('-an');
    else args.push('-c:a', 'aac', '-b:a', '128k');
  }
}

function getMergedExportSegments() {
  // Merge adjacent contiguous clips so splitting without deleting stays fast & lossless!
  const merged = [];
  for (const c of clips) {
    if (merged.length && Math.abs(c.srcStart - merged[merged.length - 1].end) < 0.02) {
      merged[merged.length - 1].end = c.srcEnd;
    } else {
      merged.push({ start: c.srcStart, end: c.srcEnd });
    }
  }
  return merged;
}

function buildExportCommand(inputPath, outputName, segments, { forceReencode, outFmt, res, audioMode, includeAudio }) {
  const args = ['-y'];
  if (ffmpegIsMt) args.push('-threads', '1');

  const canStreamCopy = !forceReencode && segments.length === 1 && res === 'original' &&
    ((outFmt === 'mp4' && ['mp4', 'mov', 'm4v'].includes(currentMeta.ext)) || (outFmt === 'webm' && currentMeta.ext === 'webm'));

  // FAST LOSSLESS SINGLE-SEGMENT EXPORT
  if (canStreamCopy) {
    const seg = segments[0];
    args.push('-ss', seg.start.toFixed(3), '-to', seg.end.toFixed(3), '-i', inputPath);
    args.push('-map', '0:v:0');
    if (audioMode === 'none') args.push('-an');
    else args.push('-map', '0:a:0?');
    args.push('-sn', '-dn', '-c', 'copy', '-avoid_negative_ts', 'make_zero');
    if (outFmt === 'mp4') args.push('-movflags', '+faststart');
    args.push(outputName);
    return args;
  }

  // PRECISE SINGLE-SEGMENT EXPORT
  if (segments.length === 1) {
    const seg = segments[0];
    args.push('-i', inputPath);
    args.push('-ss', seg.start.toFixed(3), '-to', seg.end.toFixed(3));
    args.push('-map', '0:v:0');
    if (audioMode !== 'none') args.push('-map', '0:a:0?');
    args.push('-sn', '-dn');

    const hasEven = currentMeta.width > 0 && currentMeta.height > 0 && currentMeta.width % 2 === 0 && currentMeta.height % 2 === 0;
    if (res !== 'original') {
      const targetH = parseInt(res, 10);
      if (!(currentMeta.height > 0 && currentMeta.height <= targetH)) {
        args.push('-vf', `scale=-2:'min(${targetH},ih)':flags=fast_bilinear`);
      } else if (!hasEven) {
        args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
      }
    } else if (!hasEven) {
      args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
    }
    appendEncoderArgs(args, outFmt, audioMode);
    args.push(outputName);
    return args;
  }

  // MULTI-CLIP RIPPLE-JOIN CONCAT EXPORT
  args.push('-i', inputPath);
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
  segments.forEach((seg, idx) => {
    filterParts.push(`[0:v]trim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},setpts=PTS-STARTPTS${scaleFilter}[v${idx}]`);
    if (withAudio) {
      filterParts.push(`[0:a]atrim=start=${seg.start.toFixed(3)}:end=${seg.end.toFixed(3)},asetpts=PTS-STARTPTS[a${idx}]`);
      concatInputs.push(`[v${idx}][a${idx}]`);
    } else {
      concatInputs.push(`[v${idx}]`);
    }
  });

  if (withAudio) {
    filterParts.push(`${concatInputs.join('')}concat=n=${segments.length}:v=1:a=1[outv][outa]`);
    args.push('-filter_complex', filterParts.join(';'), '-map', '[outv]', '-map', '[outa]');
  } else {
    filterParts.push(`${concatInputs.join('')}concat=n=${segments.length}:v=1:a=0[outv]`);
    args.push('-filter_complex', filterParts.join(';'), '-map', '[outv]');
  }

  appendEncoderArgs(args, outFmt, withAudio ? audioMode : 'none');
  args.push(outputName);
  return args;
}

// ============================================================================
// MAIN EXPORT EXECUTION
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

async function runExport() {
  if (!currentFile || isProcessing) return;
  const segments = getMergedExportSegments();
  const targetDur = getTotalTimelineDuration();
  if (!segments.length || targetDur < 0.1) {
    showAlert(errorBanner, 'Timeline is empty. Please keep at least one clip to export.', 'error');
    return;
  }

  videoEl.pause();
  isProcessing = true;
  cancelRequested = false;
  showAlert(errorBanner, '');
  resultsSection.hidden = true;
  cancelBtn.hidden = false;
  replaceBtn.disabled = true;
  removeBtn.disabled = true;
  syncToolbarStates();

  const startTime = Date.now();
  const outFmt = outFormatSelect.value === 'webm' ? 'webm' : 'mp4';
  const res = outResSelect.value;
  const audioMode = outAudioSelect.value;

  progressMetaLeft.textContent = `${clips.length} clip${clips.length === 1 ? '' : 's'} · Output: ${formatTime(targetDur)} (${outFmt.toUpperCase()})`;
  progressMetaRight.textContent = 'Elapsed: 0s';
  elapsedTimer = setInterval(() => {
    progressMetaRight.textContent = `Elapsed: ${Math.floor((Date.now() - startTime) / 1000)}s`;
  }, 500);

  const inName = `input.${currentMeta.ext || 'mp4'}`;
  const outName = `edited.${outFmt}`;
  let ffmpeg = null;
  let lastLogs = [];

  try {
    ffmpeg = await ensureFfmpegLoaded((msg, pct, indet) => setProgressUI(msg, pct, indet));
    if (cancelRequested) throw new Error('CANCELLED');

    setProgressUI('Loading video into local FFmpeg workspace…', 0, true);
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
        setProgressUI(`Exporting edited video (${formatTime(curSec)} / ${formatTime(targetDur)})…`, lastPct, false);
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
      segments.length > 1 ? `Joining ${segments.length} timeline clips…` : 'Exporting video…',
      0,
      true
    );

    let exitCode;
    try {
      const cmd = buildExportCommand(inName, outName, segments, {
        forceReencode: false,
        outFmt,
        res,
        audioMode,
        includeAudio: true
      });
      exitCode = await ffmpeg.exec(cmd);

      // Multi-clip video-only fallback if source has no audio track
      if (exitCode !== 0 && !cancelRequested && !stalled && segments.length > 1) {
        const noAudioErr = lastLogs.some(l => /Stream specifier :a|matches no streams|Invalid argument/i.test(l));
        if (noAudioErr) {
          setProgressUI('Video-only track detected — joining video clips…', 0, true);
          try { await ffmpeg.deleteFile(outName); } catch {}
          exitCode = await ffmpeg.exec(buildExportCommand(inName, outName, segments, {
            forceReencode: true, outFmt, res, audioMode: 'none', includeAudio: false
          }));
        }
      }

      // Single-clip stream copy fallback to clean H.264 re-encode
      if (exitCode !== 0 && !cancelRequested && !stalled && segments.length === 1) {
        setProgressUI('Re-encoding for frame-accurate compatibility…', 0, true);
        try { await ffmpeg.deleteFile(outName); } catch {}
        exitCode = await ffmpeg.exec(buildExportCommand(inName, outName, segments, {
          forceReencode: true, outFmt, res, audioMode, includeAudio: true
        }));
      }
    } finally {
      clearInterval(watchdog);
      try { ffmpeg.off('log', onLog); } catch {}
    }

    if (cancelRequested) throw new Error('CANCELLED');
    if (stalled) throw new Error('Video export stalled. Try a shorter video or reload the page.');
    if (exitCode !== 0) {
      const tail = lastLogs.slice(-3).join(' | ');
      throw new Error(`Could not export this video (exit code ${exitCode}). ${tail || 'Unsupported codec or damaged file.'}`);
    }

    setProgressUI('Verifying exported video…', 99, false);
    const outData = await ffmpeg.readFile(outName);
    const mime = outFmt === 'webm' ? 'video/webm' : 'video/mp4';
    const blob = new Blob([outData.buffer], { type: mime });
    if (!blob || blob.size === 0) throw new Error('Export produced an empty file.');

    const outProbe = await probeVideoBlob(blob);

    revokeUrl(outObjectUrl);
    outBlob = blob;
    outObjectUrl = URL.createObjectURL(blob);
    outFilename = `${P.baseName(currentFile.name)}-edited.${outFmt}`;

    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    doneBadge.textContent = `Exported in ${elapsedSec}s`;
    resOrigDur.textContent = formatTime(currentMeta.duration);
    resOutDur.textContent = formatTime(outProbe.duration || targetDur);
    resSizes.textContent = `${P.formatBytes(currentFile.size)} → ${P.formatBytes(blob.size)}`;
    resRange.textContent = `${segments.length} joined clip${segments.length === 1 ? '' : 's'} · ${outFmt.toUpperCase()}`;

    compareOrigVideo.src = origObjectUrl;
    compareOutVideo.src = outObjectUrl;
    compareOrigMeta.textContent = `${formatTime(currentMeta.duration)} · ${P.formatBytes(currentFile.size)}`;
    compareOutMeta.textContent = `${formatTime(outProbe.duration || targetDur)} · ${P.formatBytes(blob.size)}`;

    setProgressUI(`Export complete in ${elapsedSec}s!`, 100, false);
    resultsSection.hidden = false;
    resultsSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    P.toast('Edited video is ready to download!', { type: 'success' });
  } catch (err) {
    if (cancelRequested || (err && err.message === 'CANCELLED')) {
      showAlert(errorBanner, 'Export cancelled. Your timeline edits are preserved.', 'warn');
      progressCard.hidden = true;
    } else {
      const msg = (err && err.message) ? err.message : 'Unexpected error during export.';
      showAlert(errorBanner, /memory|oom|allocation/i.test(msg) ? 'Browser ran out of memory. Try a shorter clip.' : msg, 'error');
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
    syncToolbarStates();
  }
}

// ============================================================================
// PLAYBACK ENGINE (Continuous Seamless Playback Across Remaining Clips)
// ============================================================================
videoEl.addEventListener('timeupdate', () => {
  if (isScrubbing || !clips.length) return;
  const clip = clips[activePlayClipIdx];
  if (!clip) return;

  const cur = videoEl.currentTime;
  if (!videoEl.paused && cur >= clip.srcEnd - 0.03) {
    if (activePlayClipIdx + 1 < clips.length) {
      activePlayClipIdx += 1;
      const nextClip = clips[activePlayClipIdx];
      videoEl.currentTime = nextClip.srcStart;
      playheadTime = sourceToTimeline(activePlayClipIdx, nextClip.srcStart);
    } else {
      videoEl.pause();
      playheadTime = getTotalTimelineDuration();
    }
    updatePlayheadPositionUI();
    return;
  }

  playheadTime = sourceToTimeline(activePlayClipIdx, cur);
  updatePlayheadPositionUI();
});

videoEl.addEventListener('play', () => {
  playPauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg><span>Pause</span>';
});
videoEl.addEventListener('pause', () => {
  playPauseBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg><span>Play</span>';
});

function togglePlayPause() {
  if (!currentFile || !clips.length) return;
  if (videoEl.paused) {
    if (playheadTime >= getTotalTimelineDuration() - 0.04) {
      seekTimelineTo(0, true);
    } else {
      seekTimelineTo(playheadTime, true);
    }
    videoEl.play().catch(() => {});
  } else {
    videoEl.pause();
  }
}

// ============================================================================
// WIRE UI CONTROLS & KEYBOARD SHORTCUTS
// ============================================================================
P.wireDropzone(dropzone, fileInput, files => {
  if (files && files[0]) handleSelectedFile(files[0]);
});

browseBtn?.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
replaceBtn?.addEventListener('click', () => { if (!isProcessing) fileInput.click(); });
removeBtn?.addEventListener('click', () => resetAll(true));
resetTimelineBtn?.addEventListener('click', resetAllCuts);
anotherBtn?.addEventListener('click', () => { resetAll(true); fileInput.click(); });
editAgainBtn?.addEventListener('click', () => {
  resultsSection.hidden = true;
  progressCard.hidden = true;
  workspace.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
resetBtn?.addEventListener('click', () => resetAll(true));

playPauseBtn?.addEventListener('click', togglePlayPause);
videoWrap?.addEventListener('click', togglePlayPause);

prevFrameBtn?.addEventListener('click', () => {
  videoEl.pause();
  seekTimelineTo(playheadTime - FRAME_STEP_SEC, true);
});
nextFrameBtn?.addEventListener('click', () => {
  videoEl.pause();
  seekTimelineTo(playheadTime + FRAME_STEP_SEC, true);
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

// Bottom NLE Toolbar
splitBtn?.addEventListener('click', splitAtPlayhead);
deleteClipBtn?.addEventListener('click', deleteSelectedClip);
undoBtn?.addEventListener('click', undoEdit);
redoBtn?.addEventListener('click', redoEdit);
zoomOutBtn?.addEventListener('click', () => setTimelineZoom(timelineZoom - 1));
zoomInBtn?.addEventListener('click', () => setTimelineZoom(timelineZoom + 1));

exportBtn?.addEventListener('click', runExport);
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

// Professional NLE Keyboard Shortcuts (Space, S, Delete, Ctrl+Z, Ctrl+Y)
document.addEventListener('keydown', e => {
  if (!currentFile || !workspace.classList.contains('active')) return;
  if (/INPUT|TEXTAREA|SELECT/i.test((e.target && e.target.tagName) || '')) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redoEdit();
    else undoEdit();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redoEdit();
  } else if (e.key === ' ' && e.target === document.body) {
    e.preventDefault();
    togglePlayPause();
  } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    splitAtPlayhead();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && clips.length > 1) {
    e.preventDefault();
    deleteSelectedClip();
  }
});

window.addEventListener('beforeunload', () => {
  revokeUrl(origObjectUrl);
  revokeUrl(outObjectUrl);
  revokeUrl(cachedWasmUrlMt);
  revokeUrl(cachedWasmUrlSt);
});
