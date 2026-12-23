/**
 * PIXNIVO Hardware-Accelerated WebCodecs MP4 Compressor
 *
 * Uses the browser's native WebCodecs API (VideoDecoder + VideoEncoder with
 * hardwareAcceleration: 'prefer-hardware'), MP4Box.js (BSD-3-Clause) for demuxing,
 * and mp4-muxer (MIT) for fast-start MP4 muxing.
 *
 * - 100% local in-browser processing (zero server uploads, zero 32MB WASM download).
 * - Copies AAC audio samples byte-for-byte with original microsecond timestamps for
 *   exact audio-video synchronization (or strips audio when 'none' is selected).
 * - Automatically throws FALLBACK_TO_FFMPEG if container/codec isn't supported so
 *   video-compressor.js falls back seamlessly to FFmpeg.wasm.
 */

let _mp4boxPromise = null;
let _muxerMod = null;

function loadMp4Box() {
  if (window.MP4Box) return Promise.resolve(window.MP4Box);
  if (!_mp4boxPromise) {
    _mp4boxPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/assets/vendor/webcodecs/mp4box.all.min.js';
      s.async = true;
      s.onload = () => (window.MP4Box ? resolve(window.MP4Box) : reject(new Error('MP4Box failed to initialize')));
      s.onerror = () => reject(new Error('Failed to load MP4Box demuxer'));
      document.head.appendChild(s);
    });
  }
  return _mp4boxPromise;
}

async function loadMp4Muxer() {
  if (!_muxerMod) {
    _muxerMod = await import('/assets/vendor/webcodecs/mp4-muxer.mjs');
  }
  return _muxerMod;
}

export function isWebCodecsAvailable() {
  return (
    typeof window !== 'undefined' &&
    typeof window.VideoDecoder === 'function' &&
    typeof window.VideoEncoder === 'function' &&
    typeof window.EncodedVideoChunk === 'function' &&
    typeof window.VideoFrame === 'function'
  );
}

/**
 * Extract codec-specific description bytes (avcC / hvcC / vpcC / av1C) from an MP4Box track.
 */
function extractVideoDescription(MP4Box, mp4boxfile, trackId) {
  const trak = mp4boxfile.getTrackById(trackId);
  if (!trak || !trak.mdia || !trak.mdia.minf || !trak.mdia.minf.stbl || !trak.mdia.minf.stbl.stsd) {
    return undefined;
  }
  const DS = MP4Box.DataStream || window.DataStream;
  if (!DS) return undefined;
  for (const entry of trak.mdia.minf.stbl.stsd.entries) {
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    if (box) {
      const stream = new DS(undefined, 0, DS.BIG_ENDIAN);
      box.write(stream);
      return new Uint8Array(stream.buffer, 8);
    }
  }
  return undefined;
}

/**
 * Extract AAC AudioSpecificConfig (esds) bytes from an MP4Box audio track.
 */
function extractAudioDescription(mp4boxfile, trackId) {
  const trak = mp4boxfile.getTrackById(trackId);
  if (!trak || !trak.mdia || !trak.mdia.minf || !trak.mdia.minf.stbl || !trak.mdia.minf.stbl.stsd) {
    return undefined;
  }
  for (const entry of trak.mdia.minf.stbl.stsd.entries) {
    const esds = entry.esds;
    if (esds && esds.esd && esds.esd.descs) {
      for (const d of esds.esd.descs) {
        if (d.descs && d.descs.length && d.descs[0].data) {
          return new Uint8Array(d.descs[0].data);
        }
      }
    }
  }
  return undefined;
}

/**
 * Compute target video bitrate (bps) from preset/CRF, output resolution, FPS, and source bitrate.
 * Always targets genuine, crisp visual compression without turning the video into mush.
 */
function computeTargetBitrate({ outW, outH, targetFps, crf, presetKey, srcVideoBps }) {
  const pixels = outW * outH;
  const fps = Math.max(15, Math.min(60, targetFps || 30));

  // Bits-per-pixel-per-frame factor mapped cleanly from CRF (18..42)
  // CRF 22 ~ 0.14 bpp, CRF 28 ~ 0.075 bpp, CRF 32 ~ 0.048 bpp, CRF 35 ~ 0.032 bpp
  let bpp;
  if (crf <= 22) bpp = 0.14;
  else if (crf <= 26) bpp = 0.095;
  else if (crf <= 29) bpp = 0.072;
  else if (crf <= 32) bpp = 0.048;
  else if (crf <= 36) bpp = 0.030;
  else bpp = 0.022;

  let target = Math.round(pixels * fps * bpp);

  // Respect source bitrate so we don't inflate an already-efficient video
  if (srcVideoBps > 0) {
    const capRatio =
      presetKey === 'high' ? 0.80 :
      presetKey === 'recommended' ? 0.55 :
      presetKey === 'max' ? 0.38 :
      presetKey === 'small' ? 0.25 : 0.75;
    target = Math.min(target, Math.round(srcVideoBps * capRatio));
  }

  return Math.max(250_000, Math.min(20_000_000, target));
}

/**
 * Select the best supported H.264 (AVC) VideoEncoder config for the target dimensions & bitrate.
 */
async function pickBestH264EncoderConfig(width, height, bitrate, framerate) {
  const maxDim = Math.max(width, height);
  const fps = Math.max(1, Math.min(60, Math.round(framerate || 30)));
  // Include Main & Baseline profiles favored by Android MediaCodec & iOS VideoToolbox
  const codecs = maxDim > 1920
    ? ['avc1.640033', 'avc1.4d0033', 'avc1.420033']
    : ['avc1.4d002a', 'avc1.64002a', 'avc1.42002a', 'avc1.4d0028', 'avc1.420028', 'avc1.42e01f', 'avc1.42001f'];

  // First try hardware-preferred minimal config (Android/iOS MediaCodec often rejects latencyMode/bitrateMode)
  const variants = [
    hw => ({ codec: null, width, height, bitrate, framerate: fps, hardwareAcceleration: hw, avc: { format: 'avc' } }),
    hw => ({ codec: null, width, height, bitrate, framerate: fps, hardwareAcceleration: hw }),
    () => ({ codec: null, width, height, bitrate, framerate: fps })
  ];

  for (const hw of ['prefer-hardware', 'no-preference']) {
    for (const makeCfg of variants) {
      for (const codec of codecs) {
        const cfg = { ...makeCfg(hw), codec };
        try {
          const sup = await VideoEncoder.isConfigSupported(cfg);
          if (sup && sup.supported) {
            return { config: sup.config || cfg, hwMode: hw };
          }
        } catch {}
      }
    }
  }
  return null;
}

/**
 * Compress an MP4/MOV/M4V File using WebCodecs hardware-accelerated GPU encode/decode.
 */
export async function compressWithWebCodecs(file, opts) {
  const {
    presetKey = 'recommended',
    crf = 28,
    resolution = 'original',
    fps = 'original',
    audioMode = 'keep',
    onStatus = () => {},
    isCancelled = () => false
  } = opts || {};

  if (!isWebCodecsAvailable()) {
    throw new Error('FALLBACK_TO_FFMPEG');
  }

  const tInit0 = performance.now();
  onStatus('Initializing hardware video encoder…', 2, false);
  const [MP4Box, muxerMod] = await Promise.all([loadMp4Box(), loadMp4Muxer()]);
  if (isCancelled()) throw new Error('CANCELLED');
  const initMs = Math.round(performance.now() - tInit0);

  // 1. Demux MP4 in streaming chunks via MP4Box
  onStatus('Analyzing MP4 tracks…', 5, false);
  const mp4boxfile = MP4Box.createFile();
  let videoTrack = null;
  let audioTrack = null;
  const videoSamples = [];
  const audioSamples = [];
  let demuxError = null;

  const readyPromise = new Promise((resolve, reject) => {
    mp4boxfile.onError = err => {
      demuxError = new Error(String(err || 'MP4 demux error'));
      reject(demuxError);
    };
    mp4boxfile.onReady = info => {
      videoTrack = (info.videoTracks && info.videoTracks[0]) || null;
      audioTrack = (info.audioTracks && info.audioTracks[0]) || null;
      if (!videoTrack) {
        reject(new Error('FALLBACK_TO_FFMPEG'));
        return;
      }
      mp4boxfile.setExtractionOptions(videoTrack.id, 'video', { nbSamples: 100000 });
      if (audioTrack && audioMode !== 'none') {
        mp4boxfile.setExtractionOptions(audioTrack.id, 'audio', { nbSamples: 200000 });
      }
      mp4boxfile.start();
      resolve(info);
    };
  });

  mp4boxfile.onSamples = (id, user, samples) => {
    if (user === 'video') {
      for (let i = 0; i < samples.length; i++) videoSamples.push(samples[i]);
    } else if (user === 'audio') {
      for (let i = 0; i < samples.length; i++) audioSamples.push(samples[i]);
    }
  };

  // Stream file in 4 MB chunks into MP4Box
  const CHUNK_SIZE = 4 * 1024 * 1024;
  for (let offset = 0; offset < file.size; offset += CHUNK_SIZE) {
    if (isCancelled()) throw new Error('CANCELLED');
    const sliceBuf = await file.slice(offset, Math.min(offset + CHUNK_SIZE, file.size)).arrayBuffer();
    sliceBuf.fileStart = offset;
    mp4boxfile.appendBuffer(sliceBuf);
  }
  mp4boxfile.flush();

  try {
    await readyPromise;
  } catch {
    throw new Error('FALLBACK_TO_FFMPEG');
  }

  if (demuxError || !videoTrack || videoSamples.length === 0) {
    throw new Error('FALLBACK_TO_FFMPEG');
  }

  // Check audio compatibility for direct byte-exact AAC copy
  const keepAudio = audioTrack && audioMode !== 'none';
  const audioIsAac = keepAudio && /^mp4a\.40/i.test(audioTrack.codec || '');
  if (keepAudio && !audioIsAac) {
    // Non-AAC audio (e.g. PCM/AC3/MP3) -> let FFmpeg.wasm transcode cleanly
    throw new Error('FALLBACK_TO_FFMPEG');
  }

  // 2. Verify VideoDecoder supports source video codec (try prefer-hardware, then no-preference for mobile)
  const srcW = videoTrack.video?.width || videoTrack.track_width;
  const srcH = videoTrack.video?.height || videoTrack.track_height;
  const description = extractVideoDescription(MP4Box, mp4boxfile, videoTrack.id);
  let decoderConfig = null;
  for (const hw of ['prefer-hardware', 'no-preference']) {
    const candidate = {
      codec: videoTrack.codec,
      codedWidth: srcW,
      codedHeight: srcH,
      description,
      hardwareAcceleration: hw
    };
    try {
      const sup = await VideoDecoder.isConfigSupported(candidate);
      if (sup && sup.supported) {
        decoderConfig = sup.config || candidate;
        break;
      }
    } catch {}
  }
  if (!decoderConfig) {
    throw new Error('FALLBACK_TO_FFMPEG');
  }

  // 3. Calculate output dimensions (NEVER upscale; align to multiple of 4 for universal hardware H.264 compatibility)
  let outW = srcW;
  let outH = srcH;
  if (resolution !== 'original') {
    const targetH = parseInt(resolution, 10);
    if (targetH > 0 && srcH > targetH) {
      outH = Math.max(16, Math.round(targetH / 4) * 4);
      outW = Math.max(16, Math.round(((srcW * outH) / srcH) / 4) * 4);
    }
  }
  if (outW % 2 !== 0) outW -= 1;
  if (outH % 2 !== 0) outH -= 1;
  const needsScale = outW !== srcW || outH !== srcH;

  const durationSec = videoTrack.duration && videoTrack.timescale
    ? videoTrack.duration / videoTrack.timescale
    : (videoSamples.length / 30);
  const srcFps = durationSec > 0 ? Math.min(120, Math.max(10, videoSamples.length / durationSec)) : 30;
  const targetFps = fps !== 'original' ? Math.min(srcFps, parseInt(fps, 10) || srcFps) : srcFps;
  const minFrameIntervalUs = fps !== 'original' && targetFps < srcFps * 0.95
    ? Math.round(1_000_000 / targetFps)
    : 0;

  const srcVideoBps = durationSec > 0 ? Math.round((file.size * 8) / durationSec) : 0;
  const targetBitrate = computeTargetBitrate({ outW, outH, targetFps, crf, presetKey, srcVideoBps });

  const encPicked = await pickBestH264EncoderConfig(outW, outH, targetBitrate, targetFps);
  if (!encPicked) {
    throw new Error('FALLBACK_TO_FFMPEG');
  }

  // 4. Configure mp4-muxer (fast-start MP4 with video + optional byte-exact AAC audio)
  const audioDesc = audioIsAac ? extractAudioDescription(mp4boxfile, audioTrack.id) : undefined;
  const muxerOpts = {
    target: new muxerMod.ArrayBufferTarget(),
    video: {
      codec: 'avc',
      width: outW,
      height: outH
    },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset'
  };
  if (audioIsAac) {
    muxerOpts.audio = {
      codec: 'aac',
      numberOfChannels: audioTrack.audio?.channel_count || 2,
      sampleRate: audioTrack.audio?.sample_rate || 44100
    };
  }
  const muxer = new muxerMod.Muxer(muxerOpts);

  // 5. Run Hardware GPU VideoDecoder -> Optional OffscreenCanvas Scale -> Hardware GPU VideoEncoder
  const tEnc0 = performance.now();
  let encodeError = null;
  let rejectOnCodecError = null;
  const codecErrorPromise = new Promise((_, rej) => { rejectOnCodecError = rej; });
  let encodedFrames = 0;
  let decodedFrames = 0;
  let lastKeptTs = null;
  const keyFrameInterval = Math.max(24, Math.round(targetFps * 2));
  const totalSamples = videoSamples.length;

  let scaleCanvas = null;
  let scaleCtx = null;
  if (needsScale) {
    scaleCanvas = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(outW, outH)
      : Object.assign(document.createElement('canvas'), { width: outW, height: outH });
    scaleCtx = scaleCanvas.getContext('2d');
  }

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: e => {
      encodeError = e || new Error('Hardware VideoEncoder error');
      if (rejectOnCodecError) rejectOnCodecError(encodeError);
    }
  });
  encoder.configure(encPicked.config);

  const decoder = new VideoDecoder({
    output: frame => {
      decodedFrames++;
      if (isCancelled() || encodeError) {
        frame.close();
        return;
      }
      const ts = frame.timestamp;
      if (minFrameIntervalUs > 0 && lastKeptTs !== null && (ts - lastKeptTs) < minFrameIntervalUs * 0.85) {
        frame.close();
        return;
      }
      lastKeptTs = ts;

      let outFrame = frame;
      if (needsScale && scaleCtx) {
        scaleCtx.drawImage(frame, 0, 0, outW, outH);
        outFrame = new VideoFrame(scaleCanvas, {
          timestamp: frame.timestamp,
          duration: frame.duration
        });
        frame.close();
      }

      const isKey = encodedFrames % keyFrameInterval === 0;
      encoder.encode(outFrame, { keyFrame: isKey });
      outFrame.close();
      encodedFrames++;

      if (decodedFrames % 10 === 0 || decodedFrames === totalSamples) {
        const pct = Math.min(96, 8 + Math.round((decodedFrames / totalSamples) * 88));
        onStatus(`Hardware compressing (${decodedFrames} / ${totalSamples} frames)…`, pct, false);
      }
    },
    error: e => {
      encodeError = e || new Error('Hardware VideoDecoder error');
      if (rejectOnCodecError) rejectOnCodecError(encodeError);
    }
  });
  decoder.configure(decoderConfig);

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  try {
    for (let i = 0; i < totalSamples; i++) {
      if (isCancelled()) throw new Error('CANCELLED');
      if (encodeError) throw encodeError;

      while (decoder.decodeQueueSize > 10 || encoder.encodeQueueSize > 10) {
        if (isCancelled()) throw new Error('CANCELLED');
        if (encodeError) throw encodeError;
        await sleep(4);
      }

      const s = videoSamples[i];
      const chunk = new EncodedVideoChunk({
        type: s.is_sync ? 'key' : 'delta',
        timestamp: Math.round((s.cts * 1_000_000) / s.timescale),
        duration: Math.round((s.duration * 1_000_000) / s.timescale),
        data: s.data
      });
      decoder.decode(chunk);
    }

    await Promise.race([decoder.flush(), codecErrorPromise]);
    await Promise.race([encoder.flush(), codecErrorPromise]);
    if (encodeError) throw encodeError;
    if (isCancelled()) throw new Error('CANCELLED');

    // 6. Copy original AAC audio samples byte-for-byte into muxer (perfect sync, 0 CPU!)
    if (audioIsAac && audioSamples.length > 0) {
      onStatus('Syncing audio track…', 97, false);
      const audioMeta = audioDesc
        ? {
            decoderConfig: {
              codec: audioTrack.codec,
              numberOfChannels: audioTrack.audio?.channel_count || 2,
              sampleRate: audioTrack.audio?.sample_rate || 44100,
              description: audioDesc
            }
          }
        : undefined;

      for (let i = 0; i < audioSamples.length; i++) {
        const a = audioSamples[i];
        const ts = Math.round((a.cts * 1_000_000) / a.timescale);
        const dur = Math.round((a.duration * 1_000_000) / a.timescale);
        // Use addAudioChunkRaw so iOS Safari / mobile browsers without EncodedAudioChunk work cleanly!
        if (typeof muxer.addAudioChunkRaw === 'function') {
          muxer.addAudioChunkRaw(a.data, 'key', ts, dur, i === 0 ? audioMeta : undefined);
        } else if (typeof EncodedAudioChunk === 'function') {
          const rawChunk = new EncodedAudioChunk({ type: 'key', timestamp: ts, duration: dur, data: a.data });
          muxer.addAudioChunk(rawChunk, i === 0 ? audioMeta : undefined);
        }
      }
    }

    onStatus('Finalizing MP4 file…', 99, false);
    muxer.finalize();
    const { buffer } = muxer.target;
    const blob = new Blob([buffer], { type: 'video/mp4' });
    const encodeMs = Math.round(performance.now() - tEnc0);

    return {
      blob,
      width: outW,
      height: outH,
      duration: durationSec,
      initMs,
      encodeMs,
      engineLabel: encPicked.hwMode === 'prefer-hardware' ? 'Hardware GPU WebCodecs' : 'WebCodecs Fast Engine'
    };
  } finally {
    try { if (decoder.state !== 'closed') decoder.close(); } catch {}
    try { if (encoder.state !== 'closed') encoder.close(); } catch {}
  }
}
