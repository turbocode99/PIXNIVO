/**
 * PIXNIVO Video Background Remover — HTML5 Canvas Compositor
 *
 * Features:
 * - Motion-adaptive temporal EMA mask smoothing to prevent inter-frame flickering on hair & edges
 *   without ghosting during fast subject movement.
 * - Reusable ImageData buffer (zero per-frame heap allocation / GC churn on mobile).
 * - 5 Background modes: Transparent, Green Screen (#00FF00), Solid Color, Blur, Custom Image (cover).
 * - Adjustable Subject Sensitivity (Threshold), Edge Feather/Softness, Temporal Stability, and Before/After Split.
 */

export class VideoCompositor {
  constructor(outputCanvas) {
    this.outCanvas = outputCanvas;
    this.outCtx = outputCanvas.getContext('2d', { alpha: true });

    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d', { willReadFrequently: true });

    this.fgCanvas = document.createElement('canvas');
    this.fgCtx = this.fgCanvas.getContext('2d');

    this.blurCanvas = document.createElement('canvas');
    this.blurCtx = this.blurCanvas.getContext('2d');

    this._prevMask = null;
    this._maskImageData = null;
  }

  resetTemporalState() {
    this._prevMask = null;
  }

  resize(width, height) {
    const w = Math.max(2, Math.round(width / 2) * 2);
    const h = Math.max(2, Math.round(height / 2) * 2);
    if (this.outCanvas.width !== w || this.outCanvas.height !== h) {
      this.outCanvas.width = w;
      this.outCanvas.height = h;
      this.fgCanvas.width = w;
      this.fgCanvas.height = h;
      this.blurCanvas.width = Math.max(2, Math.round(w * 0.5));
      this.blurCanvas.height = Math.max(2, Math.round(h * 0.5));
    }
  }

  /**
   * Renders one composited frame onto outputCanvas.
   * options: { bgMode, solidColor, blurRadius, bgImage, threshold, feather, temporalSmoothing, splitCompare }
   */
  renderFrame(videoEl, segResult, options) {
    const w = this.outCanvas.width;
    const h = this.outCanvas.height;
    if (!w || !h) return;

    const {
      bgMode = 'transparent',
      solidColor = '#0f172a',
      blurRadius = 14,
      bgImage = null,
      threshold = 0.5,
      feather = 3,
      temporalSmoothing = 0.55,
      splitCompare = false
    } = options;

    // 1. Allocate/reuse mask canvas & ImageData buffer
    const mw = segResult.width;
    const mh = segResult.height;
    const len = mw * mh;
    if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh || !this._maskImageData) {
      this.maskCanvas.width = mw;
      this.maskCanvas.height = mh;
      this._maskImageData = this.maskCtx.createImageData(mw, mh);
      this._prevMask = null;
    }

    // 2. Motion-adaptive temporal smoothing (EMA) to suppress frame-to-frame edge flicker
    const rawMask = segResult.mask;
    if (!this._prevMask || this._prevMask.length !== len) {
      this._prevMask = new Float32Array(rawMask);
    } else if (temporalSmoothing > 0.01) {
      const prev = this._prevMask;
      const baseKeep = Math.min(0.85, Math.max(0, temporalSmoothing));
      for (let i = 0; i < len; i++) {
        const cur = rawMask[i];
        const diff = Math.abs(cur - prev[i]);
        // Fast subject motion (large diff) relaxes smoothing so moving hands/hair do not ghost
        const keep = diff > 0.35 ? baseKeep * 0.25 : baseKeep;
        prev[i] = prev[i] * keep + cur * (1 - keep);
      }
    } else {
      this._prevMask.set(rawMask);
    }

    const smoothed = this._prevMask;
    const md = this._maskImageData.data;

    // Smooth step around threshold for anti-aliased hair & shoulder edges
    const softness = 0.08 + (feather / 12) * 0.22;
    const lo = Math.max(0, threshold - softness);
    const hi = Math.min(1, threshold + softness);
    const invRange = 1 / Math.max(0.01, hi - lo);

    for (let i = 0; i < len; i++) {
      const v = smoothed[i];
      let a = (v - lo) * invRange;
      if (a <= 0) a = 0;
      else if (a >= 1) a = 1;
      else a = a * a * (3 - 2 * a); // smoothstep
      const p = i * 4;
      md[p] = 255;
      md[p + 1] = 255;
      md[p + 2] = 255;
      md[p + 3] = Math.round(a * 255);
    }
    this.maskCtx.putImageData(this._maskImageData, 0, 0);

    // 3. Cut foreground subject onto fgCanvas using destination-in masking
    const fx = this.fgCtx;
    fx.save();
    fx.globalCompositeOperation = 'source-over';
    fx.clearRect(0, 0, w, h);
    fx.drawImage(videoEl, 0, 0, w, h);
    fx.globalCompositeOperation = 'destination-in';
    if (feather > 0 && 'filter' in fx) {
      fx.filter = `blur(${feather}px)`;
    }
    fx.imageSmoothingEnabled = true;
    fx.imageSmoothingQuality = 'high';
    fx.drawImage(this.maskCanvas, 0, 0, w, h);
    fx.filter = 'none';
    fx.restore();

    // 4. Draw selected background onto output canvas
    const ox = this.outCtx;
    ox.save();
    ox.clearRect(0, 0, w, h);

    if (bgMode === 'green') {
      ox.fillStyle = '#00FF00';
      ox.fillRect(0, 0, w, h);
    } else if (bgMode === 'solid') {
      ox.fillStyle = solidColor || '#0f172a';
      ox.fillRect(0, 0, w, h);
    } else if (bgMode === 'blur') {
      const bw = this.blurCanvas.width;
      const bh = this.blurCanvas.height;
      this.blurCtx.save();
      this.blurCtx.filter = `blur(${Math.max(2, Math.round(blurRadius * 0.65))}px)`;
      this.blurCtx.drawImage(videoEl, -12, -12, bw + 24, bh + 24);
      this.blurCtx.filter = 'none';
      this.blurCtx.restore();
      ox.drawImage(this.blurCanvas, 0, 0, w, h);
    } else if (bgMode === 'image' && bgImage) {
      this._drawCoverImage(ox, bgImage, w, h);
    }
    // bgMode === 'transparent' leaves alpha = 0 background!

    // 5. Composite isolated foreground over background
    ox.drawImage(this.fgCanvas, 0, 0, w, h);

    // 6. Optional Before/After Split Comparison
    if (splitCompare) {
      const mid = Math.round(w / 2);
      ox.save();
      ox.beginPath();
      ox.rect(0, 0, mid, h);
      ox.clip();
      ox.drawImage(videoEl, 0, 0, w, h);
      ox.restore();

      ox.fillStyle = '#f97316';
      ox.fillRect(mid - 1.5, 0, 3, h);
      ox.fillStyle = 'rgba(9, 10, 14, 0.78)';
      ox.fillRect(12, 12, 74, 24);
      ox.fillRect(w - 94, 12, 82, 24);
      ox.fillStyle = '#ffffff';
      ox.font = '600 12px Inter, system-ui, sans-serif';
      ox.fillText('Original', 22, 28);
      ox.fillText('Processed', w - 84, 28);
    }

    ox.restore();
  }

  _drawCoverImage(ctx, img, targetW, targetH) {
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const scale = Math.max(targetW / iw, targetH / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (targetW - dw) / 2;
    const dy = (targetH - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  dispose() {
    this._prevMask = null;
    this._maskImageData = null;
    [this.maskCanvas, this.fgCanvas, this.blurCanvas].forEach(c => {
      c.width = 0;
      c.height = 0;
    });
  }
}
