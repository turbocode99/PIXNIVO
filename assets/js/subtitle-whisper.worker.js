/**
 * PIXNIVO AI Video Subtitle Generator — Open-Source Whisper Web Worker
 * Runs OpenAI Whisper ONNX models 100% locally in the browser via Transformers.js v3.
 * Zero paid APIs, zero video uploads, real byte-level download progress, instant cancellation.
 */

const TRANSFORMERS_CDNS = [
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.2/dist/transformers.min.js',
  'https://unpkg.com/@huggingface/transformers@3.4.2/dist/transformers.min.js'
];

let transformersMod = null;
let loadedModelId = null;
let loadedDevice = null;
let asrPipeline = null;

async function loadTransformers() {
  if (transformersMod) return transformersMod;
  let lastErr = null;
  for (const url of TRANSFORMERS_CDNS) {
    try {
      transformersMod = await import(url);
      if (transformersMod.env) {
        transformersMod.env.allowLocalModels = false;
        transformersMod.env.useBrowserCache = true;
      }
      return transformersMod;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Could not load Transformers.js AI runtime: ${lastErr ? lastErr.message : 'network error'}`);
}

async function detectPreferredDevice() {
  try {
    if (typeof navigator !== 'undefined' && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) return 'webgpu';
    }
  } catch {}
  return 'wasm';
}

async function getAsrPipeline(modelId, onProgress) {
  const { pipeline } = await loadTransformers();
  if (asrPipeline && loadedModelId === modelId) {
    return { pipe: asrPipeline, device: loadedDevice };
  }

  const preferred = await detectPreferredDevice();
  const tryDevices = preferred === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'];
  let lastErr = null;

  for (const device of tryDevices) {
    try {
      onProgress({
        type: 'stage',
        stage: 'loading-model',
        message: `Loading ${modelId.includes('base') ? 'Whisper Base' : 'Whisper Tiny'} AI model (${device === 'webgpu' ? 'WebGPU' : 'WebAssembly'})…`
      });

      const dtype = device === 'webgpu'
        ? { encoder_model: 'fp32', decoder_model_merged: 'q4' }
        : { encoder_model: 'q8', decoder_model_merged: 'q8' };

      const pipe = await pipeline('automatic-speech-recognition', modelId, {
        device,
        dtype,
        progress_callback: info => {
          if (!info) return;
          if (info.status === 'progress' && typeof info.progress === 'number') {
            onProgress({
              type: 'model-progress',
              file: info.file || 'model',
              progress: Math.max(0, Math.min(100, Math.round(info.progress))),
              loaded: info.loaded || 0,
              total: info.total || 0
            });
          } else if (info.status === 'initiate') {
            onProgress({
              type: 'stage',
              stage: 'loading-model',
              message: `Fetching ${info.file || 'AI weights'}…`
            });
          }
        }
      });

      asrPipeline = pipe;
      loadedModelId = modelId;
      loadedDevice = device;
      return { pipe, device };
    } catch (err) {
      lastErr = err;
      asrPipeline = null;
      loadedModelId = null;
    }
  }

  throw new Error(`Could not initialize Whisper model: ${lastErr ? lastErr.message : 'unsupported browser runtime'}`);
}

self.addEventListener('message', async event => {
  const data = event.data || {};
  if (data.type !== 'transcribe') return;

  const { audio, modelId, language, duration } = data;
  const emit = payload => self.postMessage(payload);

  try {
    const { pipe, device } = await getAsrPipeline(modelId || 'onnx-community/whisper-tiny', emit);

    emit({
      type: 'stage',
      stage: 'transcribing',
      message: `Analyzing speech with Whisper (${device === 'webgpu' ? 'WebGPU' : 'WASM'})…`
    });

    const opts = {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true,
      task: 'transcribe',
      chunk_callback: chunk => {
        if (chunk && Array.isArray(chunk.timestamp) && duration > 0) {
          const endT = chunk.timestamp[1] || chunk.timestamp[0] || 0;
          const pct = Math.max(5, Math.min(96, Math.round((endT / duration) * 100)));
          emit({ type: 'transcribe-progress', progress: pct });
        }
      }
    };

    if (language && language !== 'auto') {
      opts.language = language;
    }

    const result = await pipe(audio, opts);

    emit({
      type: 'stage',
      stage: 'syncing',
      message: 'Synchronizing subtitle timestamps…'
    });

    const rawChunks = Array.isArray(result && result.chunks) ? result.chunks : [];
    const segments = [];
    for (const ch of rawChunks) {
      const text = String(ch.text || '').trim();
      if (!text) continue;
      // Filter common Whisper silence hallucinations when input has no speech
      if (/^(\[.*\]|\(.*\)|♪+|thanks for watching\.?|thank you\.?|you)$/i.test(text) && rawChunks.length === 1) {
        continue;
      }
      const ts = Array.isArray(ch.timestamp) ? ch.timestamp : [0, duration || 3];
      const start = Math.max(0, Number(ts[0]) || 0);
      let end = ts[1] != null && isFinite(Number(ts[1])) ? Number(ts[1]) : Math.min(duration || start + 3, start + 3);
      if (end <= start + 0.15) end = Math.min(duration || start + 1.5, start + 1.5);
      segments.push({ start, end, text });
    }

    // If Whisper returned full text without chunk timestamps, create a clean fallback cue
    if (!segments.length && result && typeof result.text === 'string' && result.text.trim()) {
      const clean = result.text.trim();
      if (!/^(\[.*\]|\(.*\)|♪+)$/.test(clean)) {
        segments.push({ start: 0, end: Math.max(1, duration || 4), text: clean });
      }
    }

    emit({
      type: 'complete',
      device,
      text: (result && result.text) || '',
      segments
    });
  } catch (err) {
    emit({
      type: 'error',
      message: (err && err.message) ? err.message : 'Speech recognition failed.'
    });
  }
});
