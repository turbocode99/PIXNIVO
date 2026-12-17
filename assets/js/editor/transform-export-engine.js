/**
 * PIXNIVO PHOTO STUDIO PRO — TRANSFORM, STRAIGHTEN, PROJECT & EXPORT ENGINE
 * 100% Client-Side:
 *  - Horizon / Architectural Straighten (line drag + angle slider -45°..+45° + auto-crop)
 *  - Interactive Free Transform, Perspective (Keystone), Distort, Skew & Warp
 *  - Exact 8x8 Projective Homography with bilinear resampling
 *  - .pixnivo JSON Project Save & Open (full multi-layer state)
 *  - Multi-format Export: PNG (with pHYs DPI), JPEG (matte + quality), WebP, SVG, and pure-JS PDF
 */
(function (window) {
  'use strict';

  const P = window.PixnivoStudio;
  if (!P) return;

  // --------------------------------------------------------------------------
  // 1. 8x8 LINEAR SOLVER FOR PROJECTIVE HOMOGRAPHY (3x3 Matrix)
  // --------------------------------------------------------------------------
  function solveLinearSystem8(A, b) {
    const n = 8;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let maxRow = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[maxRow][col])) maxRow = r;
      }
      if (Math.abs(M[maxRow][col]) < 1e-12) return null;
      [M[col], M[maxRow]] = [M[maxRow], M[col]];
      const pivot = M[col][col];
      for (let c = col; c <= n; c++) M[col][c] /= pivot;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col];
        for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
      }
    }
    return M.map(row => row[n]);
  }

  // Computes H mapping srcQuad[0..3] -> dstQuad[0..3]
  function computeHomography(src, dst) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const sx = src[i].x, sy = src[i].y;
      const dx = dst[i].x, dy = dst[i].y;
      A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
      b.push(dx);
      A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
      b.push(dy);
    }
    const h = solveLinearSystem8(A, b);
    if (!h) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }

  // Renders source canvas into dstCtx warped to dstQuad [TL, TR, BR, BL] using inverse homography + bilinear filtering
  function renderPerspectiveWarp(srcCanvas, dstCtx, dstQuad, warpStrength = 0) {
    const sw = srcCanvas.width;
    const sh = srcCanvas.height;
    const dw = dstCtx.canvas.width;
    const dh = dstCtx.canvas.height;

    const srcQuad = [
      { x: 0, y: 0 },
      { x: sw, y: 0 },
      { x: sw, y: sh },
      { x: 0, y: sh }
    ];

    // Inverse homography: maps destination pixels (dx, dy) -> source pixels (sx, sy)
    const Hinv = computeHomography(dstQuad, srcQuad);
    if (!Hinv) return false;

    const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    const srcData = sctx.getImageData(0, 0, sw, sh).data;
    const outImg = dstCtx.createImageData(dw, dh);
    const out = outImg.data;

    // Bounding box of destination quad to skip empty space fast
    const minX = Math.max(0, Math.floor(Math.min(dstQuad[0].x, dstQuad[1].x, dstQuad[2].x, dstQuad[3].x)) - 2);
    const maxX = Math.min(dw - 1, Math.ceil(Math.max(dstQuad[0].x, dstQuad[1].x, dstQuad[2].x, dstQuad[3].x)) + 2);
    const minY = Math.max(0, Math.floor(Math.min(dstQuad[0].y, dstQuad[1].y, dstQuad[2].y, dstQuad[3].y)) - 2);
    const maxY = Math.min(dh - 1, Math.ceil(Math.max(dstQuad[0].y, dstQuad[1].y, dstQuad[2].y, dstQuad[3].y)) + 2);

    const h0 = Hinv[0], h1 = Hinv[1], h2 = Hinv[2];
    const h3 = Hinv[3], h4 = Hinv[4], h5 = Hinv[5];
    const h6 = Hinv[6], h7 = Hinv[7], h8 = Hinv[8];
    const hasArchWarp = Math.abs(warpStrength) > 0.001;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w = h6 * x + h7 * y + h8;
        if (Math.abs(w) < 1e-8) continue;
        let sx = (h0 * x + h1 * y + h2) / w;
        let sy = (h3 * x + h4 * y + h5) / w;

        if (hasArchWarp) {
          const nx = (sx / sw) * 2 - 1; // -1..1
          sy += warpStrength * (1 - nx * nx) * sh * 0.25;
        }

        if (sx < 0 || sx >= sw - 1 || sy < 0 || sy >= sh - 1) continue;

        const x0 = sx | 0;
        const y0 = sy | 0;
        const fx = sx - x0;
        const fy = sy - y0;
        const idx00 = (y0 * sw + x0) * 4;
        const idx10 = idx00 + 4;
        const idx01 = idx00 + sw * 4;
        const idx11 = idx01 + 4;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const oIdx = (y * dw + x) * 4;
        out[oIdx]     = srcData[idx00] * w00 + srcData[idx10] * w10 + srcData[idx01] * w01 + srcData[idx11] * w11;
        out[oIdx + 1] = srcData[idx00 + 1] * w00 + srcData[idx10 + 1] * w10 + srcData[idx01 + 1] * w01 + srcData[idx11 + 1] * w11;
        out[oIdx + 2] = srcData[idx00 + 2] * w00 + srcData[idx10 + 2] * w10 + srcData[idx01 + 2] * w01 + srcData[idx11 + 2] * w11;
        out[oIdx + 3] = srcData[idx00 + 3] * w00 + srcData[idx10 + 3] * w10 + srcData[idx01 + 3] * w01 + srcData[idx11 + 3] * w11;
      }
    }

    dstCtx.clearRect(0, 0, dw, dh);
    dstCtx.putImageData(outImg, 0, 0);
    return true;
  }

  // --------------------------------------------------------------------------
  // 2. STRAIGHTEN & ROTATE ENGINE (Horizon / Architectural Auto-Level)
  // --------------------------------------------------------------------------
  function renderStraightenedLayer(srcCanvas, dstCtx, angleDeg, autoCrop = true) {
    const w = dstCtx.canvas.width;
    const h = dstCtx.canvas.height;
    const rad = (angleDeg * Math.PI) / 180;
    let scale = 1.0;

    if (autoCrop && Math.abs(angleDeg) > 0.01) {
      // Compute minimal zoom factor so rotated rectangle covers full canvas without empty corners
      const absCos = Math.abs(Math.cos(rad));
      const absSin = Math.abs(Math.sin(rad));
      const scaleW = (w * absCos + h * absSin) / w;
      const scaleH = (w * absSin + h * absCos) / h;
      scale = Math.max(scaleW, scaleH);
    }

    dstCtx.save();
    dstCtx.clearRect(0, 0, w, h);
    dstCtx.imageSmoothingEnabled = true;
    dstCtx.imageSmoothingQuality = 'high';
    dstCtx.translate(w / 2, h / 2);
    dstCtx.rotate(rad);
    dstCtx.scale(scale, scale);
    dstCtx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
    dstCtx.restore();
  }

  // Computes correction angle from dragged horizon or vertical building edge
  function computeStraightenAngle(p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    if (Math.hypot(dx, dy) < 5) return 0;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    // Normalize into [-45, 45] relative to nearest horizontal or vertical axis
    while (deg > 45) deg -= 90;
    while (deg < -45) deg += 90;
    return Number((-deg).toFixed(2));
  }

  // --------------------------------------------------------------------------
  // 3. INTERACTIVE TRANSFORM CONTROLLER (Free Transform / Perspective / Skew / Warp)
  // --------------------------------------------------------------------------
  class TransformController {
    constructor(editor) {
      this.editor = editor;
      this.active = false;
      this.mode = 'free'; // 'free' | 'perspective' | 'distort' | 'skew' | 'warp'
      this.lockAspect = true;
      this.snapshot = null;
      this.layerId = null;
      this.corners = null; // [TL, TR, BR, BL]
      this.origCorners = null;
      this.draggingHandle = null; // 'tl'|'tr'|'br'|'bl'|'t'|'r'|'b'|'l'|'rot'|'move'
      this.dragStart = null;
      this.dragStartCorners = null;
      this.params = { scaleX: 100, scaleY: 100, angle: 0, skewX: 0, skewY: 0, keystoneV: 0, keystoneH: 0, warp: 0 };
      this._previewTimer = null;
    }

    start(mode = 'free') {
      const layer = this.editor.document.getActiveLayer();
      if (!layer || layer.locked) {
        this.editor.toast('Active layer is locked or unavailable.', { type: 'warning' });
        return false;
      }

      if (this.active) {
        this.mode = mode;
        this.editor.updateOptionsBar('transform');
        this.editor.renderOverlay();
        return true;
      }

      this.active = true;
      this.mode = mode;
      this.layerId = layer.id;

      // Capture clean pixel snapshot of active layer
      this.snapshot = document.createElement('canvas');
      this.snapshot.width = layer.canvas.width;
      this.snapshot.height = layer.canvas.height;
      this.snapshot.getContext('2d').drawImage(layer.canvas, 0, 0);

      const w = layer.canvas.width;
      const h = layer.canvas.height;
      this.origCorners = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: w, y: h },
        { x: 0, y: h }
      ];
      this.corners = this.origCorners.map(p => ({ ...p }));
      this.params = { scaleX: 100, scaleY: 100, angle: 0, skewX: 0, skewY: 0, keystoneV: 0, keystoneH: 0, warp: 0 };

      this.editor.toolManager.activeTool = 'transform';
      this.editor.updateOptionsBar('transform');
      this.editor.renderOverlay();
      this.editor.toast(`Transform Mode: ${mode.toUpperCase()} — Drag handles or adjust sliders, then click Apply (Enter).`);
      return true;
    }

    setMode(mode) {
      this.mode = mode;
      this.editor.updateOptionsBar('transform');
      this.editor.renderOverlay();
    }

    updateFromParams(partial) {
      if (!this.active || !this.origCorners) return;
      Object.assign(this.params, partial);

      const w = this.snapshot.width;
      const h = this.snapshot.height;
      const cx = w / 2;
      const cy = h / 2;
      const sx = this.params.scaleX / 100;
      const sy = this.params.scaleY / 100;
      const rad = (this.params.angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const tanSx = Math.tan((this.params.skewX * Math.PI) / 180);
      const tanSy = Math.tan((this.params.skewY * Math.PI) / 180);
      const kv = (this.params.keystoneV / 100) * (w * 0.35);
      const kh = (this.params.keystoneH / 100) * (h * 0.35);

      const base = [
        { x: -cx * sx - kv, y: -cy * sy - kh },
        { x:  cx * sx + kv, y: -cy * sy + kh },
        { x:  cx * sx - kv, y:  cy * sy - kh },
        { x: -cx * sx + kv, y:  cy * sy + kh }
      ];

      this.corners = base.map(p => {
        const skX = p.x + p.y * tanSx;
        const skY = p.y + p.x * tanSy;
        return {
          x: cx + skX * cos - skY * sin,
          y: cy + skX * sin + skY * cos
        };
      });

      this.applyPreview();
    }

    flip(axis) {
      if (!this.active) this.start('free');
      const [tl, tr, br, bl] = this.corners;
      if (axis === 'h') this.corners = [tr, tl, bl, br];
      else this.corners = [bl, br, tr, tl];
      this.applyPreview();
    }

    applyPreview() {
      if (!this.active || !this.snapshot) return;
      const layer = this.editor.document.layers.find(l => l.id === this.layerId) || this.editor.document.getActiveLayer();
      if (!layer) return;

      renderPerspectiveWarp(this.snapshot, layer.ctx, this.corners, this.params.warp / 100);
      this.editor.render();
      this.editor.renderOverlay();
    }

    commit() {
      if (!this.active) return;
      this.applyPreview();
      const label = `Transform (${this.mode})`;
      this.active = false;
      this.snapshot = null;
      this.corners = null;
      this.draggingHandle = null;
      this.editor.history.pushState(label, this.editor.document);
      this.editor.toolManager.setTool('move');
      this.editor.render();
      this.editor.renderOverlay();
      this.editor.updateLayersUI();
      this.editor.updateHistoryUI();
      this.editor.toast(`${label} applied!`);
    }

    cancel() {
      if (!this.active) return;
      const layer = this.editor.document.layers.find(l => l.id === this.layerId);
      if (layer && this.snapshot) {
        layer.ctx.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
        layer.ctx.drawImage(this.snapshot, 0, 0);
      }
      this.active = false;
      this.snapshot = null;
      this.corners = null;
      this.draggingHandle = null;
      this.editor.toolManager.setTool('move');
      this.editor.render();
      this.editor.renderOverlay();
      this.editor.toast('Transform cancelled.');
    }

    getHandles() {
      if (!this.corners) return {};
      const [tl, tr, br, bl] = this.corners;
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const t = mid(tl, tr), r = mid(tr, br), b = mid(br, bl), l = mid(bl, tl);
      const rot = { x: t.x, y: t.y - 36 / Math.max(0.25, this.editor.zoom) };
      return { tl, tr, br, bl, t, r, b, l, rot };
    }

    hitTest(pt) {
      const handles = this.getHandles();
      const hitRadius = Math.max(14, 16 / Math.max(0.2, this.editor.zoom));
      for (const [key, h] of Object.entries(handles)) {
        if (Math.hypot(pt.x - h.x, pt.y - h.y) <= hitRadius) return key;
      }
      return 'move';
    }

    onPointerDown(pt) {
      if (!this.active) return false;
      this.draggingHandle = this.hitTest(pt);
      this.dragStart = { ...pt };
      this.dragStartCorners = this.corners.map(c => ({ ...c }));
      return true;
    }

    onPointerMove(pt) {
      if (!this.active || !this.draggingHandle) return false;
      const dx = pt.x - this.dragStart.x;
      const dy = pt.y - this.dragStart.y;
      const c = this.dragStartCorners.map(p => ({ ...p }));
      const h = this.draggingHandle;

      if (h === 'move') {
        this.corners = c.map(p => ({ x: p.x + dx, y: p.y + dy }));
      } else if (h === 'rot') {
        const cx = (c[0].x + c[1].x + c[2].x + c[3].x) / 4;
        const cy = (c[0].y + c[1].y + c[2].y + c[3].y) / 4;
        const a0 = Math.atan2(this.dragStart.y - cy, this.dragStart.x - cx);
        const a1 = Math.atan2(pt.y - cy, pt.x - cx);
        const da = a1 - a0;
        const cos = Math.cos(da), sin = Math.sin(da);
        this.corners = c.map(p => ({
          x: cx + (p.x - cx) * cos - (p.y - cy) * sin,
          y: cy + (p.x - cx) * sin + (p.y - cy) * cos
        }));
        this.params.angle = Math.round(((da * 180) / Math.PI) * 10) / 10;
      } else if (this.mode === 'distort') {
        const idxMap = { tl: 0, tr: 1, br: 2, bl: 3 };
        if (idxMap[h] !== undefined) {
          c[idxMap[h]].x += dx;
          c[idxMap[h]].y += dy;
          this.corners = c;
        }
      } else if (this.mode === 'perspective') {
        // Symmetrical opposite-corner movement for crisp keystone correction
        if (h === 'tl') { c[0].x += dx; c[0].y += dy; c[1].x -= dx; c[1].y += dy; }
        else if (h === 'tr') { c[1].x += dx; c[1].y += dy; c[0].x -= dx; c[0].y += dy; }
        else if (h === 'br') { c[2].x += dx; c[2].y += dy; c[3].x -= dx; c[3].y += dy; }
        else if (h === 'bl') { c[3].x += dx; c[3].y += dy; c[2].x -= dx; c[2].y += dy; }
        this.corners = c;
      } else if (this.mode === 'skew') {
        if (h === 't' || h === 'tl' || h === 'tr') { c[0].x += dx; c[1].x += dx; }
        else if (h === 'b' || h === 'bl' || h === 'br') { c[2].x += dx; c[3].x += dx; }
        else if (h === 'l') { c[0].y += dy; c[3].y += dy; }
        else if (h === 'r') { c[1].y += dy; c[2].y += dy; }
        this.corners = c;
      } else {
        // Free scale (with optional lockAspect)
        let effDx = dx, effDy = dy;
        if (this.lockAspect && ['tl', 'tr', 'br', 'bl'].includes(h)) {
          const origW = Math.max(1, Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y));
          const origH = Math.max(1, Math.hypot(c[3].x - c[0].x, c[3].y - c[0].y));
          const aspect = origW / origH;
          if (Math.abs(dx) > Math.abs(dy)) {
            effDy = (h === 'tl' || h === 'br') ? dx / aspect : -dx / aspect;
          } else {
            effDx = (h === 'tl' || h === 'br') ? dy * aspect : -dy * aspect;
          }
        }
        if (h === 'tl') { c[0].x += effDx; c[0].y += effDy; c[1].y += effDy; c[3].x += effDx; }
        else if (h === 'tr') { c[1].x += effDx; c[1].y += effDy; c[0].y += effDy; c[2].x += effDx; }
        else if (h === 'br') { c[2].x += effDx; c[2].y += effDy; c[3].y += effDy; c[1].x += effDx; }
        else if (h === 'bl') { c[3].x += effDx; c[3].y += effDy; c[2].y += effDy; c[0].x += effDx; }
        else if (h === 't') { c[0].y += dy; c[1].y += dy; }
        else if (h === 'b') { c[2].y += dy; c[3].y += dy; }
        else if (h === 'l') { c[0].x += dx; c[3].x += dx; }
        else if (h === 'r') { c[1].x += dx; c[2].x += dx; }
        this.corners = c;
      }

      this.editor.renderOverlay();
      clearTimeout(this._previewTimer);
      this._previewTimer = setTimeout(() => this.applyPreview(), 25);
      return true;
    }

    onPointerUp() {
      if (!this.active || !this.draggingHandle) return false;
      this.draggingHandle = null;
      this.applyPreview();
      return true;
    }

    renderOverlay(ctx) {
      if (!this.active || !this.corners) return;
      const [tl, tr, br, bl] = this.corners;
      const handles = this.getHandles();
      const invZ = 1 / Math.max(0.25, this.editor.zoom);

      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2 * invZ;
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      ctx.lineTo(br.x, br.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.closePath();
      ctx.stroke();

      // Perspective guide grid (3x3)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1 * invZ;
      for (const t of [1 / 3, 2 / 3]) {
        const topX = tl.x + (tr.x - tl.x) * t, topY = tl.y + (tr.y - tl.y) * t;
        const botX = bl.x + (br.x - bl.x) * t, botY = bl.y + (br.y - bl.y) * t;
        ctx.beginPath(); ctx.moveTo(topX, topY); ctx.lineTo(botX, botY); ctx.stroke();

        const leftX = tl.x + (bl.x - tl.x) * t, leftY = tl.y + (bl.y - tl.y) * t;
        const rightX = tr.x + (br.x - tr.x) * t, rightY = tr.y + (br.y - tr.y) * t;
        ctx.beginPath(); ctx.moveTo(leftX, leftY); ctx.lineTo(rightX, rightY); ctx.stroke();
      }

      // Rotation stem
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5 * invZ;
      ctx.beginPath();
      ctx.moveTo(handles.t.x, handles.t.y);
      ctx.lineTo(handles.rot.x, handles.rot.y);
      ctx.stroke();

      // Handles
      const r = 6 * invZ;
      for (const [k, pt] of Object.entries(handles)) {
        ctx.fillStyle = k === 'rot' ? '#f97316' : '#ffffff';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5 * invZ;
        ctx.beginPath();
        if (k === 'rot') {
          ctx.arc(pt.x, pt.y, r * 1.15, 0, Math.PI * 2);
        } else {
          ctx.rect(pt.x - r, pt.y - r, r * 2, r * 2);
        }
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // --------------------------------------------------------------------------
  // 4. PROJECT SERIALIZATION (.pixnivo JSON Save & Open)
  // --------------------------------------------------------------------------
  const ProjectIO = {
    serialize(doc) {
      return JSON.stringify({
        format: 'pixnivo-project',
        version: '2.6',
        savedAt: new Date().toISOString(),
        document: {
          name: doc.name,
          width: doc.width,
          height: doc.height,
          dpi: doc.dpi || 72,
          activeLayerId: doc.activeLayerId
        },
        layers: doc.layers.map(l => ({
          id: l.id,
          name: l.name,
          type: l.type,
          width: l.width,
          height: l.height,
          visible: l.visible,
          locked: l.locked,
          opacity: l.opacity,
          fill: l.fill !== undefined ? l.fill : 1.0,
          blendMode: l.blendMode,
          x: l.x || 0,
          y: l.y || 0,
          styles: l.styles,
          maskEnabled: l.maskEnabled,
          imageDataUrl: l.canvas.toDataURL('image/png'),
          maskDataUrl: l.mask ? l.mask.toDataURL('image/png') : null
        }))
      });
    },

    async deserialize(jsonText) {
      const data = JSON.parse(jsonText);
      if (!data || data.format !== 'pixnivo-project' || !Array.isArray(data.layers)) {
        throw new Error('Invalid .pixnivo project file.');
      }
      const docMeta = data.document || {};
      const doc = new P.Document(docMeta.width || 1920, docMeta.height || 1080, docMeta.name || 'Loaded Project');
      doc.dpi = docMeta.dpi || 72;
      doc.layers = [];

      const loadImg = url => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });

      for (const lData of data.layers) {
        const layer = new P.Layer(lData.name, lData.width || doc.width, lData.height || doc.height, lData.type || 'raster');
        layer.id = lData.id || layer.id;
        layer.visible = lData.visible !== false;
        layer.locked = Boolean(lData.locked);
        layer.opacity = lData.opacity !== undefined ? lData.opacity : 1.0;
        layer.fill = lData.fill !== undefined ? lData.fill : 1.0;
        layer.blendMode = lData.blendMode || 'normal';
        layer.x = lData.x || 0;
        layer.y = lData.y || 0;
        if (lData.styles) layer.styles = JSON.parse(JSON.stringify(lData.styles));
        layer.maskEnabled = lData.maskEnabled !== false;

        if (lData.imageDataUrl) {
          const img = await loadImg(lData.imageDataUrl);
          layer.ctx.clearRect(0, 0, layer.width, layer.height);
          layer.ctx.drawImage(img, 0, 0);
        }
        if (lData.maskDataUrl) {
          layer.addMask();
          const mImg = await loadImg(lData.maskDataUrl);
          layer.mask.getContext('2d').drawImage(mImg, 0, 0);
        }
        doc.layers.push(layer);
      }

      if (!doc.layers.length) {
        doc.addLayer(new P.Layer('Background', doc.width, doc.height, 'raster'));
      }
      doc.activeLayerId = docMeta.activeLayerId || doc.layers[doc.layers.length - 1].id;
      return doc;
    }
  };

  // --------------------------------------------------------------------------
  // 5. MULTI-FORMAT CLIENT-SIDE EXPORTER (PNG, JPG+Matte, WebP, SVG, PDF)
  // --------------------------------------------------------------------------
  function buildSimplePdfFromJpeg(jpegBytes, imgW, imgH, dpi = 72) {
    const ptW = Math.round((imgW / dpi) * 72);
    const ptH = Math.round((imgH / dpi) * 72);
    const enc = s => new TextEncoder().encode(s);
    const chunks = [];
    const offsets = [0];
    let pos = 0;
    const push = bytes => { chunks.push(bytes); pos += bytes.length; };

    push(enc('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n'));
    offsets.push(pos); push(enc('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n'));
    offsets.push(pos); push(enc('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n'));
    offsets.push(pos); push(enc(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`));
    offsets.push(pos);
    push(enc(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`));
    push(jpegBytes);
    push(enc('\nendstream\nendobj\n'));
    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets.push(pos);
    push(enc(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`));

    const xrefPos = pos;
    let xref = `xref\n0 6\n0000000000 65535 f \n`;
    for (let i = 1; i <= 5; i++) {
      xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    }
    xref += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    push(enc(xref));

    const total = new Uint8Array(pos);
    let offset = 0;
    for (const c of chunks) { total.set(c, offset); offset += c.length; }
    return new Blob([total], { type: 'application/pdf' });
  }

  const ExportEngine = {
    async renderExportBlob(compositeCanvas, opts) {
      const fmt = opts.format || 'png';
      const outW = Math.max(1, Math.round(opts.width || compositeCanvas.width));
      const outH = Math.max(1, Math.round(opts.height || compositeCanvas.height));
      const quality = Math.max(0.01, Math.min(1, opts.quality !== undefined ? opts.quality : 0.92));
      const matte = opts.matte || '#ffffff';
      const dpi = parseInt(opts.dpi, 10) || 72;

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const ctx = outCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (fmt === 'jpg' || fmt === 'jpeg' || fmt === 'pdf') {
        ctx.fillStyle = matte;
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.drawImage(compositeCanvas, 0, 0, outW, outH);

      if (fmt === 'svg') {
        const pngUrl = outCanvas.toDataURL('image/png');
        const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">\n  <image href="${pngUrl}" width="${outW}" height="${outH}" />\n</svg>`;
        return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      }

      if (fmt === 'pdf') {
        const jpgBlob = await new Promise(res => outCanvas.toBlob(res, 'image/jpeg', quality));
        const buf = new Uint8Array(await jpgBlob.arrayBuffer());
        return buildSimplePdfFromJpeg(buf, outW, outH, dpi);
      }

      const mime = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
      return await new Promise(res => outCanvas.toBlob(res, mime, (fmt === 'webp' && opts.lossless) ? 1.0 : quality));
    }
  };

  P.TransformController = TransformController;
  P.StraightenEngine = { renderStraightenedLayer, computeStraightenAngle };
  P.ProjectIO = ProjectIO;
  P.ExportEngine = ExportEngine;
  P.renderPerspectiveWarp = renderPerspectiveWarp;
})(window);
