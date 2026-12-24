/**
 * PIXNIVO AI Video Subtitle Generator & Editor
 *
 * 100% Free, Open-Source, Browser-First Architecture:
 * - Speech Recognition: OpenAI Whisper (onnx-community/whisper-tiny & whisper-base)
 *   running locally in a dedicated Web Worker via Transformers.js v3 (WebGPU + WASM fallback).
 * - Audio Extraction: Web Audio API 16 kHz mono resampler + FFmpeg.wasm fallback (MKV/AVI).
 * - Subtitle Editor: Synchronized video preview, interactive timeline, inline text/time edit,
 *   add/delete/split/merge, Undo/Redo, Find & Replace, cleanup & formatting tools.
 * - Style Studio: 8 presets + full typography, background box, outline, shadow, and position controls.
 * - Translation: Free PIXNIVO /api/translate endpoint preserving timestamps & original backup.
 * - Export Center: SRT, VTT, TXT, ASS/SSA + WYSIWYG Canvas-to-PNG FFmpeg.wasm MP4 burn-in.
 */

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const WARN_SIZE_BYTES = (IS_MOBILE ? 150 : 400) * 1024 * 1024;
const MAX_SIZE_BYTES = (IS_MOBILE ? 350 : 800) * 1024 * 1024;
const SUPPORTED_EXTS = new Set(['mp4', 'mov', 'webm', 'm4v', 'mkv', 'avi']);

const WASM_SOURCES_ST = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm',
  'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm'
];

// Verified OpenAI Whisper Multilingual Languages + Translation Codes
const LANGUAGES = [
  { code: 'auto', trans: 'auto', name: 'Auto-Detect Spoken Language' },
  { code: 'english', trans: 'eng', name: 'English' },
  { code: 'urdu', trans: 'urd', name: 'Urdu (اردو)' },
  { code: 'arabic', trans: 'ara', name: 'Arabic (العربية)' },
  { code: 'spanish', trans: 'spa', name: 'Spanish (Español)' },
  { code: 'french', trans: 'fra', name: 'French (Français)' },
  { code: 'german', trans: 'deu', name: 'German (Deutsch)' },
  { code: 'portuguese', trans: 'por', name: 'Portuguese (Português)' },
  { code: 'hindi', trans: 'hin', name: 'Hindi (हिन्दी)' },
  { code: 'turkish', trans: 'tur', name: 'Turkish (Türkçe)' },
  { code: 'chinese', trans: 'chi_sim', name: 'Chinese (中文)' },
  { code: 'japanese', trans: 'jpn', name: 'Japanese (日本語)' },
  { code: 'korean', trans: 'kor', name: 'Korean (한국어)' },
  { code: 'italian', trans: 'ita', name: 'Italian (Italiano)' },
  { code: 'russian', trans: 'rus', name: 'Russian (Русский)' },
  { code: 'indonesian', trans: 'ind', name: 'Indonesian (Bahasa Indonesia)' },
  { code: 'bengali', trans: 'ben', name: 'Bengali (বাংলা)' },
  { code: 'dutch', trans: 'nld', name: 'Dutch (Nederlands)' },
  { code: 'polish', trans: 'pol', name: 'Polish (Polski)' },
  { code: 'vietnamese', trans: 'vie', name: 'Vietnamese (Tiếng Việt)' },
  { code: 'thai', trans: 'tha', name: 'Thai (ไทย)' },
  { code: 'persian', trans: 'fas', name: 'Persian / Farsi (فارسی)' }
];

const DEFAULT_STYLE = {
  template: 'classic-white',
  fontFamily: 'Inter, system-ui, sans-serif',
  fontSize: 24,
  fontWeight: '600',
  bold: false,
  italic: false,
  textColor: '#ffffff',
  textAlign: 'center',
  bgColor: '#000000',
  bgOpacity: 0.65,
  bgPadding: 10,
  bgRadius: 8,
  outlineColor: '#000000',
  outlineWidth: 2,
  shadowOpacity: 0.6,
  position: 'bottom',
  verticalPct: 88
};

const STYLE_TEMPLATES = {
  'classic-white': { ...DEFAULT_STYLE, template: 'classic-white' },
  'modern-minimal': { ...DEFAULT_STYLE, template: 'modern-minimal', fontSize: 22, fontWeight: '500', bgOpacity: 0.4, bgPadding: 8, bgRadius: 12, outlineWidth: 0, shadowOpacity: 0.35 },
  'bold-creator': { ...DEFAULT_STYLE, template: 'bold-creator', fontSize: 30, fontWeight: '800', bold: true, textColor: '#facc15', bgOpacity: 0, outlineColor: '#000000', outlineWidth: 4, shadowOpacity: 0.85, position: 'bottom', verticalPct: 82 },
  'youtube-style': { ...DEFAULT_STYLE, template: 'youtube-style', fontFamily: 'Roboto, Arial, sans-serif', fontSize: 23, fontWeight: '500', bgColor: '#080808', bgOpacity: 0.78, bgPadding: 8, bgRadius: 4, outlineWidth: 0, shadowOpacity: 0.2 },
  'cinematic': { ...DEFAULT_STYLE, template: 'cinematic', fontFamily: 'Georgia, serif', fontSize: 25, fontWeight: '400', italic: true, textColor: '#f8fafc', bgOpacity: 0, outlineWidth: 1, shadowOpacity: 0.9, verticalPct: 90 },
  'clean-pro': { ...DEFAULT_STYLE, template: 'clean-pro', fontSize: 22, fontWeight: '600', textColor: '#0f172a', bgColor: '#ffffff', bgOpacity: 0.92, bgPadding: 10, bgRadius: 10, outlineWidth: 0, shadowOpacity: 0.2 },
  'social-media': { ...DEFAULT_STYLE, template: 'social-media', fontSize: 28, fontWeight: '800', bold: true, textColor: '#ffffff', bgColor: '#f97316', bgOpacity: 0.92, bgPadding: 10, bgRadius: 12, outlineWidth: 0, shadowOpacity: 0.4, position: 'center', verticalPct: 50 },
  'high-contrast': { ...DEFAULT_STYLE, template: 'high-contrast', fontSize: 26, fontWeight: '700', bold: true, textColor: '#ffff00', bgColor: '#000000', bgOpacity: 0.95, bgPadding: 12, bgRadius: 4, outlineWidth: 2, shadowOpacity: 0 }
};

// ============================================================================
// STATE
// ============================================================================
let currentFile = null;
let currentMeta = { width: 0, height: 0, duration: 0, formatLabel: 'MP4', ext: 'mp4' };
let videoObjUrl = null;
let burnedVideoUrl = null;
let burnedVideoBlob = null;

let cues = [];             // [{ id, start, end, text }]
let originalCuesBackup = null; // Preserved before translation
let selectedCueId = null;
let nextCueSeq = 1;
let undoStack = [];
let redoStack = [];
let style = loadSessionStyle();

let whisperWorker = null;
let isTranscribing = false;
let isExporting = false;
let cancelExportRequested = false;
let elapsedTimer = null;

let ffmpegInstance = null;
let cachedWasmUrlSt = null;

// ============================================================================
// DOM REFS
// ============================================================================
const dropzone = $('vsDropzone');
const fileInput = $('vsFileInput');
const browseBtn = $('vsBrowseBtn');
const errorBanner = $('vsErrorBanner');
const warnBanner = $('vsWarnBanner');

const setupBar = $('vsSetupBar');
const thumbCanvas = $('vsThumbCanvas');
const fileNameEl = $('vsFileName');
const metaSizeEl = $('vsMetaSize');
const metaDurEl = $('vsMetaDur');
const metaDimsEl = $('vsMetaDims');
const metaFmtEl = $('vsMetaFmt');
const replaceBtn = $('vsReplaceBtn');
const removeBtn = $('vsRemoveBtn');

const langSearch = $('vsLangSearch');
const langSelect = $('vsLangSelect');
const modelSelect = $('vsModelSelect');
const generateBtn = $('vsGenerateBtn');

const progressCard = $('vsProgressCard');
const progressStatus = $('vsProgressStatus');
const progressPct = $('vsProgressPct');
const progressFill = $('vsProgressFill');
const progressElapsed = $('vsProgressElapsed');
const cancelGenBtn = $('vsCancelGenBtn');
const stageChips = Array.from(document.querySelectorAll('.vs-stage-chip'));

const editorGrid = $('vsEditorGrid');
const videoEl = $('vsVideo');
const overlayWrap = $('vsOverlayWrap');
const cueBox = $('vsCueBox');
const seekBar = $('vsSeekBar');
const playPauseBtn = $('vsPlayPauseBtn');
const timeReadout = $('vsTimeReadout');
const muteBtn = $('vsMuteBtn');
const volSlider = $('vsVolSlider');
const fullscreenBtn = $('vsFullscreenBtn');

const timelineTrack = $('vsTimelineTrack');
const tlPlayhead = $('vsTlPlayhead');
const tlCueCount = $('vsTlCueCount');

// Tabs
const tabBtns = Array.from(document.querySelectorAll('.vs-tab-btn'));
const tabPanes = Array.from(document.querySelectorAll('.vs-tab-pane'));

// Subtitles Editor
const addCueBtn = $('vsAddCueBtn');
const undoBtn = $('vsUndoBtn');
const redoBtn = $('vsRedoBtn');
const copyAllBtn = $('vsCopyAllBtn');
const searchIn = $('vsSearchIn');
const replaceIn = $('vsReplaceIn');
const replaceAllBtn = $('vsReplaceAllBtn');
const cueListEl = $('vsCueList');

// Cleanup / Formatting
const cleanDupBtn = $('vsCleanDupBtn');
const cleanFillersBtn = $('vsCleanFillersBtn');
const autoCapBtn = $('vsAutoCapBtn');
const fixPunctBtn = $('vsFixPunctBtn');
const maxCharsIn = $('vsMaxCharsIn');
const maxLinesIn = $('vsMaxLinesIn');
const applyWrapBtn = $('vsApplyWrapBtn');
const shiftMinusBtn = $('vsShiftMinusBtn');
const shiftPlusBtn = $('vsShiftPlusBtn');

// Style Studio
const tplButtons = Array.from(document.querySelectorAll('.vs-tpl-btn'));
const stFontFamily = $('vsFontFamily');
const stFontSize = $('vsFontSize');
const stFontSizeVal = $('vsFontSizeVal');
const stFontWeight = $('vsFontWeight');
const stBold = $('vsBoldBtn');
const stItalic = $('vsItalicBtn');
const stTextColor = $('vsTextColor');
const stAlign = $('vsTextAlign');
const stBgColor = $('vsBgColor');
const stBgOpacity = $('vsBgOpacity');
const stBgOpacityVal = $('vsBgOpacityVal');
const stBgPadding = $('vsBgPadding');
const stBgRadius = $('vsBgRadius');
const stOutlineColor = $('vsOutlineColor');
const stOutlineWidth = $('vsOutlineWidth');
const stShadowOpacity = $('vsShadowOpacity');
const stPosition = $('vsPosition');
const stVerticalPct = $('vsVerticalPct');
const stVerticalVal = $('vsVerticalVal');
const resetStyleBtn = $('vsResetStyleBtn');

// Translate
const trSourceSel = $('vsTrSource');
const trTargetSel = $('vsTrTarget');
const trRunBtn = $('vsTrRunBtn');
const trRevertBtn = $('vsTrRevertBtn');
const trStatusEl = $('vsTrStatus');

// Export
const dlSrtBtn = $('vsDlSrtBtn');
const dlVttBtn = $('vsDlVttBtn');
const dlTxtBtn = $('vsDlTxtBtn');
const dlAssBtn = $('vsDlAssBtn');
const dlOrigVideoBtn = $('vsDlOrigVideoBtn');
const burnFilenameIn = $('vsBurnFilename');
const burnQualitySel = $('vsBurnQuality');
const burnResSel = $('vsBurnRes');
const burnExportBtn = $('vsBurnExportBtn');
const burnCancelBtn = $('vsBurnCancelBtn');
const burnProgressEl = $('vsBurnProgress');
const burnResultWrap = $('vsBurnResultWrap');
const burnDownloadLink = $('vsBurnDownloadBtn');

// ============================================================================
// UTILITIES & SESSION PERSISTENCE
// ============================================================================
function showAlert(el, msg, type = 'error') {
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ''; return; }
  el.className = `vs-alert ${type}`;
  el.textContent = msg;
  el.hidden = false;
}

function loadSessionStyle() {
  try {
    const raw = sessionStorage.getItem('pixnivo_sub_style_v1');
    if (raw) return { ...DEFAULT_STYLE, ...JSON.parse(raw) };
  } catch {}
  return { ...DEFAULT_STYLE };
}

function saveSessionStyle() {
  try { sessionStorage.setItem('pixnivo_sub_style_v1', JSON.stringify(style)); } catch {}
}

function formatTimeShort(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const sStr = s.toFixed(2).padStart(5, '0');
  return h > 0 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sStr}` : `${String(m).padStart(2, '0')}:${sStr}`;
}

function formatSrtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const totalMs = Math.round(sec * 1000);
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatVttTime(sec) {
  return formatSrtTime(sec).replace(',', '.');
}

function formatAssTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const cs = Math.round(sec * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

function parseTimeStr(str) {
  const clean = String(str || '').trim().replace(',', '.');
  if (!clean) return NaN;
  if (/^\d+(\.\d+)?$/.test(clean)) return parseFloat(clean);
  const parts = clean.split(':').map(Number);
  if (parts.some(n => !isFinite(n) || n < 0)) return NaN;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}

function hexToRgba(hex, alpha) {
  const h = String(hex || '#000000').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, Number(alpha) || 0))})`;
}

function hexToAssColor(hex, opacity = 1) {
  // ASS uses &HAABBGGRR where AA=00 is opaque, FF is transparent
  const h = String(hex || '#ffffff').replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0');
  const r = full.slice(0, 2).toUpperCase();
  const g = full.slice(2, 4).toUpperCase();
  const b = full.slice(4, 6).toUpperCase();
  const a = Math.round((1 - Math.max(0, Math.min(1, opacity))) * 255).toString(16).padStart(2, '0').toUpperCase();
  return `&H${a}${b}${g}${r}`;
}

function revokeUrl(u) { if (u) { try { URL.revokeObjectURL(u); } catch {} } }

// ============================================================================
// POPULATE LANGUAGE DROPDOWNS (Searchable)
// ============================================================================
function renderLanguageOptions(filterText = '') {
  const q = filterText.trim().toLowerCase();
  const curVal = langSelect.value || 'auto';
  const filtered = LANGUAGES.filter(l => !q || l.name.toLowerCase().includes(q) || l.code.includes(q));
  langSelect.innerHTML = filtered.map(l => `<option value="${l.code}">${l.name}</option>`).join('');
  if (filtered.some(l => l.code === curVal)) langSelect.value = curVal;
}

function initTranslateDropdowns() {
  trSourceSel.innerHTML = LANGUAGES.map(l => `<option value="${l.trans}">${l.name}</option>`).join('');
  trTargetSel.innerHTML = LANGUAGES.filter(l => l.code !== 'auto').map(l => `<option value="${l.trans}">${l.name}</option>`).join('');
  trSourceSel.value = 'auto';
  trTargetSel.value = 'spa';
}

renderLanguageOptions('');
initTranslateDropdowns();
langSearch?.addEventListener('input', () => renderLanguageOptions(langSearch.value));

// ============================================================================
// UNDO / REDO
// ============================================================================
function pushUndo() {
  undoStack.push(cues.map(c => ({ ...c })));
  if (undoStack.length > 40) undoStack.shift();
  redoStack = [];
  syncUndoButtons();
}

function syncUndoButtons() {
  if (undoBtn) undoBtn.disabled = !undoStack.length;
  if (redoBtn) redoBtn.disabled = !redoStack.length;
}

function doUndo() {
  if (!undoStack.length) return;
  redoStack.push(cues.map(c => ({ ...c })));
  cues = undoStack.pop();
  renderAllSubtitleViews();
  syncUndoButtons();
}

function doRedo() {
  if (!redoStack.length) return;
  undoStack.push(cues.map(c => ({ ...c })));
  cues = redoStack.pop();
  renderAllSubtitleViews();
  syncUndoButtons();
}

// ============================================================================
// VIDEO VALIDATION & LOADING
// ============================================================================
async function inspectVideoMagic(file) {
  const b = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (b.length < 12) return null;
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (brand.startsWith('qt')) return { container: 'MOV', ext: 'mov' };
    if (brand.startsWith('m4v')) return { container: 'M4V', ext: 'm4v' };
    return { container: 'MP4', ext: 'mp4' };
  }
  const atom = String.fromCharCode(b[4], b[5], b[6], b[7]);
  if (atom === 'moov' || atom === 'mdat' || atom === 'wide' || atom === 'free') return { container: 'MOV', ext: 'mov' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return String.fromCharCode(...b).toLowerCase().includes('webm')
      ? { container: 'WebM', ext: 'webm' }
      : { container: 'MKV', ext: 'mkv' };
  }
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x41 && b[9] === 0x56 && b[10] === 0x49) {
    return { container: 'AVI', ext: 'avi' };
  }
  return null;
}

function probeVideo(file) {
  return new Promise(resolve => {
    const u = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    let done = false;
    const fin = res => { if (done) return; done = true; URL.revokeObjectURL(u); resolve(res); };
    const t = setTimeout(() => fin({ playable: false, width: 0, height: 0, duration: 0 }), 5000);
    v.onloadedmetadata = () => {
      clearTimeout(t);
      fin({ playable: v.videoWidth > 0, width: v.videoWidth || 0, height: v.videoHeight || 0, duration: isFinite(v.duration) ? v.duration : 0 });
    };
    v.onerror = () => { clearTimeout(t); fin({ playable: false, width: 0, height: 0, duration: 0 }); };
    v.src = u;
  });
}

function drawThumbnail(url) {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.src = url;
  v.onloadeddata = () => {
    try {
      thumbCanvas.width = 144;
      thumbCanvas.height = 88;
      thumbCanvas.getContext('2d').drawImage(v, 0, 0, 144, 88);
    } catch {}
    v.removeAttribute('src');
    v.load();
  };
}

async function handleSelectedFile(file) {
  if (isTranscribing || isExporting) {
    P.toast('Please wait or cancel the current task before loading another video.', { type: 'warning' });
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
    showAlert(errorBanner, `"${file.name}" (${P.formatBytes(file.size)}) exceeds the safe browser memory limit (${IS_MOBILE ? '350 MB on mobile' : '800 MB on desktop'}). Please trim or compress it first.`, 'error');
    return;
  }

  const magic = await inspectVideoMagic(file);
  const ext = (file.name.includes('.') ? file.name.split('.').pop() : '').toLowerCase();
  const mimeOk = (file.type || '').toLowerCase().startsWith('video/');
  if (!magic && !mimeOk) {
    showAlert(errorBanner, `"${file.name}" is not a supported video file. Upload an MP4, MOV, WebM, M4V, or MKV video.`, 'error');
    return;
  }
  if (!magic && !SUPPORTED_EXTS.has(ext)) {
    showAlert(errorBanner, `"${file.name}" uses an unsupported format. Supported formats: MP4, MOV, WebM, M4V, MKV.`, 'error');
    return;
  }

  const probe = await probeVideo(file);
  if (!probe.playable && !magic) {
    showAlert(errorBanner, `"${file.name}" could not be decoded. The file may be damaged or unsupported.`, 'error');
    return;
  }

  revokeUrl(videoObjUrl);
  revokeUrl(burnedVideoUrl);
  videoObjUrl = URL.createObjectURL(file);
  burnedVideoUrl = null;
  burnedVideoBlob = null;
  burnResultWrap.hidden = true;

  currentFile = file;
  currentMeta = {
    width: probe.width || 1280,
    height: probe.height || 720,
    duration: probe.duration || 0,
    formatLabel: magic ? magic.container : (ext ? ext.toUpperCase() : 'MP4'),
    ext: magic ? magic.ext : (SUPPORTED_EXTS.has(ext) ? ext : 'mp4')
  };

  cues = [];
  originalCuesBackup = null;
  selectedCueId = null;
  undoStack = [];
  redoStack = [];
  trRevertBtn.hidden = true;
  trStatusEl.textContent = '';

  fileNameEl.textContent = file.name;
  metaSizeEl.textContent = P.formatBytes(file.size);
  metaDurEl.textContent = formatTimeShort(currentMeta.duration);
  metaDimsEl.textContent = probe.width && probe.height ? `${probe.width} × ${probe.height}` : 'Auto';
  metaFmtEl.textContent = currentMeta.formatLabel;
  burnFilenameIn.value = `${P.baseName(file.name)}-subtitled`;

  videoEl.src = videoObjUrl;
  videoEl.load();
  drawThumbnail(videoObjUrl);

  if (file.size > WARN_SIZE_BYTES) {
    showAlert(warnBanner, `Large file (${P.formatBytes(file.size)}). Transcription works fastest on videos under 15 minutes; use Whisper Tiny for quickest results.`, 'warn');
  }

  dropzone.hidden = true;
  setupBar.classList.add('active');
  editorGrid.classList.add('active');
  progressCard.hidden = true;
  renderAllSubtitleViews();
  applyStyleToPreview();
  syncUndoButtons();
}

function resetAll() {
  if (isTranscribing || isExporting) return;
  revokeUrl(videoObjUrl);
  revokeUrl(burnedVideoUrl);
  videoObjUrl = null;
  burnedVideoUrl = null;
  burnedVideoBlob = null;
  currentFile = null;
  cues = [];
  originalCuesBackup = null;
  undoStack = [];
  redoStack = [];
  videoEl.pause();
  videoEl.removeAttribute('src');
  videoEl.load();
  setupBar.classList.remove('active');
  editorGrid.classList.remove('active');
  progressCard.hidden = true;
  burnResultWrap.hidden = true;
  dropzone.hidden = false;
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
}

// ============================================================================
// AUDIO EXTRACTION (16 kHz Mono Float32Array for OpenAI Whisper)
// ============================================================================
async function extractAudio16kMono(file) {
  // Fast Path: Native Web Audio API (handles MP4, MOV, WebM, M4V in < 1s)
  try {
    const arrayBuf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const actx = new AudioCtx();
    try {
      const decoded = await actx.decodeAudioData(arrayBuf.slice(0));
      const targetRate = 16000;
      const length = Math.max(1, Math.ceil(decoded.duration * targetRate));
      const offline = new OfflineAudioContext(1, length, targetRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();
      const samples = rendered.getChannelData(0);
      return { samples: new Float32Array(samples), duration: decoded.duration };
    } finally {
      try { await actx.close(); } catch {}
    }
  } catch (webAudioErr) {
    // Fallback Path: FFmpeg.wasm PCM extraction (handles MKV / AVI / uncommon codecs)
    const ff = await ensureFfmpegLoaded(msg => setGenProgress('preparing', msg, 0, true));
    const inName = `sub_in.${currentMeta.ext || 'mp4'}`;
    const pcmName = 'audio_16k.f32';
    try {
      await ff.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
      const rc = await ff.exec(['-y', '-i', inName, '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', pcmName]);
      if (rc !== 0) throw new Error('This video does not contain a readable audio track.');
      const raw = await ff.readFile(pcmName);
      const samples = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
      return { samples: new Float32Array(samples), duration: samples.length / 16000 };
    } finally {
      try { await ff.deleteFile(inName); } catch {}
      try { await ff.deleteFile(pcmName); } catch {}
    }
  }
}

function computeAudioRms(samples) {
  if (!samples || !samples.length) return 0;
  let sum = 0;
  const step = Math.max(1, Math.floor(samples.length / 20000));
  let count = 0;
  for (let i = 0; i < samples.length; i += step) {
    sum += samples[i] * samples[i];
    count++;
  }
  return Math.sqrt(sum / Math.max(1, count));
}

// ============================================================================
// AI TRANSCRIPTION (Whisper Web Worker)
// ============================================================================
const STAGE_ORDER = ['preparing', 'loading-model', 'transcribing', 'syncing', 'ready'];

function setGenProgress(stage, msg, pct, indeterminate = false) {
  progressCard.hidden = false;
  progressStatus.textContent = msg;
  const idx = STAGE_ORDER.indexOf(stage);
  stageChips.forEach(ch => {
    const ci = STAGE_ORDER.indexOf(ch.dataset.stage);
    ch.classList.toggle('done', ci >= 0 && ci < idx);
    ch.classList.toggle('active', ci === idx);
  });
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

async function runTranscription() {
  if (!currentFile || isTranscribing || isExporting) return;

  isTranscribing = true;
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  generateBtn.disabled = true;
  replaceBtn.disabled = true;
  removeBtn.disabled = true;

  const t0 = Date.now();
  progressElapsed.textContent = 'Elapsed: 0s';
  elapsedTimer = setInterval(() => {
    progressElapsed.textContent = `Elapsed: ${Math.floor((Date.now() - t0) / 1000)}s`;
  }, 500);

  try {
    setGenProgress('preparing', 'Extracting 16 kHz audio track locally…', 0, true);
    const { samples, duration } = await extractAudio16kMono(currentFile);
    if (!isTranscribing) return; // cancelled

    if (duration > 0 && !currentMeta.duration) {
      currentMeta.duration = duration;
      metaDurEl.textContent = formatTimeShort(duration);
    }

    const rms = computeAudioRms(samples);
    if (rms < 0.0008) {
      showAlert(warnBanner, 'No spoken audio was detected in this video (silent track). You can still add custom subtitles manually using "+ Add Subtitle" below.', 'warn');
      progressCard.hidden = true;
      finishTranscriptionCleanup();
      return;
    }

    if (!whisperWorker) {
      whisperWorker = new Worker('/assets/js/subtitle-whisper.worker.js?v=20261224', { type: 'module' });
    }

    const modelId = modelSelect.value || 'onnx-community/whisper-tiny';
    const language = langSelect.value || 'auto';

    await new Promise((resolve, reject) => {
      const onMsg = ev => {
        const d = ev.data || {};
        if (d.type === 'stage') {
          setGenProgress(d.stage, d.message, 0, true);
        } else if (d.type === 'model-progress') {
          setGenProgress('loading-model', `Downloading AI model (${d.file})…`, d.progress, false);
        } else if (d.type === 'transcribe-progress') {
          setGenProgress('transcribing', 'Transcribing speech with Whisper AI…', d.progress, false);
        } else if (d.type === 'complete') {
          whisperWorker.removeEventListener('message', onMsg);
          whisperWorker.removeEventListener('error', onErr);
          resolve(d);
        } else if (d.type === 'error') {
          whisperWorker.removeEventListener('message', onMsg);
          whisperWorker.removeEventListener('error', onErr);
          reject(new Error(d.message || 'Transcription failed'));
        }
      };
      const onErr = err => {
        whisperWorker.removeEventListener('message', onMsg);
        whisperWorker.removeEventListener('error', onErr);
        reject(new Error(err.message || 'AI worker crashed (device may be low on memory). Try Whisper Tiny.'));
      };
      whisperWorker.addEventListener('message', onMsg);
      whisperWorker.addEventListener('error', onErr);
      whisperWorker.postMessage({ type: 'transcribe', audio: samples, modelId, language, duration: duration || currentMeta.duration }, [samples.buffer]);
    }).then(res => {
      if (!isTranscribing) return;
      pushUndo();
      cues = (res.segments || []).map(seg => ({
        id: `cue-${nextCueSeq++}`,
        start: Math.max(0, Number(seg.start) || 0),
        end: Math.max(0.2, Number(seg.end) || 2),
        text: String(seg.text || '').trim()
      }));
      originalCuesBackup = null;
      trRevertBtn.hidden = true;
      selectedCueId = cues.length ? cues[0].id : null;

      setGenProgress('ready', `Generated ${cues.length} subtitle segment${cues.length === 1 ? '' : 's'} in ${((Date.now() - t0) / 1000).toFixed(1)}s!`, 100, false);
      renderAllSubtitleViews();
      switchTab('editor');

      if (!cues.length) {
        showAlert(warnBanner, 'Whisper finished analyzing the audio but did not detect clear speech. You can add subtitle lines manually or try Whisper Base for noisy audio.', 'warn');
      } else {
        P.toast(`Generated ${cues.length} synchronized subtitles!`, { type: 'success' });
      }
    });
  } catch (err) {
    if (isTranscribing) {
      showAlert(errorBanner, (err && err.message) ? err.message : 'Speech recognition failed. Try Whisper Tiny or a shorter video.', 'error');
      progressCard.hidden = true;
    }
  } finally {
    finishTranscriptionCleanup();
  }
}

function finishTranscriptionCleanup() {
  clearInterval(elapsedTimer);
  elapsedTimer = null;
  isTranscribing = false;
  generateBtn.disabled = false;
  replaceBtn.disabled = false;
  removeBtn.disabled = false;
}

function cancelTranscription() {
  if (!isTranscribing) return;
  isTranscribing = false;
  if (whisperWorker) {
    try { whisperWorker.terminate(); } catch {}
    whisperWorker = null;
  }
  progressCard.hidden = true;
  finishTranscriptionCleanup();
  showAlert(warnBanner, 'Subtitle generation cancelled.', 'warn');
}

// ============================================================================
// SUBTITLE EDITOR, TIMELINE & LIVE PREVIEW RENDERING
// ============================================================================
function getActiveCueAt(timeSec) {
  return cues.find(c => timeSec >= c.start && timeSec <= c.end) || null;
}

function renderLiveSubtitleOverlay() {
  const t = videoEl ? (videoEl.currentTime || 0) : 0;
  const active = getActiveCueAt(t);
  cueBox.textContent = active ? active.text : '';

  const dur = currentMeta.duration || videoEl.duration || 0;
  if (dur > 0) {
    seekBar.value = String((t / dur) * 100);
    tlPlayhead.style.left = `${Math.max(0, Math.min(100, (t / dur) * 100))}%`;
  }
  timeReadout.textContent = `${formatTimeShort(t)} / ${formatTimeShort(dur)}`;

  if (active && active.id !== selectedCueId) {
    highlightCueInViews(active.id);
  }
}

function highlightCueInViews(cueId) {
  timelineTrack.querySelectorAll('.vs-tl-cue').forEach(el => {
    el.classList.toggle('active', el.dataset.cueId === cueId);
  });
  cueListEl.querySelectorAll('.vs-cue-card').forEach(el => {
    el.classList.toggle('active', el.dataset.cueId === cueId);
  });
}

function renderTimelineCues() {
  const dur = currentMeta.duration || videoEl.duration || 1;
  tlCueCount.textContent = `${cues.length} subtitle${cues.length === 1 ? '' : 's'}`;
  timelineTrack.querySelectorAll('.vs-tl-cue').forEach(n => n.remove());

  cues.forEach(c => {
    const leftPct = Math.max(0, Math.min(100, (c.start / dur) * 100));
    const widthPct = Math.max(1.2, Math.min(100 - leftPct, ((c.end - c.start) / dur) * 100));
    const el = document.createElement('div');
    el.className = `vs-tl-cue${c.id === selectedCueId ? ' active' : ''}`;
    el.dataset.cueId = c.id;
    el.style.left = `${leftPct}%`;
    el.style.width = `${widthPct}%`;
    el.title = `${formatTimeShort(c.start)} – ${formatTimeShort(c.end)}: ${c.text}`;
    el.textContent = c.text;
    el.addEventListener('click', e => {
      e.stopPropagation();
      selectAndJumpToCue(c.id);
    });
    timelineTrack.appendChild(el);
  });
}

function renderCueList() {
  const q = (searchIn.value || '').trim().toLowerCase();
  const visibleCues = q ? cues.filter(c => c.text.toLowerCase().includes(q)) : cues;

  if (!cues.length) {
    cueListEl.innerHTML = `<div class="vs-empty-state">No subtitles yet. Click <strong>Generate Subtitles</strong> above to transcribe automatically with Whisper AI, or click <strong>+ Add Subtitle</strong> to create captions manually.</div>`;
    return;
  }
  if (!visibleCues.length) {
    cueListEl.innerHTML = `<div class="vs-empty-state">No subtitles match "${q.replace(/</g, '&lt;')}".</div>`;
    return;
  }

  cueListEl.innerHTML = visibleCues.map((c, i) => {
    const dur = Math.max(0, c.end - c.start).toFixed(2);
    const isSel = c.id === selectedCueId;
    const escTxt = c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `
      <div class="vs-cue-card${isSel ? ' active' : ''}" data-cue-id="${c.id}">
        <div class="vs-cue-top">
          <div class="vs-cue-times">
            <input type="text" class="vs-cue-time-in" data-time="start" value="${formatTimeShort(c.start)}" aria-label="Subtitle ${i + 1} start time" />
            <span>→</span>
            <input type="text" class="vs-cue-time-in" data-time="end" value="${formatTimeShort(c.end)}" aria-label="Subtitle ${i + 1} end time" />
            <span class="vs-cue-dur">${dur}s</span>
          </div>
          <div class="vs-cue-actions">
            <button type="button" class="vs-cue-iconbtn" data-act="jump" title="Jump video here">Play</button>
            <button type="button" class="vs-cue-iconbtn" data-act="split" title="Split into two subtitles">Split</button>
            <button type="button" class="vs-cue-iconbtn" data-act="merge" title="Merge with next subtitle">Merge</button>
            <button type="button" class="vs-cue-iconbtn danger" data-act="delete" title="Delete subtitle">Del</button>
          </div>
        </div>
        <textarea class="vs-cue-textarea" rows="2" aria-label="Subtitle ${i + 1} text">${escTxt}</textarea>
      </div>`;
  }).join('');
}

function renderAllSubtitleViews() {
  cues.sort((a, b) => a.start - b.start);
  renderTimelineCues();
  renderCueList();
  renderLiveSubtitleOverlay();
  const hasCues = cues.length > 0;
  [dlSrtBtn, dlVttBtn, dlTxtBtn, dlAssBtn, burnExportBtn, trRunBtn, copyAllBtn].forEach(b => {
    if (b) b.disabled = !hasCues;
  });
  if (dlOrigVideoBtn) dlOrigVideoBtn.disabled = !currentFile;
}

function selectAndJumpToCue(cueId) {
  const c = cues.find(x => x.id === cueId);
  if (!c) return;
  selectedCueId = cueId;
  if (videoEl) videoEl.currentTime = c.start + 0.01;
  highlightCueInViews(cueId);
  renderLiveSubtitleOverlay();
}

// Delegated events inside Cue List
cueListEl.addEventListener('click', e => {
  const card = e.target.closest('.vs-cue-card');
  if (!card) return;
  const id = card.dataset.cueId;
  const idx = cues.findIndex(c => c.id === id);
  if (idx < 0) return;

  const btn = e.target.closest('[data-act]');
  if (!btn) {
    selectedCueId = id;
    highlightCueInViews(id);
    return;
  }

  const act = btn.dataset.act;
  if (act === 'jump') {
    selectAndJumpToCue(id);
    videoEl.play().catch(() => {});
  } else if (act === 'delete') {
    pushUndo();
    cues.splice(idx, 1);
    renderAllSubtitleViews();
  } else if (act === 'split') {
    const c = cues[idx];
    const midTime = (c.start + c.end) / 2;
    const words = c.text.trim().split(/\s+/);
    const half = Math.max(1, Math.ceil(words.length / 2));
    pushUndo();
    const first = { id: c.id, start: c.start, end: midTime, text: words.slice(0, half).join(' ') };
    const second = { id: `cue-${nextCueSeq++}`, start: midTime, end: c.end, text: words.slice(half).join(' ') || first.text };
    cues.splice(idx, 1, first, second);
    renderAllSubtitleViews();
  } else if (act === 'merge') {
    if (idx + 1 >= cues.length) { P.toast('No next subtitle to merge with.', { type: 'info' }); return; }
    pushUndo();
    const merged = {
      id: cues[idx].id,
      start: cues[idx].start,
      end: cues[idx + 1].end,
      text: `${cues[idx].text.trim()} ${cues[idx + 1].text.trim()}`.trim()
    };
    cues.splice(idx, 2, merged);
    renderAllSubtitleViews();
  }
});

cueListEl.addEventListener('input', e => {
  if (!e.target.classList.contains('vs-cue-textarea')) return;
  const card = e.target.closest('.vs-cue-card');
  const c = card && cues.find(x => x.id === card.dataset.cueId);
  if (!c) return;
  c.text = e.target.value;
  renderLiveSubtitleOverlay();
  const tl = timelineTrack.querySelector(`.vs-tl-cue[data-cue-id="${c.id}"]`);
  if (tl) tl.textContent = c.text;
});

cueListEl.addEventListener('change', e => {
  if (!e.target.classList.contains('vs-cue-time-in')) return;
  const card = e.target.closest('.vs-cue-card');
  const c = card && cues.find(x => x.id === card.dataset.cueId);
  if (!c) return;
  const parsed = parseTimeStr(e.target.value);
  const maxDur = currentMeta.duration || 36000;
  if (!isFinite(parsed) || parsed < 0 || parsed > maxDur + 0.1) {
    renderCueList();
    return;
  }
  pushUndo();
  if (e.target.dataset.time === 'start') {
    c.start = Math.min(parsed, Math.max(0, c.end - 0.1));
  } else {
    c.end = Math.max(parsed, c.start + 0.1);
  }
  renderAllSubtitleViews();
});

// ============================================================================
// ADVANCED CLEANUP & FORMATTING TOOLS
// ============================================================================
addCueBtn?.addEventListener('click', () => {
  pushUndo();
  const cur = videoEl ? (videoEl.currentTime || 0) : 0;
  const dur = currentMeta.duration || cur + 3;
  const start = Math.min(cur, Math.max(0, dur - 0.5));
  const end = Math.min(dur, start + 2.5);
  const newCue = { id: `cue-${nextCueSeq++}`, start, end, text: 'New subtitle line' };
  cues.push(newCue);
  selectedCueId = newCue.id;
  renderAllSubtitleViews();
});

replaceAllBtn?.addEventListener('click', () => {
  const find = searchIn.value;
  if (!find || !cues.length) return;
  const rep = replaceIn.value || '';
  const re = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  let hits = 0;
  pushUndo();
  cues.forEach(c => {
    const next = c.text.replace(re, () => { hits++; return rep; });
    c.text = next;
  });
  renderAllSubtitleViews();
  P.toast(hits ? `Replaced ${hits} match${hits === 1 ? '' : 'es'}.` : 'No matches found.', { type: hits ? 'success' : 'info' });
});

searchIn?.addEventListener('input', renderCueList);

cleanDupBtn?.addEventListener('click', () => {
  if (!cues.length) return;
  pushUndo();
  cues.forEach(c => { c.text = c.text.replace(/\b(\w+)(\s+\1\b)+/gi, '$1'); });
  renderAllSubtitleViews();
  P.toast('Removed consecutive duplicate words.', { type: 'success' });
});

cleanFillersBtn?.addEventListener('click', () => {
  if (!cues.length) return;
  pushUndo();
  cues.forEach(c => {
    c.text = c.text.replace(/\b(um+|uh+|er+|ah+|you know|sort of|kind of)\b[,\s]*/gi, ' ').replace(/\s{2,}/g, ' ').trim();
  });
  renderAllSubtitleViews();
  P.toast('Cleaned common filler words.', { type: 'success' });
});

autoCapBtn?.addEventListener('click', () => {
  if (!cues.length) return;
  pushUndo();
  cues.forEach(c => {
    c.text = c.text.replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, p1, ch) => p1 + ch.toUpperCase()).replace(/\bi\b/g, 'I');
  });
  renderAllSubtitleViews();
  P.toast('Applied automatic capitalization.', { type: 'success' });
});

fixPunctBtn?.addEventListener('click', () => {
  if (!cues.length) return;
  pushUndo();
  cues.forEach(c => {
    let t = c.text.trim().replace(/\s+([.,!?;:])/g, '$1');
    if (t && !/[.!?…]$/.test(t)) t += '.';
    c.text = t;
  });
  renderAllSubtitleViews();
  P.toast('Standardized punctuation.', { type: 'success' });
});

applyWrapBtn?.addEventListener('click', () => {
  if (!cues.length) return;
  const maxChars = Math.max(15, Math.min(80, parseInt(maxCharsIn.value, 10) || 42));
  const maxLines = Math.max(1, Math.min(4, parseInt(maxLinesIn.value, 10) || 2));
  pushUndo();
  cues.forEach(c => {
    const words = c.text.replace(/\n+/g, ' ').trim().split(/\s+/);
    const lines = [];
    let cur = '';
    for (const w of words) {
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      const kept = lines.slice(0, maxLines - 1);
      kept.push(lines.slice(maxLines - 1).join(' '));
      c.text = kept.join('\n');
    } else {
      c.text = lines.join('\n');
    }
  });
  renderAllSubtitleViews();
  P.toast(`Formatted subtitles (max ${maxChars} chars/line, ${maxLines} lines).`, { type: 'success' });
});

function shiftAllTimestamps(deltaSec) {
  if (!cues.length) return;
  const maxDur = currentMeta.duration || 36000;
  pushUndo();
  cues.forEach(c => {
    const len = Math.max(0.2, c.end - c.start);
    c.start = Math.max(0, Math.min(maxDur - len, c.start + deltaSec));
    c.end = Math.min(maxDur, c.start + len);
  });
  renderAllSubtitleViews();
  P.toast(`Shifted all subtitle timestamps by ${deltaSec > 0 ? '+' : ''}${Math.round(deltaSec * 1000)}ms.`, { type: 'info' });
}
shiftMinusBtn?.addEventListener('click', () => shiftAllTimestamps(-0.25));
shiftPlusBtn?.addEventListener('click', () => shiftAllTimestamps(0.25));

copyAllBtn?.addEventListener('click', async () => {
  if (!cues.length) return;
  const txt = cues.map(c => c.text).join('\n');
  try {
    await navigator.clipboard.writeText(txt);
    P.toast('Copied all subtitle text to clipboard!', { type: 'success' });
  } catch {
    P.toast('Could not access clipboard.', { type: 'warning' });
  }
});

// ============================================================================
// SUBTITLE CUSTOMIZATION STUDIO (LIVE PREVIEW + 8 TEMPLATES)
// ============================================================================
function syncStyleControlsFromState() {
  stFontFamily.value = style.fontFamily;
  stFontSize.value = style.fontSize;
  stFontSizeVal.textContent = `${style.fontSize}px`;
  stFontWeight.value = style.fontWeight;
  stBold.classList.toggle('active', !!style.bold);
  stItalic.classList.toggle('active', !!style.italic);
  stTextColor.value = style.textColor;
  stAlign.value = style.textAlign;
  stBgColor.value = style.bgColor;
  stBgOpacity.value = Math.round(style.bgOpacity * 100);
  stBgOpacityVal.textContent = `${Math.round(style.bgOpacity * 100)}%`;
  stBgPadding.value = style.bgPadding;
  stBgRadius.value = style.bgRadius;
  stOutlineColor.value = style.outlineColor;
  stOutlineWidth.value = style.outlineWidth;
  stShadowOpacity.value = Math.round(style.shadowOpacity * 100);
  stPosition.value = style.position;
  stVerticalPct.value = style.verticalPct;
  stVerticalVal.textContent = `${style.verticalPct}%`;
  tplButtons.forEach(b => b.classList.toggle('active', b.dataset.tpl === style.template));
}

function applyStyleToPreview() {
  saveSessionStyle();
  const s = style;
  overlayWrap.style.top = `${s.verticalPct}%`;
  overlayWrap.style.transform = 'translateY(-50%)';
  overlayWrap.style.justifyContent = s.textAlign === 'left' ? 'flex-start' : (s.textAlign === 'right' ? 'flex-end' : 'center');

  cueBox.style.fontFamily = s.fontFamily;
  cueBox.style.fontSize = `${s.fontSize}px`;
  cueBox.style.fontWeight = s.bold ? '800' : s.fontWeight;
  cueBox.style.fontStyle = s.italic ? 'italic' : 'normal';
  cueBox.style.color = s.textColor;
  cueBox.style.textAlign = s.textAlign;
  cueBox.style.background = s.bgOpacity > 0 ? hexToRgba(s.bgColor, s.bgOpacity) : 'transparent';
  cueBox.style.padding = s.bgOpacity > 0 ? `${Math.round(s.bgPadding * 0.6)}px ${s.bgPadding}px` : '0px';
  cueBox.style.borderRadius = `${s.bgRadius}px`;

  const shadows = [];
  if (s.outlineWidth > 0) {
    const ow = s.outlineWidth;
    const oc = s.outlineColor;
    shadows.push(`${ow}px 0 0 ${oc}`, `-${ow}px 0 0 ${oc}`, `0 ${ow}px 0 ${oc}`, `0 -${ow}px 0 ${oc}`, `${ow}px ${ow}px 0 ${oc}`, `-${ow}px -${ow}px 0 ${oc}`);
  }
  if (s.shadowOpacity > 0) {
    shadows.push(`0 3px 8px rgba(0,0,0,${s.shadowOpacity})`);
  }
  cueBox.style.textShadow = shadows.join(', ');
}

tplButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const tpl = STYLE_TEMPLATES[btn.dataset.tpl];
    if (!tpl) return;
    style = { ...tpl };
    syncStyleControlsFromState();
    applyStyleToPreview();
  });
});

stFontFamily?.addEventListener('change', () => { style.fontFamily = stFontFamily.value; applyStyleToPreview(); });
stFontSize?.addEventListener('input', () => { style.fontSize = parseInt(stFontSize.value, 10) || 24; stFontSizeVal.textContent = `${style.fontSize}px`; applyStyleToPreview(); });
stFontWeight?.addEventListener('change', () => { style.fontWeight = stFontWeight.value; applyStyleToPreview(); });
stBold?.addEventListener('click', () => { style.bold = !style.bold; stBold.classList.toggle('active', style.bold); applyStyleToPreview(); });
stItalic?.addEventListener('click', () => { style.italic = !style.italic; stItalic.classList.toggle('active', style.italic); applyStyleToPreview(); });
stTextColor?.addEventListener('input', () => { style.textColor = stTextColor.value; applyStyleToPreview(); });
stAlign?.addEventListener('change', () => { style.textAlign = stAlign.value; applyStyleToPreview(); });
stBgColor?.addEventListener('input', () => { style.bgColor = stBgColor.value; applyStyleToPreview(); });
stBgOpacity?.addEventListener('input', () => { style.bgOpacity = (parseInt(stBgOpacity.value, 10) || 0) / 100; stBgOpacityVal.textContent = `${stBgOpacity.value}%`; applyStyleToPreview(); });
stBgPadding?.addEventListener('input', () => { style.bgPadding = parseInt(stBgPadding.value, 10) || 0; applyStyleToPreview(); });
stBgRadius?.addEventListener('input', () => { style.bgRadius = parseInt(stBgRadius.value, 10) || 0; applyStyleToPreview(); });
stOutlineColor?.addEventListener('input', () => { style.outlineColor = stOutlineColor.value; applyStyleToPreview(); });
stOutlineWidth?.addEventListener('input', () => { style.outlineWidth = parseInt(stOutlineWidth.value, 10) || 0; applyStyleToPreview(); });
stShadowOpacity?.addEventListener('input', () => { style.shadowOpacity = (parseInt(stShadowOpacity.value, 10) || 0) / 100; applyStyleToPreview(); });
stPosition?.addEventListener('change', () => {
  style.position = stPosition.value;
  style.verticalPct = style.position === 'top' ? 12 : (style.position === 'center' ? 50 : 88);
  stVerticalPct.value = style.verticalPct;
  stVerticalVal.textContent = `${style.verticalPct}%`;
  applyStyleToPreview();
});
stVerticalPct?.addEventListener('input', () => {
  style.verticalPct = parseInt(stVerticalPct.value, 10) || 88;
  stVerticalVal.textContent = `${style.verticalPct}%`;
  applyStyleToPreview();
});
resetStyleBtn?.addEventListener('click', () => {
  style = { ...DEFAULT_STYLE };
  syncStyleControlsFromState();
  applyStyleToPreview();
  P.toast('Subtitle styles reset to Classic White.', { type: 'info' });
});
syncStyleControlsFromState();

// ============================================================================
// FREE SUBTITLE TRANSLATION (Uses PIXNIVO /api/translate — Preserves Timestamps)
// ============================================================================
async function runSubtitleTranslation() {
  if (!cues.length) return;
  const src = trSourceSel.value || 'auto';
  const tgt = trTargetSel.value || 'spa';
  if (src === tgt && src !== 'auto') {
    P.toast('Choose a different target language.', { type: 'warning' });
    return;
  }

  trRunBtn.disabled = true;
  trStatusEl.textContent = `Translating ${cues.length} subtitle segments…`;

  const snapshotBefore = cues.map(c => ({ ...c }));
  if (!originalCuesBackup) originalCuesBackup = snapshotBefore;

  try {
    // Batch cues cleanly with a unique separator so timestamps & order stay 100% intact
    const SEP = '\n[[[PX_CUE_SEP]]]\n';
    const translatedCues = cues.map(c => ({ ...c }));
    const batchSize = 12;

    for (let i = 0; i < translatedCues.length; i += batchSize) {
      const slice = translatedCues.slice(i, i + batchSize);
      const joined = slice.map(c => c.text.replace(/\n+/g, ' ')).join(SEP);
      trStatusEl.textContent = `Translating cues ${i + 1}–${Math.min(translatedCues.length, i + batchSize)} of ${translatedCues.length}…`;

      const resp = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: joined, source_lang: src, target_lang: tgt })
      });
      if (!resp.ok) throw new Error(`Translation service returned HTTP ${resp.status}`);
      const data = await resp.json();
      const outText = String(data.translated_text || '');
      const parts = outText.split(/\[\[\[PX_CUE_SEP\]\]\]/i).map(s => s.trim());

      if (parts.length === slice.length) {
        slice.forEach((c, idx) => { c.text = parts[idx] || c.text; });
      } else {
        // Fallback: translate individual cues in this batch if separator was altered
        for (const c of slice) {
          const r2 = await fetch('/api/translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: c.text, source_lang: src, target_lang: tgt })
          });
          if (r2.ok) {
            const d2 = await r2.json();
            if (d2.translated_text) c.text = String(d2.translated_text).trim();
          }
        }
      }
    }

    pushUndo();
    cues = translatedCues;
    renderAllSubtitleViews();
    trRevertBtn.hidden = false;
    trStatusEl.textContent = `Translated ${cues.length} subtitles cleanly! Original subtitles are safely backed up.`;
    P.toast('Subtitles translated with timestamps preserved!', { type: 'success' });
  } catch (err) {
    trStatusEl.textContent = `Translation could not complete (${err.message}). Your original subtitles remain untouched.`;
    P.toast('Translation failed — original subtitles are unchanged.', { type: 'error' });
  } finally {
    trRunBtn.disabled = !cues.length;
  }
}

trRunBtn?.addEventListener('click', runSubtitleTranslation);
trRevertBtn?.addEventListener('click', () => {
  if (!originalCuesBackup) return;
  pushUndo();
  cues = originalCuesBackup.map(c => ({ ...c }));
  originalCuesBackup = null;
  trRevertBtn.hidden = true;
  trStatusEl.textContent = 'Reverted to original subtitles.';
  renderAllSubtitleViews();
  P.toast('Original subtitles restored.', { type: 'info' });
});

// ============================================================================
// SUBTITLE FILE EXPORT (SRT, VTT, TXT, ASS)
// ============================================================================
function buildSrt() {
  return cues.map((c, i) => `${i + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text.trim()}\n`).join('\n');
}

function buildVtt() {
  return `WEBVTT\n\n` + cues.map((c, i) => `${i + 1}\n${formatVttTime(c.start)} --> ${formatVttTime(c.end)}\n${c.text.trim()}\n`).join('\n');
}

function buildTxt() {
  return cues.map(c => `[${formatTimeShort(c.start)} - ${formatTimeShort(c.end)}] ${c.text.trim()}`).join('\n');
}

function buildAss() {
  const w = currentMeta.width || 1280;
  const h = currentMeta.height || 720;
  const align = style.position === 'top' ? 8 : (style.position === 'center' ? 5 : 2);
  const primary = hexToAssColor(style.textColor, 1);
  const outline = hexToAssColor(style.outlineColor, 1);
  const back = hexToAssColor(style.bgColor, style.bgOpacity);
  const bold = style.bold || parseInt(style.fontWeight, 10) >= 700 ? -1 : 0;
  const italic = style.italic ? -1 : 0;
  const borderStyle = style.bgOpacity > 0 ? 3 : 1;
  const header = `[Script Info]
Title: PIXNIVO Subtitles
ScriptType: v4.00+
PlayResX: ${w}
PlayResY: ${h}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,${Math.round(style.fontSize * (h / 460))},${primary},&H000000FF,${outline},${back},${bold},${italic},0,0,100,100,0,0,${borderStyle},${style.outlineWidth},1,${align},24,24,28,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = cues.map(c => `Dialogue: 0,${formatAssTime(c.start)},${formatAssTime(c.end)},Default,,0,0,0,,${c.text.trim().replace(/\n/g, '\\N')}`);
  return header + lines.join('\n') + '\n';
}

function downloadTextFile(content, ext, mime) {
  if (!cues.length) return;
  const base = (burnFilenameIn.value || (currentFile ? P.baseName(currentFile.name) : 'subtitles')).replace(/[^a-z0-9-_]+/gi, '-');
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  P.downloadBlob(blob, `${base}.${ext}`);
  P.toast(`Downloaded ${base}.${ext}`, { type: 'success' });
}

dlSrtBtn?.addEventListener('click', () => downloadTextFile(buildSrt(), 'srt', 'text/plain'));
dlVttBtn?.addEventListener('click', () => downloadTextFile(buildVtt(), 'vtt', 'text/vtt'));
dlTxtBtn?.addEventListener('click', () => downloadTextFile(buildTxt(), 'txt', 'text/plain'));
dlAssBtn?.addEventListener('click', () => downloadTextFile(buildAss(), 'ass', 'text/plain'));
dlOrigVideoBtn?.addEventListener('click', () => {
  if (!currentFile) return;
  P.downloadBlob(currentFile, currentFile.name);
});

// ============================================================================
// WYSIWYG VIDEO EXPORT WITH PERMANENTLY BURNED-IN SUBTITLES (Canvas PNG + FFmpeg.wasm)
// ============================================================================
async function ensureFfmpegLoaded(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;
  onStatus('Loading local FFmpeg.wasm video engine…');
  const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');
  if (!cachedWasmUrlSt) {
    let lastErr = null;
    for (const u of WASM_SOURCES_ST) {
      try {
        const resp = await fetch(u);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        cachedWasmUrlSt = URL.createObjectURL(new Blob([await resp.arrayBuffer()], { type: 'application/wasm' }));
        break;
      } catch (e) { lastErr = e; }
    }
    if (!cachedWasmUrlSt) throw new Error(`Could not load FFmpeg.wasm (${lastErr ? lastErr.message : 'network error'})`);
  }
  const ff = new FFmpeg();
  await ff.load({
    classWorkerURL: '/assets/vendor/ffmpeg/worker.js',
    coreURL: '/assets/vendor/ffmpeg/ffmpeg-core.js',
    wasmURL: cachedWasmUrlSt
  });
  ffmpegInstance = ff;
  return ff;
}

function renderCueToPngBytes(text, videoW, videoH) {
  const c = document.createElement('canvas');
  c.width = videoW;
  c.height = videoH;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, videoW, videoH);

  // Scale preview fontSize proportionally to actual export video height
  const previewH = Math.max(240, videoEl.clientHeight || 360);
  const scale = videoH / previewH;
  const fontSize = Math.max(16, Math.round(style.fontSize * scale));
  const weight = style.bold ? '800' : style.fontWeight;
  const italic = style.italic ? 'italic ' : '';
  ctx.font = `${italic}${weight} ${fontSize}px ${style.fontFamily}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = style.textAlign === 'left' ? 'left' : (style.textAlign === 'right' ? 'right' : 'center');

  const maxBoxW = videoW * 0.88;
  const rawLines = String(text || '').split('\n');
  const wrapped = [];
  for (const rl of rawLines) {
    const words = rl.split(/\s+/);
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width <= maxBoxW) line = test;
      else { if (line) wrapped.push(line); line = w; }
    }
    if (line) wrapped.push(line);
  }
  if (!wrapped.length) return null;

  const lineH = Math.round(fontSize * 1.32);
  const padX = Math.round(style.bgPadding * scale);
  const padY = Math.round(style.bgPadding * 0.6 * scale);
  let maxTextW = 0;
  for (const l of wrapped) maxTextW = Math.max(maxTextW, ctx.measureText(l).width);

  const boxW = Math.min(videoW * 0.92, maxTextW + padX * 2);
  const boxH = wrapped.length * lineH + padY * 2;
  const centerY = Math.max(boxH / 2 + 10, Math.min(videoH - boxH / 2 - 10, (style.verticalPct / 100) * videoH));
  const boxX = style.textAlign === 'left' ? videoW * 0.05 : (style.textAlign === 'right' ? videoW * 0.95 - boxW : (videoW - boxW) / 2);
  const boxY = centerY - boxH / 2;

  if (style.bgOpacity > 0) {
    ctx.fillStyle = hexToRgba(style.bgColor, style.bgOpacity);
    const r = Math.min(style.bgRadius * scale, boxH / 2);
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, r);
    ctx.fill();
  }

  const textX = style.textAlign === 'left' ? boxX + padX : (style.textAlign === 'right' ? boxX + boxW - padX : boxX + boxW / 2);
  if (style.shadowOpacity > 0) {
    ctx.shadowColor = `rgba(0,0,0,${style.shadowOpacity})`;
    ctx.shadowBlur = Math.round(6 * scale);
    ctx.shadowOffsetY = Math.round(2 * scale);
  }

  wrapped.forEach((line, idx) => {
    const y = boxY + padY + lineH * (idx + 0.5);
    if (style.outlineWidth > 0) {
      ctx.lineWidth = Math.max(2, style.outlineWidth * 2 * scale);
      ctx.strokeStyle = style.outlineColor;
      ctx.lineJoin = 'round';
      ctx.strokeText(line, textX, y);
    }
    ctx.fillStyle = style.textColor;
    ctx.fillText(line, textX, y);
  });

  return new Promise(resolve => {
    c.toBlob(async blob => {
      if (!blob) return resolve(null);
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/png');
  });
}

async function runBurnInExport() {
  if (!currentFile || !cues.length || isExporting || isTranscribing) return;
  isExporting = true;
  cancelExportRequested = false;
  burnExportBtn.disabled = true;
  burnCancelBtn.hidden = false;
  burnResultWrap.hidden = true;
  burnProgressEl.hidden = false;
  burnProgressEl.textContent = 'Preparing subtitle burn-in…';

  const outW_raw = currentMeta.width || 1280;
  const outH_raw = currentMeta.height || 720;
  let targetH = outH_raw;
  if (burnResSel.value === '1080' && outH_raw > 1080) targetH = 1080;
  if (burnResSel.value === '720' && outH_raw > 720) targetH = 720;
  const targetW = Math.round((outW_raw * (targetH / outH_raw)) / 2) * 2;
  targetH = Math.round(targetH / 2) * 2;

  const crf = burnQualitySel.value === 'high' ? '20' : (burnQualitySel.value === 'compact' ? '28' : '23');
  const inName = `burn_in.${currentMeta.ext || 'mp4'}`;
  const outName = 'subtitled.mp4';
  const pngFiles = [];
  let ff = null;

  try {
    ff = await ensureFfmpegLoaded(msg => { burnProgressEl.textContent = msg; });
    if (cancelExportRequested) throw new Error('CANCELLED');

    burnProgressEl.textContent = 'Loading video into local workspace…';
    await ff.writeFile(inName, new Uint8Array(await currentFile.arrayBuffer()));

    // Render styled subtitle PNG overlays (cap at 30 cues per pass to stay within browser RAM)
    const activeCues = cues.filter(c => c.text.trim()).slice(0, 30);
    burnProgressEl.textContent = `Rendering ${activeCues.length} styled subtitle overlays…`;

    const inputArgs = ['-y', '-i', inName];
    const filterSteps = [];
    let prevLabel = '0:v';
    if (targetH !== outH_raw || targetW !== outW_raw) {
      filterSteps.push(`[0:v]scale=${targetW}:${targetH}:flags=fast_bilinear[vbase]`);
      prevLabel = 'vbase';
    }

    let overlayIdx = 0;
    for (let i = 0; i < activeCues.length; i++) {
      if (cancelExportRequested) throw new Error('CANCELLED');
      const pngBytes = await renderCueToPngBytes(activeCues[i].text, targetW, targetH);
      if (!pngBytes) continue;
      overlayIdx++;
      const pName = `sub_${overlayIdx}.png`;
      pngFiles.push(pName);
      await ff.writeFile(pName, pngBytes);
      inputArgs.push('-i', pName);
      const nextLabel = `ov${overlayIdx}`;
      filterSteps.push(`[${prevLabel}][${overlayIdx}:v]overlay=0:0:enable='between(t,${activeCues[i].start.toFixed(3)},${activeCues[i].end.toFixed(3)})'[${nextLabel}]`);
      prevLabel = nextLabel;
    }

    const dur = currentMeta.duration || 1;
    const onLog = ({ message }) => {
      const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message || '');
      if (m) {
        const cur = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
        const pct = Math.min(99, Math.round((cur / dur) * 100));
        burnProgressEl.textContent = `Embedding subtitles into MP4… ${pct}%`;
      }
    };
    ff.on('log', onLog);

    burnProgressEl.textContent = 'Encoding MP4 with permanently embedded subtitles…';
    const cmd = [
      ...inputArgs,
      '-filter_complex', filterSteps.join(';'),
      '-map', `[${prevLabel}]`,
      '-map', '0:a:0?',
      '-c:v', 'libx264', '-preset', 'superfast', '-crf', crf, '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',
      '-movflags', '+faststart',
      outName
    ];

    let rc;
    try {
      rc = await ff.exec(cmd);
    } finally {
      try { ff.off('log', onLog); } catch {}
    }

    if (cancelExportRequested) throw new Error('CANCELLED');
    if (rc !== 0) throw new Error(`Video burn-in failed (exit code ${rc}).`);

    const outBytes = await ff.readFile(outName);
    const blob = new Blob([outBytes.buffer], { type: 'video/mp4' });
    if (!blob.size) throw new Error('Exported video is empty.');

    revokeUrl(burnedVideoUrl);
    burnedVideoBlob = blob;
    burnedVideoUrl = URL.createObjectURL(blob);
    const fname = `${(burnFilenameIn.value || 'subtitled-video').replace(/[^a-z0-9-_]+/gi, '-')}.mp4`;

    burnProgressEl.textContent = `Done! Embedded subtitles ready (${P.formatBytes(blob.size)}).`;
    burnResultWrap.hidden = false;
    burnDownloadLink.onclick = () => P.downloadBlob(burnedVideoBlob, fname);
    P.toast('Video with embedded subtitles is ready!', { type: 'success' });
  } catch (err) {
    if (cancelExportRequested || (err && err.message === 'CANCELLED')) {
      burnProgressEl.textContent = 'Video export cancelled.';
    } else {
      burnProgressEl.textContent = `Error: ${(err && err.message) || 'Could not burn subtitles into video.'}`;
    }
  } finally {
    if (ff && ff.loaded && !cancelExportRequested) {
      try { await ff.deleteFile(inName); } catch {}
      try { await ff.deleteFile(outName); } catch {}
      for (const f of pngFiles) { try { await ff.deleteFile(f); } catch {} }
    }
    isExporting = false;
    cancelExportRequested = false;
    burnCancelBtn.hidden = true;
    burnExportBtn.disabled = !cues.length;
  }
}

burnExportBtn?.addEventListener('click', runBurnInExport);
burnCancelBtn?.addEventListener('click', () => {
  if (!isExporting) return;
  cancelExportRequested = true;
  if (ffmpegInstance) { try { ffmpegInstance.terminate(); } catch {} ffmpegInstance = null; }
});

// ============================================================================
// TABS, TRANSPORT & GLOBAL EVENTS
// ============================================================================
function switchTab(name) {
  tabBtns.forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  tabPanes.forEach(p => p.classList.toggle('active', p.dataset.pane === name));
}
tabBtns.forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

P.wireDropzone(dropzone, fileInput, files => { if (files && files[0]) handleSelectedFile(files[0]); });
browseBtn?.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
replaceBtn?.addEventListener('click', () => { if (!isTranscribing && !isExporting) fileInput.click(); });
removeBtn?.addEventListener('click', resetAll);
generateBtn?.addEventListener('click', runTranscription);
cancelGenBtn?.addEventListener('click', cancelTranscription);
undoBtn?.addEventListener('click', doUndo);
redoBtn?.addEventListener('click', doRedo);

videoEl.addEventListener('timeupdate', renderLiveSubtitleOverlay);
videoEl.addEventListener('loadedmetadata', renderLiveSubtitleOverlay);
videoEl.addEventListener('play', () => { playPauseBtn.textContent = 'Pause'; });
videoEl.addEventListener('pause', () => { playPauseBtn.textContent = 'Play'; });

playPauseBtn?.addEventListener('click', () => {
  if (videoEl.paused) videoEl.play().catch(() => {});
  else videoEl.pause();
});
seekBar?.addEventListener('input', () => {
  const dur = currentMeta.duration || videoEl.duration || 0;
  if (dur > 0) videoEl.currentTime = (parseFloat(seekBar.value) / 100) * dur;
  renderLiveSubtitleOverlay();
});
timelineTrack?.addEventListener('click', e => {
  const rect = timelineTrack.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  const dur = currentMeta.duration || videoEl.duration || 0;
  if (dur > 0) videoEl.currentTime = ratio * dur;
  renderLiveSubtitleOverlay();
});
muteBtn?.addEventListener('click', () => {
  videoEl.muted = !videoEl.muted;
  muteBtn.textContent = videoEl.muted ? 'Unmute' : 'Mute';
});
volSlider?.addEventListener('input', () => {
  videoEl.volume = parseFloat(volSlider.value);
  videoEl.muted = videoEl.volume === 0;
  muteBtn.textContent = videoEl.muted ? 'Unmute' : 'Mute';
});
fullscreenBtn?.addEventListener('click', () => {
  if (videoEl.requestFullscreen) videoEl.requestFullscreen().catch(() => {});
  else if (videoEl.webkitEnterFullscreen) videoEl.webkitEnterFullscreen();
});

document.addEventListener('keydown', e => {
  if (!currentFile) return;
  if (/INPUT|TEXTAREA|SELECT/i.test((e.target && e.target.tagName) || '')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) doRedo(); else doUndo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    doRedo();
  } else if (e.key === ' ' && e.target === document.body) {
    e.preventDefault();
    if (videoEl.paused) videoEl.play().catch(() => {}); else videoEl.pause();
  }
});

window.addEventListener('beforeunload', () => {
  revokeUrl(videoObjUrl);
  revokeUrl(burnedVideoUrl);
  revokeUrl(cachedWasmUrlSt);
  if (whisperWorker) { try { whisperWorker.terminate(); } catch {} }
});
