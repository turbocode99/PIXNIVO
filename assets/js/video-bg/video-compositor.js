/**
 * PIXNIVO Video Background Remover — HTML5 Canvas Compositor
 *
 * Composites each decoded video frame + AI segmentation mask onto:
 * - Transparent (WebM alpha channel)
 * - Green Screen (#00FF00 chroma key)
 * - Solid Color (custom picker or studio presets)
 * - Blurred Original Background (adjustable blur radius)
 * - Custom Image Backdrop (object-fit: cover)
 * Plus adjustable mask threshold/sensitivity, edge feathering, and Before/After split comparison.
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
   * options: { bgMode, solidColor, blurRadius, bgImage, threshold, feather, splitCompare }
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
      splitCompare = false
    } = options;

    // 1. Build alpha mask canvas from Float32Array confidence values
    const mw = segResult.width;
    const mh = segResult.height;
    if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh) {
      this.maskCanvas.width = mw;
      this.maskCanvas.height = mh;
    }
    const imgData = this.maskCtx.createImageData(mw, mh);
    const md = imgData.data;
    const mask = segResult.mask;

    // Smooth step around threshold for clean anti-aliased edges
    const softness = 0.08 + (feather / 12) * 0.22;
    const lo = Math.max(0, threshold - softness);
    const hi = Math.min(1, threshold + softness);
    const invRange = 1 / Math.max(0.01, hi - lo);

    for (let i = 0; i < mw * mh; i++) {
      const v = mask[i];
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
    this.maskCtx.putImageData(imgData, 0, 0);

    // 2. Cut foreground subject onto fgCanvas using destination-in masking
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

    // 3. Draw selected background onto output canvas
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

    // 4. Composite isolated foreground over background
    ox.drawImage(this.fgCanvas, 0, 0, w, h);

    // 5. Optional Before/After Split Comparison (left half = original video, right half = processed)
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
    [this.maskCanvas, this.fgCanvas, this.blurCanvas].forEach(c => {
      c.width = 0;
      c.height = 0;
    });
  }
}
