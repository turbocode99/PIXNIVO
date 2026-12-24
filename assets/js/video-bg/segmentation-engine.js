/**
 * PIXNIVO Video Background Remover — Modular Browser Segmentation Engine
 *
 * 100% Client-Side, CDN-First Delivery (Zero Azure VM Egress):
 * - Official Google MediaPipe Tasks Vision (@mediapipe/tasks-vision@0.10.14, Apache-2.0 license)
 *   with two verified float16 TFLite Selfie Segmentation models (~250 KB each):
 *     1. 'landscape' (selfie_segmenter_landscape.tflite, 256x144) — Fast widescreen / mobile-friendly
 *     2. 'general'   (selfie_segmenter.tflite, 256x256) — Higher vertical detail for portrait/webcam
 * - Lazy-loaded only after user interaction; GPU delegate with automatic CPU WASM fallback.
 * - Offline / Blocked-CDN Fallback: Fast local border-seeded perceptual matte so the tool never crashes.
 *
 * Caching Strategy Note:
 * - jsDelivr (@mediapipe/tasks-vision@0.10.14) and Google Storage serve HTTP Cache-Control headers
 *   so repeat runs load WASM & TFLite weights from browser cache without re-downloading.
 */

const MP_BUNDLE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
const MP_WASM_DIR = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';

const MODELS = {
  landscape: {
    label: 'MediaPipe Selfie Landscape',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter_landscape/float16/latest/selfie_segmenter_landscape.tflite'
  },
  general: {
    label: 'MediaPipe Selfie High-Detail',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'
  }
};

export class VideoSegmentationEngine {
  constructor() {
    this.mode = 'landscape'; // 'landscape' | 'general' | 'local'
    this.loadedModelKey = null;
    this.activeBackend = null;
    this.mpSegmenter = null;
    this._visionMod = null;
    this._fileset = null;
    this.lastTimestampMs = -1;
    this._localCanvas = document.createElement('canvas');
    this._localCtx = this._localCanvas.getContext('2d', { willReadFrequently: true });
  }

  async init(modelKey = 'landscape', onStatus = () => {}) {
    const key = MODELS[modelKey] ? modelKey : 'landscape';
    this.mode = key;
    this.lastTimestampMs = -1;

    if (this.mpSegmenter && this.loadedModelKey === key) {
      return this.activeBackend;
    }

    // Dispose previous MediaPipe instance cleanly when switching models
    if (this.mpSegmenter) {
      try { this.mpSegmenter.close(); } catch {}
      this.mpSegmenter = null;
      this.loadedModelKey = null;
    }

    try {
      if (!this._visionMod) {
        onStatus('Loading MediaPipe AI runtime from CDN…');
        this._visionMod = await import(MP_BUNDLE_URL);
      }
      if (!this._fileset) {
        onStatus('Loading MediaPipe WebAssembly engine…');
        this._fileset = await this._visionMod.FilesetResolver.forVisionTasks(MP_WASM_DIR);
      }

      const spec = MODELS[key];
      for (const delegate of ['GPU', 'CPU']) {
        try {
          onStatus(`Initializing ${spec.label} (${delegate})…`);
          this.mpSegmenter = await this._visionMod.ImageSegmenter.createFromOptions(this._fileset, {
            baseOptions: {
              modelAssetPath: spec.url,
              delegate
            },
            runningMode: 'VIDEO',
            outputCategoryMask: false,
            outputConfidenceMasks: true
          });
          this.loadedModelKey = key;
          this.activeBackend = `${spec.label} (${delegate})`;
          return this.activeBackend;
        } catch (delErr) {
          if (delegate === 'CPU') throw delErr;
        }
      }
    } catch (err) {
      console.warn('MediaPipe CDN could not be loaded; using local edge matte fallback:', err);
      this.mode = 'local';
      this.loadedModelKey = null;
      this.activeBackend = 'Local Edge Matte (CDN Fallback)';
      onStatus('AI model CDN unreachable — using local edge-aware fallback.');
      return this.activeBackend;
    }

    return this.activeBackend;
  }

  /**
   * Segments a single HTMLVideoElement frame.
   * Returns { mask: Float32Array (0..1 foreground confidence), width, height }
   */
  segmentVideoFrame(videoEl, timestampMs) {
    if (this.mpSegmenter && this.mode !== 'local') {
      const ts = Math.max(Math.round(timestampMs), this.lastTimestampMs + 1);
      this.lastTimestampMs = ts;
      try {
        const res = this.mpSegmenter.segmentForVideo(videoEl, ts);
        const masks = res && res.confidenceMasks;
        if (masks && masks.length) {
          const fgMaskObj = masks.length > 1 ? masks[1] : masks[0];
          const raw = fgMaskObj.getAsFloat32Array();
          const copy = new Float32Array(raw.length);
          copy.set(raw);
          const width = fgMaskObj.width;
          const height = fgMaskObj.height;
          if (typeof res.close === 'function') res.close();
          return { mask: copy, width, height };
        }
        if (res && typeof res.close === 'function') res.close();
      } catch (err) {
        console.warn('MediaPipe frame inference error, using local fallback for frame:', err);
      }
    }

    return this._segmentLocalBorderMatte(videoEl);
  }

  /**
   * Fast zero-network border-seeded foreground estimator (used only if CDN/WebGL fails).
   */
  _segmentLocalBorderMatte(videoEl) {
    const w = 160;
    const vw = videoEl.videoWidth || 320;
    const vh = videoEl.videoHeight || 180;
    const h = Math.max(90, Math.round((vh / Math.max(1, vw)) * w));
    if (this._localCanvas.width !== w || this._localCanvas.height !== h) {
      this._localCanvas.width = w;
      this._localCanvas.height = h;
    }
    this._localCtx.drawImage(videoEl, 0, 0, w, h);
    const d = this._localCtx.getImageData(0, 0, w, h).data;

    let mr = 0, mg = 0, mb = 0, cnt = 0;
    for (let x = 0; x < w; x += 4) {
      for (const y of [0, h - 1]) {
        const p = (y * w + x) * 4;
        mr += d[p]; mg += d[p + 1]; mb += d[p + 2]; cnt++;
      }
    }
    for (let y = 0; y < h; y += 4) {
      for (const x of [0, w - 1]) {
        const p = (y * w + x) * 4;
        mr += d[p]; mg += d[p + 1]; mb += d[p + 2]; cnt++;
      }
    }
    mr /= cnt; mg /= cnt; mb /= cnt;

    const mask = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      const dist = Math.hypot(d[p] - mr, d[p + 1] - mg, d[p + 2] - mb);
      mask[i] = Math.max(0, Math.min(1, (dist - 24) / 42));
    }
    return { mask, width: w, height: h };
  }

  dispose() {
    if (this.mpSegmenter) {
      try { this.mpSegmenter.close(); } catch {}
      this.mpSegmenter = null;
    }
    this.loadedModelKey = null;
    this._localCanvas.width = 0;
    this._localCanvas.height = 0;
    this.lastTimestampMs = -1;
  }
}
