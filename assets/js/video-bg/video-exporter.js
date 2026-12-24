/**
 * PIXNIVO Video Background Remover — Client-Side Video Exporter
 *
 * Encodes the composited HTML5 Canvas stream into WebM (VP9 with alpha when transparent
 * mode is selected and supported by browser, VP8/WebM fallback otherwise) via MediaRecorder,
 * with audio passthrough where supported, real-time progress %, elapsed/ETA, and AbortController cancel.
 */

export function detectRecordingCapabilities() {
  if (typeof MediaRecorder === 'undefined') {
    return { supported: false, alphaWebm: false, mimeType: '' };
  }
  const vp9 = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
    ? 'video/webm;codecs=vp9,opus'
    : (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : '');
  const vp8 = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : (MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : '');
  const generic = MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '';

  const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent || '');
  const alphaWebm = Boolean(vp9) && !isSafari;

  return {
    supported: Boolean(vp9 || vp8 || generic),
    alphaWebm,
    mimeType: vp9 || vp8 || generic
  };
}

/**
 * Exports a video file through the segmentation + compositor pipeline into a downloadable Blob.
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

  // Pause & rewind source video cleanly
  videoEl.pause();
  videoEl.currentTime = 0;
  await new Promise(resolve => {
    const onSeeked = () => { videoEl.removeEventListener('seeked', onSeeked); resolve(); };
    videoEl.addEventListener('seeked', onSeeked, { once: true });
    setTimeout(resolve, 400);
  });

  const canvasStream = outputCanvas.captureStream(30);
  const combinedTracks = [...canvasStream.getVideoTracks()];

  // Attempt to pass through original audio tracks when browser supports video.captureStream()
  let audioStream = null;
  try {
    const captureFn = videoEl.captureStream || videoEl.mozCaptureStream;
    if (typeof captureFn === 'function') {
      audioStream = captureFn.call(videoEl);
      audioStream.getAudioTracks().forEach(t => combinedTracks.push(t));
    }
  } catch { /* Silent video or unsupported audio capture */ }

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
  const startWall = performance.now();

  const cleanupStreams = () => {
    cancelAnimationFrame(rafId);
    videoEl.pause();
    canvasStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
    if (audioStream) audioStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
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
      cleanupStreams();
      const blob = new Blob(chunks, { type: caps.mimeType || 'video/webm' });
      if (!blob.size) return reject(new Error('Export produced an empty video file.'));
      resolve({ blob, mimeType: caps.mimeType || 'video/webm', alphaSupported: caps.alphaWebm });
    };

    const renderLoop = now => {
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
      rafId = requestAnimationFrame(renderLoop);
    };

    videoEl.onended = () => {
      if (!finished && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch {}
      }
    };

    recorder.start(250);
    videoEl.muted = true;
    videoEl.play()
      .then(() => { rafId = requestAnimationFrame(renderLoop); })
      .catch(err => {
        if (finished) return;
        finished = true;
        cleanupStreams();
        reject(new Error(`Could not play video for frame export: ${err.message}`));
      });
  });
}
