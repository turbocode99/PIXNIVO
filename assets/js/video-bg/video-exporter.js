/**
 * PIXNIVO Video Background Remover — Client-Side Video Exporter
 *
 * - Strictly detects real browser codec & alpha-channel WebM recording support (Chromium VP9 alpha).
 *   Never claims transparency when the browser cannot encode alpha.
 * - Preserves original audio silently during export via Web Audio API (AudioContext -> MediaStreamDestination)
 *   so exported videos keep their audio track without blasting speakers during processing.
 * - Uses requestVideoFrameCallback where available for crisp frame scheduling, real progress %,
 *   elapsed/ETA reporting, AbortController cancellation, and full stream cleanup.
 */

// WeakMap caches one Web Audio pipeline per <video> element so repeated exports never throw
const audioPipelines = new WeakMap();

export function detectRecordingCapabilities() {
  if (typeof MediaRecorder === 'undefined') {
    return { supported: false, alphaWebm: false, mimeType: '', label: 'Unsupported' };
  }
  const vp9Opus = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : '';
  const vp9 = vp9Opus || (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : '');
  const vp8Opus = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : '';
  const vp8 = vp8Opus || (MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : '');
  const generic = MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';

  const ua = navigator.userAgent || '';
  const isFirefox = /Firefox/i.test(ua);
  const isSafari = /^((?!chrome|android).)*safari/i.test(ua);
  const isChromium = !isFirefox && !isSafari && (/Chrome|Edg|OPR|Brave|Chromium/i.test(ua) || Boolean(window.chrome));

  // Only Chromium-based browsers reliably encode alpha channel in MediaRecorder VP9 WebM
  const alphaWebm = Boolean(vp9) && isChromium;
  const mimeType = vp9 || vp8 || generic;

  return {
    supported: Boolean(mimeType),
    alphaWebm,
    mimeType,
    label: vp9 ? 'WebM (VP9)' : (vp8 ? 'WebM (VP8)' : 'WebM')
  };
}

function getOrCreateAudioPipeline(videoEl) {
  let pipe = audioPipelines.get(videoEl);
  if (pipe) return pipe;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(videoEl);
    const dest = ctx.createMediaStreamDestination();
    source.connect(dest); // Routed to recorder ONLY (not speakers) during export
    pipe = { ctx, source, dest };
    audioPipelines.set(videoEl, pipe);
    return pipe;
  } catch {
    return null;
  }
}

function detectSourceHasAudio(videoEl) {
  if (typeof videoEl.mozHasAudio === 'boolean') return videoEl.mozHasAudio;
  if (typeof videoEl.webkitAudioDecodedByteCount === 'number' && videoEl.webkitAudioDecodedByteCount > 0) return true;
  if (videoEl.audioTracks && videoEl.audioTracks.length > 0) return true;
  // Also check captureStream if available
  try {
    const fn = videoEl.captureStream || videoEl.mozCaptureStream;
    if (typeof fn === 'function') {
      const s = fn.call(videoEl);
      const count = s.getAudioTracks().length;
      s.getTracks().forEach(t => { try { t.stop(); } catch {} });
      if (count > 0) return true;
    }
  } catch {}
  return false;
}

/**
 * Exports a video file through the segmentation + compositor pipeline into a downloadable WebM Blob.
 */
export async function exportProcessedVideo({
  videoEl,
  outputCanvas,
  engine,
  compositor,
  getOptions,
  signal,
  onProgress
}) {
  const caps = detectRecordingCapabilities();
  if (!caps.supported) {
    throw new Error('Your browser does not support MediaRecorder WebM video export. Try Chrome, Edge, or Firefox.');
  }
  if (!outputCanvas.captureStream) {
    throw new Error('Your browser does not support HTMLCanvasElement.captureStream() for local video export.');
  }

  const duration = isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 0;
  if (!duration) throw new Error('Could not read video duration for export.');

  // Pause, reset temporal smoother & rewind cleanly
  videoEl.pause();
  compositor.resetTemporalState();
  videoEl.currentTime = 0;
  await new Promise(resolve => {
    const onSeeked = () => { videoEl.removeEventListener('seeked', onSeeked); resolve(); };
    videoEl.addEventListener('seeked', onSeeked, { once: true });
    setTimeout(resolve, 400);
  });

  const canvasStream = outputCanvas.captureStream(30);
  const combinedTracks = [...canvasStream.getVideoTracks()];

  // Preserve original audio silently via Web Audio API destination (never muted!)
  let hasAudio = false;
  let audioCtx = null;
  const audioPipe = getOrCreateAudioPipeline(videoEl);
  if (audioPipe) {
    audioCtx = audioPipe.ctx;
    if (audioCtx.state === 'suspended') {
      try { await audioCtx.resume(); } catch {}
    }
    const aTracks = audioPipe.dest.stream.getAudioTracks();
    if (aTracks.length > 0) {
      combinedTracks.push(aTracks[0]);
      hasAudio = detectSourceHasAudio(videoEl);
    }
  }

  const outStream = new MediaStream(combinedTracks);
  const chunks = [];
  const recorder = new MediaRecorder(outStream, {
    mimeType: caps.mimeType,
    videoBitsPerSecond: 4_500_000
  });

  recorder.ondataavailable = ev => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let rafId = 0;
  let vfcId = 0;
  const startWall = performance.now();
  const useVfc = typeof videoEl.requestVideoFrameCallback === 'function';

  const cleanupStreams = () => {
    cancelAnimationFrame(rafId);
    if (useVfc && vfcId && typeof videoEl.cancelVideoFrameCallback === 'function') {
      try { videoEl.cancelVideoFrameCallback(vfcId); } catch {}
    }
    videoEl.pause();
    videoEl.muted = true; // Restore muted preview state
    canvasStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
  };

  return await new Promise((resolve, reject) => {
    let finished = false;

    const abortHandler = () => {
      if (finished) return;
      finished = true;
      cleanupStreams();
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch {}
      reject(new Error('CANCELLED'));
    };

    if (signal) {
      if (signal.aborted) return abortHandler();
      signal.addEventListener('abort', abortHandler, { once: true });
    }

    recorder.onerror = ev => {
      if (finished) return;
      finished = true;
      cleanupStreams();
      reject(new Error((ev.error && ev.error.message) || 'Video recording failed.'));
    };

    recorder.onstop = () => {
      if (finished) return;
      finished = true;
      if (signal) signal.removeEventListener('abort', abortHandler);
      const finalHasAudio = hasAudio || detectSourceHasAudio(videoEl);
      cleanupStreams();
      const blob = new Blob(chunks, { type: caps.mimeType || 'video/webm' });
      if (!blob.size) return reject(new Error('Export produced an empty video file.'));
      resolve({
        blob,
        mimeType: caps.mimeType || 'video/webm',
        codecLabel: caps.label,
        alphaSupported: caps.alphaWebm,
        hasAudio: finalHasAudio
      });
    };

    const stepFrame = now => {
      if (finished) return;
      if (videoEl.readyState >= 2) {
        const seg = engine.segmentVideoFrame(videoEl, now);
        compositor.renderFrame(videoEl, seg, { ...getOptions(), splitCompare: false });
      }
      const cur = videoEl.currentTime || 0;
      const pct = Math.min(99, Math.round((cur / duration) * 100));
      const elapsedSec = (performance.now() - startWall) / 1000;
      const etaSec = pct > 3 ? Math.max(0, Math.round((elapsedSec / (pct / 100)) - elapsedSec)) : null;
      onProgress({ pct, elapsedSec, etaSec });

      if (videoEl.ended || cur >= duration - 0.04) {
        try { if (recorder.state !== 'inactive') recorder.stop(); } catch {}
        return;
      }

      if (useVfc) {
        vfcId = videoEl.requestVideoFrameCallback(ts => stepFrame(ts));
      } else {
        rafId = requestAnimationFrame(stepFrame);
      }
    };

    videoEl.onended = () => {
      if (!finished && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch {}
      }
    };

    recorder.start(250);
    // Keep unmuted when Web Audio pipeline captures silently; mute only if no Web Audio available
    videoEl.muted = !audioPipe;
    videoEl.volume = 1;
    videoEl.play()
      .then(() => {
        if (useVfc) vfcId = videoEl.requestVideoFrameCallback(ts => stepFrame(ts));
        else rafId = requestAnimationFrame(stepFrame);
      })
      .catch(err => {
        if (finished) return;
        finished = true;
        cleanupStreams();
        reject(new Error(`Could not play video for frame export: ${err.message}`));
      });
  });
}
