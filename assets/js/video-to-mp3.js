/**
 * PIXNIVO Video to MP3 Converter — Software-Grade Local Batch Audio Engine
 *
 * - 100% client-side FFmpeg.wasm (LAME libmp3lame) audio extraction & MP3 encoding.
 * - Controlled sequential batch queue (prevents browser RAM exhaustion).
 * - Real bitrate (96–320 kbps), sample rate (44.1/48 kHz/original), and channel (auto/stereo/mono) control.
 * - Real decoded MP3 audio waveform visualization + interactive click-to-seek preview player.
 * - Zero-dependency CRC-32 ZIP archive builder for instant "Download All ZIP".
 */

const P = window.Pixnivo;
const $ = id => document.getElementById(id);

const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const MAX_SIZE_BYTES = (IS_MOBILE ? 350 : 800) * 1024 * 1024;
const SUPPORTED_EXTS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm', 'mpeg', 'mpg', '3gp', 'm4v', 'wmv']);
const WASM_SOURCES_ST = [
  'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm',
  'https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm'
];

// ============================================================================
// STATE
// ============================================================================
let queue = [];        // [{ id, file, name, outName, format, ext, size, duration, audioInfo, status, progress, statusText, error, outBlob, outUrl, outBitrate, outSampleRate, outChannels, waveformPeaks }]
let selectedId = null;
let playingId = null;
let nextId = 1;

let ffmpegInstance = null;
let cachedWasmUrl = null;
let isRunning = false;
let cancelRequested = false;

// ============================================================================
// DOM REFS
// ============================================================================
const dropzone = $('vmDropzone');
const fileInput = $('vmFileInput');
const browseBtn = $('vmBrowseBtn');
const errorBanner = $('vmErrorBanner');
const warnBanner = $('vmWarnBanner');

const workspace = $('vmWorkspace');
const queueCountEl = $('vmQueueCount');
const queueBody = $('vmQueueBody');
const addMoreBtn = $('vmAddMoreBtn');
const retryFailedBtn = $('vmRetryFailedBtn');
const clearDoneBtn = $('vmClearDoneBtn');
const clearAllBtn = $('vmClearAllBtn');

const bitrateSel = $('vmBitrate');
const sampleRateSel = $('vmSampleRate');
const channelsSel = $('vmChannels');
const outputNameIn = $('vmOutputName');
const convertAllBtn = $('vmConvertAllBtn');
const convertSelBtn = $('vmConvertSelBtn');
const cancelBtn = $('vmCancelBtn');

const globalProgress = $('vmGlobalProgress');
const gpStatus = $('vmGpStatus');
const gpPct = $('vmGpPct');
const gpFill = $('vmGpFill');
const gpLeft = $('vmGpLeft');
const gpRight = $('vmGpRight');

const outputPanel = $('vmOutputPanel');
const downloadZipBtn = $('vmDownloadZipBtn');
const convertMoreBtn = $('vmConvertMoreBtn');
const playerNameEl = $('vmPlayerName');
const playerSpecsEl = $('vmPlayerSpecs');
const waveformWrap = $('vmWaveformWrap');
const waveformCanvas = $('vmWaveformCanvas');
const audioEl = $('vmAudioEl');
const playPauseBtn = $('vmPlayPauseBtn');
const timeLabelEl = $('vmTimeLabel');
const audioSeek = $('vmAudioSeek');
const audioVol = $('vmAudioVol');
const downloadCurBtn = $('vmDownloadCurBtn');
const doneListEl = $('vmDoneList');

// ============================================================================
// HELPERS & FORMAT VALIDATION
// ============================================================================
function showAlert(el, msg, type = 'error') {
  if (!el) return;
  if (!msg) { el.hidden = true; el.textContent = ''; return; }
  el.className = `vm-alert ${type}`;
  el.textContent = msg;
  el.hidden = false;
}

function formatDur(sec) {
  if (!isFinite(sec) || sec <= 0) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function parseFfmpegTime(line) {
  const m = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line || '');
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
}

function sanitizeMp3Name(rawName, fallbackBase) {
  let clean = String(rawName || '').trim().replace(/[\\/:*?"<>|]+/g, '-');
  if (!clean) clean = fallbackBase || 'audio';
  if (!clean.toLowerCase().endsWith('.mp3')) clean += '.mp3';
  return clean;
}

function revokeItemUrl(item) {
  if (item && item.outUrl) {
    try { URL.revokeObjectURL(item.outUrl); } catch {}
    item.outUrl = null;
  }
}

async function inspectVideoMagic(file) {
  const b = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (b.length < 12) return null;
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
    if (brand.startsWith('qt')) return { format: 'MOV', ext: 'mov' };
    if (brand.startsWith('m4v')) return { format: 'M4V', ext: 'm4v' };
    if (brand.startsWith('3gp')) return { format: '3GP', ext: '3gp' };
    return { format: 'MP4', ext: 'mp4' };
  }
  const atom = String.fromCharCode(b[4], b[5], b[6], b[7]);
  if (atom === 'moov' || atom === 'mdat' || atom === 'wide' || atom === 'free') return { format: 'MOV', ext: 'mov' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return String.fromCharCode(...b).toLowerCase().includes('webm')
      ? { format: 'WebM', ext: 'webm' }
      : { format: 'MKV', ext: 'mkv' };
  }
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x41 && b[9] === 0x56 && b[10] === 0x49) {
    return { format: 'AVI', ext: 'avi' };
  }
  if (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xb2 && b[3] === 0x75) return { format: 'WMV', ext: 'wmv' };
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && (b[3] === 0xba || b[3] === 0xb3)) return { format: 'MPEG', ext: 'mpg' };
  return null;
}

function probeVideoMeta(file) {
  return new Promise(resolve => {
    const u = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    let settled = false;
    const done = res => { if (settled) return; settled = true; URL.revokeObjectURL(u); resolve(res); };
    const t = setTimeout(() => done({ playable: false, duration: 0, audioInfo: 'Checked on convert' }), 4500);
    v.onloadedmetadata = () => {
      clearTimeout(t);
      let audioInfo = 'Available';
      if (typeof v.mozHasAudio === 'boolean') audioInfo = v.mozHasAudio ? 'Detected' : 'No audio track';
      else if (v.audioTracks && typeof v.audioTracks.length === 'number') audioInfo = v.audioTracks.length > 0 ? `${v.audioTracks.length} track` : 'No audio track';
      else audioInfo = 'Checked on convert';
      done({ playable: true, duration: isFinite(v.duration) && v.duration > 0 ? v.duration : 0, audioInfo });
    };
    v.onerror = () => { clearTimeout(t); done({ playable: false, duration: 0, audioInfo: 'Checked on convert' }); };
    v.src = u;
  });
}

// ============================================================================
// FILE IMPORT & QUEUE MANAGEMENT
// ============================================================================
async function addFiles(fileList) {
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const rejected = [];
  for (const file of files) {
    if (file.size === 0) {
      rejected.push(`"${file.name}" is empty (0 bytes).`);
      continue;
    }
    if (file.size > MAX_SIZE_BYTES) {
      rejected.push(`"${file.name}" (${P.formatBytes(file.size)}) exceeds the safe browser limit (${IS_MOBILE ? '350 MB' : '800 MB'}).`);
      continue;
    }

    const magic = await inspectVideoMagic(file);
    const ext = (file.name.includes('.') ? file.name.split('.').pop() : '').toLowerCase();
    const mimeOk = (file.type || '').toLowerCase().startsWith('video/');

    if (!magic && !mimeOk) {
      rejected.push(`"${file.name}" is not a supported video file.`);
      continue;
    }
    if (!magic && !SUPPORTED_EXTS.has(ext)) {
      rejected.push(`"${file.name}" has an unsupported format (.${ext || '?'}).`);
      continue;
    }

    const probe = await probeVideoMeta(file);
    if (!probe.playable && !magic) {
      rejected.push(`"${file.name}" appears corrupted or unreadable.`);
      continue;
    }

    const base = P.baseName(file.name);
    const item = {
      id: `job-${nextId++}`,
      file,
      name: file.name,
      outName: `${base}.mp3`,
      format: magic ? magic.format : (ext ? ext.toUpperCase() : 'VIDEO'),
      ext: magic ? magic.ext : (SUPPORTED_EXTS.has(ext) ? ext : 'mp4'),
      size: file.size,
      duration: probe.duration,
      audioInfo: probe.audioInfo,
      status: 'ready', // ready | converting | done | error
      progress: 0,
      statusText: 'Ready',
      error: '',
      outBlob: null,
      outUrl: null,
      outBitrate: '',
      outSampleRate: '',
      outChannels: '',
      waveformPeaks: null
    };
    queue.push(item);
    if (!selectedId) selectedId = item.id;
  }

  if (rejected.length) {
    showAlert(errorBanner, rejected.join(' '), 'error');
  }

  if (queue.length) {
    dropzone.hidden = true;
    workspace.classList.add('active');
    syncSelectedFilenameInput();
    renderQueue();
  }
}

function syncSelectedFilenameInput() {
  const sel = queue.find(q => q.id === selectedId) || queue[0];
  if (sel) {
    selectedId = sel.id;
    outputNameIn.value = sel.outName;
    outputNameIn.disabled = isRunning;
  } else {
    outputNameIn.value = '';
    outputNameIn.disabled = true;
  }
}

function renderQueue() {
  queueCountEl.textContent = `${queue.length} file${queue.length === 1 ? '' : 's'}`;
  const doneCount = queue.filter(q => q.status === 'done').length;
  const failCount = queue.filter(q => q.status === 'error').length;
  const pendingCount = queue.filter(q => q.status === 'ready' || q.status === 'error').length;

  retryFailedBtn.hidden = failCount === 0 || isRunning;
  clearDoneBtn.hidden = doneCount === 0 || isRunning;
  convertAllBtn.disabled = !queue.length || pendingCount === 0 || isRunning;
  const sel = queue.find(q => q.id === selectedId);
  convertSelBtn.disabled = !sel || sel.status === 'done' || isRunning;
  convertAllBtn.querySelector('span').textContent = queue.length > 1 ? `Convert All (${pendingCount || queue.length})` : 'Convert to MP3';

  queueBody.innerHTML = queue.map(item => {
    const isSel = item.id === selectedId;
    const escName = item.name.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const escOut = item.outName.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const statusLabel = item.status === 'converting'
      ? (item.progress > 0 ? `${item.progress}%` : 'Working…')
      : (item.status === 'done' ? 'Completed' : (item.status === 'error' ? 'Failed' : 'Ready'));

    const progressBar = item.status === 'converting'
      ? `<div class="vm-mini-bar"><div class="vm-mini-fill${item.progress === 0 ? ' indet' : ''}" style="${item.progress > 0 ? `width:${item.progress}%` : ''}"></div></div>`
      : '';
    const errHtml = item.error ? `<span class="vm-err-text">${item.error.replace(/</g, '&lt;')}</span>` : '';

    return `
      <tr data-id="${item.id}" class="${isSel ? 'selected' : ''}">
        <td class="vm-fname-cell" data-label="File">
          <span class="vm-fname" title="${escName}">${escName}</span>
          <span class="vm-outname-sub">&rarr; ${escOut}</span>
        </td>
        <td class="vm-mono" data-label="Format">${item.format}</td>
        <td class="vm-mono" data-label="Size">${P.formatBytes(item.size)}</td>
        <td class="vm-mono" data-label="Duration">${formatDur(item.duration)}</td>
        <td data-label="Audio">${item.audioInfo}</td>
        <td class="vm-mono" data-label="Output">MP3 (${item.outBitrate || bitrateSel.value})</td>
        <td data-label="Status">
          <span class="vm-status-pill ${item.status}">${statusLabel}</span>
          ${progressBar}${errHtml}
        </td>
        <td data-label="">
          <div class="vm-row-btns">
            ${item.status === 'done' ? `<button type="button" class="vm-icon-btn primary" data-act="play">Play</button><button type="button" class="vm-icon-btn" data-act="download">MP3</button>` : ''}
            ${item.status === 'error' ? `<button type="button" class="vm-icon-btn" data-act="retry" ${isRunning ? 'disabled' : ''}>Retry</button>` : ''}
            <button type="button" class="vm-icon-btn danger" data-act="remove" ${isRunning && item.status === 'converting' ? 'disabled' : ''}>Remove</button>
          </div>
        </td>
      </tr>`;
  }).join('');

  renderOutputPanel();
}

// ============================================================================
// FFMPEG.WASM LAZY INITIALIZATION & MP3 ENCODING
// ============================================================================
async function ensureFfmpegLoaded(onStatus) {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;
  if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') {
    throw new Error('Your browser does not support WebAssembly Web Workers needed for local MP3 conversion.');
  }

  onStatus('Loading audio engine…', 0, true);
  const { FFmpeg } = await import('/assets/vendor/ffmpeg/index.js');

  if (!cachedWasmUrl) {
    let lastErr = null;
    for (const url of WASM_SOURCES_ST) {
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
            if (total > 0) onStatus(`Loading audio engine (${P.formatBytes(loaded)} / ${P.formatBytes(total)})…`, Math.min(99, Math.round((loaded / total) * 100)), false);
          }
          cachedWasmUrl = URL.createObjectURL(new Blob(chunks, { type: 'application/wasm' }));
        } else {
          cachedWasmUrl = URL.createObjectURL(new Blob([await resp.arrayBuffer()], { type: 'application/wasm' }));
        }
        break;
      } catch (e) {
        if (e && e.message === 'CANCELLED') throw e;
        lastErr = e;
      }
    }
    if (!cachedWasmUrl) throw new Error(`FFmpeg initialization failed (${lastErr ? lastErr.message : 'network error'}).`);
  }

  const ff = new FFmpeg();
  await ff.load({
    classWorkerURL: '/assets/vendor/ffmpeg/worker.js',
    coreURL: '/assets/vendor/ffmpeg/ffmpeg-core.js',
    wasmURL: cachedWasmUrl
  });
  ffmpegInstance = ff;
  return ff;
}

function setGlobalProgress(status, pct, indet, leftText, rightText) {
  globalProgress.hidden = false;
  gpStatus.textContent = status;
  if (leftText !== undefined) gpLeft.textContent = leftText;
  if (rightText !== undefined) gpRight.textContent = rightText;
  if (indet) {
    gpPct.textContent = 'Working…';
    gpFill.classList.add('indet');
    gpFill.style.width = '';
  } else {
    const c = Math.max(0, Math.min(100, Math.round(pct)));
    gpPct.textContent = `${c}%`;
    gpFill.classList.remove('indet');
    gpFill.style.width = `${c}%`;
  }
}

async function decodeWaveformPeaks(blob) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    const actx = new AudioCtx();
    try {
      const buf = await actx.decodeAudioData(await blob.arrayBuffer());
      const ch = buf.getChannelData(0);
      const bars = 96;
      const step = Math.max(1, Math.floor(ch.length / bars));
      const peaks = new Float32Array(bars);
      let maxVal = 0.01;
      for (let i = 0; i < bars; i++) {
        let peak = 0;
        const start = i * step;
        const end = Math.min(ch.length, start + step);
        for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 40))) {
          const v = Math.abs(ch[j]);
          if (v > peak) peak = v;
        }
        peaks[i] = peak;
        if (peak > maxVal) maxVal = peak;
      }
      for (let i = 0; i < bars; i++) peaks[i] = peaks[i] / maxVal;
      return { peaks, duration: buf.duration };
    } finally {
      try { await actx.close(); } catch {}
    }
  } catch {
    return null;
  }
}

async function convertSingleItem(item, settings) {
  item.status = 'converting';
  item.progress = 0;
  item.error = '';
  renderQueue();

  const { bitrate, sampleRate, channels } = settings;
  const inName = `in_${item.id}.${item.ext || 'mp4'}`;
  const outName = `out_${item.id}.mp3`;
  const logs = [];
  let ff = null;

  try {
    setGlobalProgress('Preparing video…', 0, true, `File: ${item.name}`, `Bitrate: ${bitrate.replace('k', ' kbps')}`);
    ff = await ensureFfmpegLoaded((msg, pct, indet) => setGlobalProgress(msg, pct, indet));
    if (cancelRequested) throw new Error('CANCELLED');

    setGlobalProgress('Extracting audio…', 0, true);
    await ff.writeFile(inName, new Uint8Array(await item.file.arrayBuffer()));
    if (cancelRequested) throw new Error('CANCELLED');

    let lastActivity = Date.now();
    let stalled = false;
    let lastPct = 0;

    const onLog = ({ message }) => {
      if (!message) return;
      lastActivity = Date.now();
      logs.push(message);
      if (logs.length > 50) logs.shift();
      const curSec = parseFfmpegTime(message);
      if (curSec !== null && item.duration > 0) {
        const pct = Math.min(99, Math.round((curSec / item.duration) * 100));
        if (pct > lastPct) {
          lastPct = pct;
          item.progress = pct;
          setGlobalProgress('Encoding MP3…', pct, false);
          renderQueue();
        }
      }
    };
    ff.on('log', onLog);

    const watchdog = setInterval(() => {
      if (Date.now() - lastActivity > 45000) {
        stalled = true;
        clearInterval(watchdog);
        try { ff.terminate(); } catch {}
        ffmpegInstance = null;
      }
    }, 2000);

    const args = ['-y', '-i', inName, '-vn', '-sn', '-dn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-b:a', bitrate];
    if (sampleRate !== 'original') args.push('-ar', sampleRate);
    if (channels !== 'auto') args.push('-ac', channels);
    args.push(outName);

    let rc;
    try {
      setGlobalProgress('Encoding MP3…', 0, true);
      rc = await ff.exec(args);
    } finally {
      clearInterval(watchdog);
      try { ff.off('log', onLog); } catch {}
    }

    if (cancelRequested) throw new Error('CANCELLED');
    if (stalled) throw new Error('Conversion stalled. Try a smaller file or reload the page.');

    if (rc !== 0) {
      const joined = logs.join(' ');
      if (/Stream map '0:a:0' matches no streams|does not contain any stream/i.test(joined)) {
        item.audioInfo = 'No audio track';
        throw new Error('No audio track found in this video.');
      }
      throw new Error('Could not decode or encode audio from this file.');
    }

    setGlobalProgress('Finalizing audio…', 99, false);
    const outBytes = await ff.readFile(outName);
    const blob = new Blob([outBytes.buffer], { type: 'audio/mpeg' });
    if (!blob || blob.size < 256) throw new Error('MP3 encoding produced an empty file.');

    revokeItemUrl(item);
    item.outBlob = blob;
    item.outUrl = URL.createObjectURL(blob);
    item.outBitrate = bitrate.replace('k', ' kbps');
    item.outSampleRate = sampleRate === 'original' ? 'Original' : `${(parseInt(sampleRate, 10) / 1000).toFixed(1)} kHz`;
    item.outChannels = channels === '1' ? 'Mono' : (channels === '2' ? 'Stereo' : 'Auto');
    item.audioInfo = 'Extracted';

    const decoded = await decodeWaveformPeaks(blob);
    if (decoded) {
      item.waveformPeaks = decoded.peaks;
      if (decoded.duration > 0) item.duration = decoded.duration;
    }

    item.status = 'done';
    item.progress = 100;
    setGlobalProgress('Conversion completed!', 100, false);
  } catch (err) {
    if (cancelRequested || (err && err.message === 'CANCELLED')) {
      item.status = 'ready';
      item.progress = 0;
      item.error = '';
    } else {
      const msg = (err && err.message) ? err.message : 'MP3 conversion failed.';
      item.status = 'error';
      item.progress = 0;
      item.error = /memory|oom|allocation/i.test(msg) ? 'Browser ran out of memory. Try a smaller file.' : msg;
    }
  } finally {
    if (ff && ff.loaded && !cancelRequested) {
      try { await ff.deleteFile(inName); } catch {}
      try { await ff.deleteFile(outName); } catch {}
    }
    renderQueue();
  }
}

async function runBatch(itemsToRun) {
  if (isRunning || !itemsToRun.length) return;
  isRunning = true;
  cancelRequested = false;
  cancelBtn.hidden = false;
  [bitrateSel, sampleRateSel, channelsSel, outputNameIn, addMoreBtn].forEach(el => { if (el) el.disabled = true; });
  renderQueue();

  const settings = {
    bitrate: bitrateSel.value || '192k',
    sampleRate: sampleRateSel.value || '44100',
    channels: channelsSel.value || 'auto'
  };

  let succeeded = 0;
  for (const item of itemsToRun) {
    if (cancelRequested) break;
    await convertSingleItem(item, settings);
    if (item.status === 'done') {
      succeeded++;
      if (!playingId) loadAudioPreview(item.id);
    }
  }

  isRunning = false;
  cancelBtn.hidden = true;
  [bitrateSel, sampleRateSel, channelsSel, addMoreBtn].forEach(el => { if (el) el.disabled = false; });
  syncSelectedFilenameInput();
  renderQueue();

  if (cancelRequested) {
    globalProgress.hidden = true;
    P.toast('Conversion cancelled.', { type: 'warn' });
  } else if (succeeded > 0) {
    P.toast(`Converted ${succeeded} video${succeeded === 1 ? '' : 's'} to MP3!`, { type: 'success' });
    outputPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else {
    globalProgress.hidden = true;
  }
  cancelRequested = false;
}

// ============================================================================
// REAL WAVEFORM AUDIO PREVIEW PLAYER
// ============================================================================
function drawWaveform(peaks, progressRatio = 0) {
  const rect = waveformWrap.getBoundingClientRect();
  const w = Math.max(240, Math.round(rect.width || 600));
  const h = 68;
  waveformCanvas.width = w;
  waveformCanvas.height = h;
  const ctx = waveformCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const count = peaks ? peaks.length : 80;
  const gap = 2;
  const barW = Math.max(2, (w - gap * (count - 1)) / count);

  for (let i = 0; i < count; i++) {
    const amp = peaks ? Math.max(0.08, peaks[i]) : 0.25;
    const barH = Math.max(4, Math.round(amp * (h - 14)));
    const x = i * (barW + gap);
    const y = (h - barH) / 2;
    const played = (i / count) <= progressRatio;
    ctx.fillStyle = played ? '#f97316' : 'rgba(255, 255, 255, 0.24)';
    ctx.fillRect(x, y, barW, barH);
  }
}

function loadAudioPreview(id) {
  const item = queue.find(q => q.id === id && q.status === 'done' && q.outUrl);
  if (!item) return;
  playingId = item.id;
  audioEl.pause();
  audioEl.src = item.outUrl;
  audioEl.load();
  playerNameEl.textContent = item.outName;
  playerSpecsEl.textContent = `${P.formatBytes(item.outBlob.size)} · ${item.outBitrate} · ${item.outSampleRate} · ${item.outChannels}`;
  timeLabelEl.textContent = `00:00 / ${formatDur(item.duration)}`;
  audioSeek.value = '0';
  playPauseBtn.textContent = 'Play';
  drawWaveform(item.waveformPeaks, 0);
  renderDoneList();
}

function renderOutputPanel() {
  const doneItems = queue.filter(q => q.status === 'done' && q.outBlob);
  if (!doneItems.length) {
    outputPanel.hidden = true;
    return;
  }
  outputPanel.hidden = false;
  downloadZipBtn.hidden = doneItems.length < 2;

  if (!doneItems.some(d => d.id === playingId)) {
    loadAudioPreview(doneItems[0].id);
  } else {
    renderDoneList();
  }
}

function renderDoneList() {
  const doneItems = queue.filter(q => q.status === 'done' && q.outBlob);
  doneListEl.innerHTML = doneItems.map(item => `
    <div class="vm-done-item${item.id === playingId ? ' playing' : ''}" data-done-id="${item.id}">
      <div>
        <strong style="font-size:0.86rem; color:var(--text);">${item.outName.replace(/</g, '&lt;')}</strong>
        <div class="vm-mono" style="color:var(--text-3); margin-top:2px;">${P.formatBytes(item.outBlob.size)} · ${formatDur(item.duration)} · ${item.outBitrate} · ${item.outSampleRate}</div>
      </div>
      <div style="display:flex; gap:6px;">
        <button type="button" class="btn btn-sm btn-ghost" data-done-act="preview">Preview</button>
        <button type="button" class="btn btn-sm btn-primary" data-done-act="dl">Download MP3</button>
      </div>
    </div>`).join('');
}

// ============================================================================
// ZERO-DEPENDENCY IN-BROWSER ZIP BUILDER (CRC-32 + Store)
// ============================================================================
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function buildZipBlob(files) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const usedNames = new Set();

  for (const f of files) {
    let fname = f.name;
    let dup = 2;
    while (usedNames.has(fname.toLowerCase())) {
      fname = f.name.replace(/\.mp3$/i, `-${dup++}.mp3`);
    }
    usedNames.add(fname.toLowerCase());

    const nameBytes = enc.encode(fname);
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const crc = crc32(data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true);      // Store (MP3 is already compressed)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
}

// ============================================================================
// WIRE EVENTS
// ============================================================================
P.wireDropzone(dropzone, fileInput, files => addFiles(files));
browseBtn?.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
addMoreBtn?.addEventListener('click', () => { if (!isRunning) fileInput.click(); });
convertMoreBtn?.addEventListener('click', () => { if (!isRunning) fileInput.click(); });

outputNameIn?.addEventListener('input', () => {
  const sel = queue.find(q => q.id === selectedId);
  if (!sel) return;
  sel.outName = sanitizeMp3Name(outputNameIn.value, P.baseName(sel.name));
  renderQueue();
});

queueBody.addEventListener('click', e => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const id = tr.dataset.id;
  const item = queue.find(q => q.id === id);
  if (!item) return;

  const btn = e.target.closest('[data-act]');
  if (!btn) {
    selectedId = id;
    syncSelectedFilenameInput();
    renderQueue();
    return;
  }
  const act = btn.dataset.act;
  if (act === 'play') {
    loadAudioPreview(id);
    audioEl.play().catch(() => {});
  } else if (act === 'download' && item.outBlob) {
    P.downloadBlob(item.outBlob, item.outName);
  } else if (act === 'retry' && !isRunning) {
    runBatch([item]);
  } else if (act === 'remove') {
    if (isRunning && item.status === 'converting') return;
    revokeItemUrl(item);
    queue = queue.filter(q => q.id !== id);
    if (selectedId === id) selectedId = queue[0] ? queue[0].id : null;
    if (playingId === id) { audioEl.pause(); playingId = null; }
    if (!queue.length) {
      workspace.classList.remove('active');
      outputPanel.hidden = true;
      globalProgress.hidden = true;
      dropzone.hidden = false;
    }
    syncSelectedFilenameInput();
    renderQueue();
  }
});

doneListEl.addEventListener('click', e => {
  const row = e.target.closest('[data-done-id]');
  if (!row) return;
  const item = queue.find(q => q.id === row.dataset.doneId);
  if (!item || !item.outBlob) return;
  const btn = e.target.closest('[data-done-act]');
  if (!btn) return;
  if (btn.dataset.doneAct === 'preview') {
    loadAudioPreview(item.id);
    audioEl.play().catch(() => {});
  } else if (btn.dataset.doneAct === 'dl') {
    P.downloadBlob(item.outBlob, item.outName);
  }
});

convertAllBtn?.addEventListener('click', () => {
  const targets = queue.filter(q => q.status === 'ready' || q.status === 'error');
  runBatch(targets);
});
convertSelBtn?.addEventListener('click', () => {
  const sel = queue.find(q => q.id === selectedId);
  if (sel && sel.status !== 'done') runBatch([sel]);
});
retryFailedBtn?.addEventListener('click', () => {
  const failed = queue.filter(q => q.status === 'error');
  runBatch(failed);
});
cancelBtn?.addEventListener('click', () => {
  if (!isRunning) return;
  cancelRequested = true;
  if (ffmpegInstance) { try { ffmpegInstance.terminate(); } catch {} ffmpegInstance = null; }
});
clearDoneBtn?.addEventListener('click', () => {
  if (isRunning) return;
  queue.filter(q => q.status === 'done').forEach(revokeItemUrl);
  queue = queue.filter(q => q.status !== 'done');
  playingId = null;
  audioEl.pause();
  if (!queue.length) {
    workspace.classList.remove('active');
    outputPanel.hidden = true;
    globalProgress.hidden = true;
    dropzone.hidden = false;
  }
  syncSelectedFilenameInput();
  renderQueue();
});
clearAllBtn?.addEventListener('click', () => {
  if (isRunning && !window.confirm('Conversion is currently running. Stop and clear the entire queue?')) return;
  if (isRunning) {
    cancelRequested = true;
    if (ffmpegInstance) { try { ffmpegInstance.terminate(); } catch {} ffmpegInstance = null; }
  }
  queue.forEach(revokeItemUrl);
  queue = [];
  selectedId = null;
  playingId = null;
  audioEl.pause();
  audioEl.removeAttribute('src');
  workspace.classList.remove('active');
  outputPanel.hidden = true;
  globalProgress.hidden = true;
  dropzone.hidden = false;
  showAlert(errorBanner, '');
  showAlert(warnBanner, '');
  renderQueue();
});

// Audio player controls
playPauseBtn?.addEventListener('click', () => {
  if (!audioEl.src) return;
  if (audioEl.paused) audioEl.play().catch(() => {});
  else audioEl.pause();
});
audioEl.addEventListener('play', () => { playPauseBtn.textContent = 'Pause'; });
audioEl.addEventListener('pause', () => { playPauseBtn.textContent = 'Play'; });
audioEl.addEventListener('timeupdate', () => {
  const dur = audioEl.duration || 0;
  const cur = audioEl.currentTime || 0;
  const ratio = dur > 0 ? cur / dur : 0;
  audioSeek.value = String(ratio * 100);
  timeLabelEl.textContent = `${formatDur(cur)} / ${formatDur(dur)}`;
  const item = queue.find(q => q.id === playingId);
  if (item) drawWaveform(item.waveformPeaks, ratio);
});
audioSeek?.addEventListener('input', () => {
  const dur = audioEl.duration || 0;
  if (dur > 0) audioEl.currentTime = (parseFloat(audioSeek.value) / 100) * dur;
});
waveformWrap?.addEventListener('click', e => {
  const dur = audioEl.duration || 0;
  if (!dur) return;
  const rect = waveformWrap.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  audioEl.currentTime = ratio * dur;
});
audioVol?.addEventListener('input', () => { audioEl.volume = parseFloat(audioVol.value); });

downloadCurBtn?.addEventListener('click', () => {
  const item = queue.find(q => q.id === playingId && q.outBlob);
  if (item) P.downloadBlob(item.outBlob, item.outName);
});
downloadZipBtn?.addEventListener('click', async () => {
  const doneItems = queue.filter(q => q.status === 'done' && q.outBlob);
  if (!doneItems.length) return;
  downloadZipBtn.disabled = true;
  try {
    const zipBlob = await buildZipBlob(doneItems.map(i => ({ name: i.outName, blob: i.outBlob })));
    P.downloadBlob(zipBlob, 'pixnivo-converted-mp3s.zip');
    P.toast(`Downloaded ZIP with ${doneItems.length} MP3 files (${P.formatBytes(zipBlob.size)})`, { type: 'success' });
  } finally {
    downloadZipBtn.disabled = false;
  }
});

window.addEventListener('beforeunload', () => {
  queue.forEach(revokeItemUrl);
  if (cachedWasmUrl) { try { URL.revokeObjectURL(cachedWasmUrl); } catch {} }
});
