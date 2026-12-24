  (function () {
    'use strict';

    const P = window.Pixnivo;
    const $ = id => document.getElementById(id);
    const MAX_SOURCE_DIM = 5000;
    const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const clamp255 = v => v < 0 ? 0 : v > 255 ? 255 : v;

    /* Per-tool file handlers, used by dropzones and clipboard paste */
    const handlers = window.PixnivoToolHandlers = window.PixnivoToolHandlers || {};

    const ctxFilterSupported = (() => {
      const c = document.createElement('canvas').getContext('2d');
      if (!c || typeof c.filter !== 'string') return false;
      c.filter = 'blur(2px)';
      return c.filter === 'blur(2px)';
    })();

    async function openImage(file) {
      if (file.type && !file.type.startsWith('image/') && !P.looksHeic(file)) {
        P.toast(`"${file.name}" isn't an image. Choose a JPG, PNG, WebP or HEIC file.`, { type: 'error' });
        return null;
      }
      try {
        return await P.decodeImage(file, { maxDim: MAX_SOURCE_DIM });
      } catch (err) {
        P.toast(err.message, { type: 'error' });
        return null;
      }
    }

    function showWorkspace(dropId, workId) {
      $(dropId).hidden = true;
      $(workId).classList.add('active');
    }

    function fileMeta(file, img) {
      return img.width + ' × ' + img.height + ' · ' + P.formatBytes(file.size);
    }

    function makeScaledCanvas(image, maxDim) {
      const scale = Math.min(1, maxDim / Math.max(image.width, image.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(image.width * scale));
      c.height = Math.max(1, Math.round(image.height * scale));
      const cx = c.getContext('2d');
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(image, 0, 0, c.width, c.height);
      return c;
    }

    async function exportCanvas(canvas, mime, quality, baseName, suffix) {
      let source = canvas;
      if (mime === 'image/jpeg') {
        source = document.createElement('canvas');
        source.width = canvas.width;
        source.height = canvas.height;
        const sx = source.getContext('2d');
        sx.fillStyle = '#ffffff';
        sx.fillRect(0, 0, source.width, source.height);
        sx.drawImage(canvas, 0, 0);
      }
      const blob = await P.canvasToBlob(source, mime, mime === 'image/png' ? undefined : quality);
      const ext = EXT[blob.type] || 'png';
      P.downloadBlob(blob, `${baseName}-${suffix}.${ext}`);
      if (blob.type !== mime) P.toast(`Your browser can't save ${EXT[mime].toUpperCase()} files, so a ${ext.toUpperCase()} was downloaded instead.`, { type: 'warning' });
      else P.toast(`Downloaded ${baseName}-${suffix}.${ext} (${P.formatBytes(blob.size)})`, { type: 'success' });
      return blob;
    }

    function setPressed(group, activeEl, activeClass) {
      group.forEach(el => {
        const on = el === activeEl;
        el.classList.toggle(activeClass || 'active', on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    /* ==================== TABS ==================== */
    const tabsCtl = P.initTabs();

    /* Paste an image from the clipboard into the active tool */
    document.addEventListener('paste', e => {
      if (e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]')) return;
      const item = [...((e.clipboardData && e.clipboardData.items) || [])].find(it => it.kind === 'file' && it.type.startsWith('image/'));
      if (!item) return;
      const handler = (tabsCtl && handlers[tabsCtl.current()]) || handlers.bg || handlers.compress || handlers.edit;
      const file = item.getAsFile();
      if (handler && file) {
        e.preventDefault();
        const named = new File([file], file.name && file.name !== 'image.png' ? file.name : 'pasted-image.png', { type: file.type });
        handler(named);
      }
    });

    /* ==================== 1. COMPRESSOR ==================== */
    (function () {
      if (!document.getElementById('stage-compress')) return;
      const view = $('canvasC');
      const vctx = view.getContext('2d');
      const quality = $('qualityC'), format = $('formatC'), resize = $('resizeC');
      const compEl = $('compC'), deltaEl = $('deltaC'), hintEl = $('formatHintC');

      let src = null, file = null, name = 'image', hasAlpha = false;
      let lastBlob = null, lastKey = '', job = 0, timer = null;

      P.wireDropzone($('dropC'), $('fileC'), files => load(files[0]));
      $('replaceC').addEventListener('click', () => $('fileC').click());
      handlers.compress = load;

      function detectAlpha(img) {
        const c = makeScaledCanvas(img, 256);
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
        return false;
      }

      async function load(f) {
        const img = await openImage(f);
        if (!img) return;
        src = img; file = f; name = P.baseName(f.name);
        hasAlpha = detectAlpha(img);
        $('nameC').textContent = f.name;
        $('metaC').textContent = fileMeta(f, img);
        $('origC').textContent = P.formatBytes(f.size);
        resize.min = Math.min(100, img.width);
        resize.max = img.width;
        resize.value = img.width;
        if (hasAlpha && format.value === 'image/jpeg') format.value = 'image/webp';
        syncFormatUi();
        updateResizeLabel();
        showWorkspace('dropC', 'workC');
        schedule(0);
      }

      const settings = () => ({ mime: format.value, q: parseInt(quality.value, 10) / 100, w: parseInt(resize.value, 10) });
      const keyOf = s => [s.mime, s.q, s.w].join('|');

      function updateResizeLabel() {
        if (!src) return;
        const w = parseInt(resize.value, 10);
        $('resizeValC').textContent = w >= src.width ? 'Original' : w + 'px';
      }

      function syncFormatUi() {
        const isPng = format.value === 'image/png';
        quality.disabled = isPng;
        $('qualityFieldC').style.opacity = isPng ? '0.5' : '';
        let hint = '';
        if (isPng) hint = 'PNG is lossless, so quality doesn’t apply. Reduce the width, or choose WebP for much smaller files.';
        else if (format.value === 'image/jpeg' && hasAlpha) hint = 'This image has transparency. JPG doesn’t support it, so transparent areas will become white.';
        hintEl.textContent = hint;
        hintEl.hidden = !hint;
      }

      function schedule(delay) {
        clearTimeout(timer);
        compEl.textContent = '…';
        timer = setTimeout(render, delay == null ? 160 : delay);
      }

      async function encode(s) {
        const w = Math.max(1, Math.min(src.width, s.w));
        const h = Math.max(1, Math.round(src.height * (w / src.width)));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const cx = c.getContext('2d');
        if (s.mime === 'image/jpeg') { cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, w, h); }
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(src, 0, 0, w, h);
        const blob = await P.canvasToBlob(c, s.mime, s.mime === 'image/png' ? undefined : s.q);
        return { blob, canvas: c, w, h };
      }

      async function render() {
        if (!src) return;
        const my = ++job;
        const s = settings();
        try {
          const out = await encode(s);
          if (my !== job) return;
          lastBlob = out.blob; lastKey = keyOf(s);
          let preview = out.canvas;
          try { preview = await createImageBitmap(out.blob); } catch (e) { /* show un-encoded canvas */ }
          if (my !== job) return;
          view.width = preview.width; view.height = preview.height;
          vctx.clearRect(0, 0, view.width, view.height);
          vctx.drawImage(preview, 0, 0);
          compEl.textContent = P.formatBytes(out.blob.size);
          const pct = Math.round((1 - out.blob.size / file.size) * 100);
          deltaEl.hidden = false;
          deltaEl.classList.toggle('up', pct < 0);
          deltaEl.textContent = pct >= 0 ? `${pct}% smaller` : `${-pct}% larger`;
          $('dimsC').textContent = out.w + ' × ' + out.h + ' px';
        } catch (err) {
          compEl.textContent = '—';
          P.toast(err.message, { type: 'error' });
        }
      }

      quality.addEventListener('input', () => { $('qualityValC').textContent = quality.value + '%'; schedule(); });
      format.addEventListener('change', () => { syncFormatUi(); schedule(0); });
      resize.addEventListener('input', () => { updateResizeLabel(); schedule(); });

      $('resetC').addEventListener('click', () => {
        if (!src) return;
        quality.value = 80; $('qualityValC').textContent = '80%';
        format.value = hasAlpha ? 'image/webp' : 'image/jpeg';
        resize.value = src.width;
        syncFormatUi(); updateResizeLabel(); schedule(0);
      });

      $('downloadC').addEventListener('click', async () => {
        if (!src) return;
        const btn = $('downloadC');
        P.setLoading(btn, true);
        try {
          const s = settings();
          let blob = lastBlob;
          if (!blob || lastKey !== keyOf(s)) blob = (await encode(s)).blob;
          const ext = EXT[blob.type] || 'png';
          P.downloadBlob(blob, `${name}-compressed.${ext}`);
          if (blob.size >= file.size) {
            P.toast(`Saved, but the result (${P.formatBytes(blob.size)}) isn't smaller than the original. Try a lower quality, a smaller width, or WebP.`, { type: 'warning', duration: 8000 });
          } else {
            P.toast(`Saved ${name}-compressed.${ext} — ${P.formatBytes(blob.size)} (${Math.round((1 - blob.size / file.size) * 100)}% smaller)`, { type: 'success' });
          }
        } catch (err) {
          P.toast(err.message, { type: 'error' });
        } finally {
          P.setLoading(btn, false);
        }
      });
    })();

    /* ==================== 2. EDITOR ==================== */
    (function () {
      if (!document.getElementById('stage-edit')) return;
      const canvas = $('canvasE');
      const ctx = canvas.getContext('2d');
      const brightness = $('brightnessE'), contrast = $('contrastE'), saturation = $('saturationE'), blur = $('blurE');
      const filterChips = [...document.querySelectorAll('#stage-edit [data-filter]')];
      const cropChips = [...document.querySelectorAll('#stage-edit [data-crop]')];

      let img = null, previewSrc = null, name = 'image';
      let rotation = 0, flipH = false, flipV = false, activeFilter = 'none', cropMode = 'original';

      P.wireDropzone($('dropE'), $('fileE'), files => load(files[0]));
      $('replaceE').addEventListener('click', () => $('fileE').click());
      handlers.edit = load;

      async function load(f) {
        const im = await openImage(f);
        if (!im) return;
        img = im;
        name = P.baseName(f.name);
        previewSrc = makeScaledCanvas(im, 1400);
        $('nameE').textContent = f.name;
        $('metaE').textContent = fileMeta(f, im);
        resetState();
        showWorkspace('dropE', 'workE');
        render();
      }

      function resetState() {
        rotation = 0; flipH = false; flipV = false; activeFilter = 'none'; cropMode = 'original';
        brightness.value = 100; contrast.value = 100; saturation.value = 100; blur.value = 0;
        updateLabels();
        setPressed(filterChips, filterChips[0]);
        setPressed(cropChips, cropChips[0]);
        $('flipHE').setAttribute('aria-pressed', 'false');
        $('flipVE').setAttribute('aria-pressed', 'false');
      }

      function cropRectFor(w, h) {
        if (cropMode === 'original') return { sx: 0, sy: 0, sw: w, sh: h };
        const [a, b] = cropMode.split(':').map(Number);
        const ratio = a / b;
        let sw = w, sh = h;
        if (w / h > ratio) { sh = h; sw = h * ratio; } else { sw = w; sh = w / ratio; }
        return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
      }

      function filterString(blurPx) {
        const parts = [
          `brightness(${brightness.value / 100})`,
          `contrast(${contrast.value / 100})`,
          `saturate(${saturation.value / 100})`
        ];
        if (activeFilter === 'gray') parts.push('grayscale(1)');
        if (activeFilter === 'sepia') parts.push('sepia(0.8)');
        if (activeFilter === 'invert') parts.push('invert(1)');
        if (blurPx > 0.3) parts.push(`blur(${blurPx.toFixed(2)}px)`);
        return parts.join(' ');
      }

      /* Pixel-loop fallback for browsers without canvas filter support */
      function applyColorLoop(c) {
        const bF = brightness.value / 100, cF = contrast.value / 100, sF = saturation.value / 100;
        if (bF === 1 && cF === 1 && sF === 1 && activeFilter === 'none') return;
        const cx = c.getContext('2d');
        const id = cx.getImageData(0, 0, c.width, c.height);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          let r = d[i] * bF, g = d[i + 1] * bF, b = d[i + 2] * bF;
          r = clamp255((r - 128) * cF + 128); g = clamp255((g - 128) * cF + 128); b = clamp255((b - 128) * cF + 128);
          if (sF !== 1) {
            const gray = 0.299 * r + 0.587 * g + 0.114 * b;
            r = gray + (r - gray) * sF; g = gray + (g - gray) * sF; b = gray + (b - gray) * sF;
          }
          if (activeFilter === 'gray') { r = g = b = 0.299 * r + 0.587 * g + 0.114 * b; }
          else if (activeFilter === 'sepia') {
            const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b;
            r = r * 0.2 + sr * 0.8; g = g * 0.2 + sg * 0.8; b = b * 0.2 + sb * 0.8;
          } else if (activeFilter === 'invert') { r = 255 - r; g = 255 - g; b = 255 - b; }
          d[i] = clamp255(r); d[i + 1] = clamp255(g); d[i + 2] = clamp255(b);
        }
        cx.putImageData(id, 0, 0);
      }

      function boxBlurLoop(c, radius) {
        const r = Math.max(1, Math.round(radius));
        const w = c.width, h = c.height;
        const cx = c.getContext('2d');
        const id = cx.getImageData(0, 0, w, h);
        const src = id.data, tmp = new Float32Array(src.length), out = new Uint8ClampedArray(src.length);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let a0 = 0, a1 = 0, a2 = 0, a3 = 0, n = 0;
          for (let dx = -r; dx <= r; dx++) { const i = (y * w + Math.min(w - 1, Math.max(0, x + dx))) * 4; a0 += src[i]; a1 += src[i + 1]; a2 += src[i + 2]; a3 += src[i + 3]; n++; }
          const o = (y * w + x) * 4; tmp[o] = a0 / n; tmp[o + 1] = a1 / n; tmp[o + 2] = a2 / n; tmp[o + 3] = a3 / n;
        }
        for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
          let a0 = 0, a1 = 0, a2 = 0, a3 = 0, n = 0;
          for (let dy = -r; dy <= r; dy++) { const i = (Math.min(h - 1, Math.max(0, y + dy)) * w + x) * 4; a0 += tmp[i]; a1 += tmp[i + 1]; a2 += tmp[i + 2]; a3 += tmp[i + 3]; n++; }
          const o = (y * w + x) * 4; out[o] = a0 / n; out[o + 1] = a1 / n; out[o + 2] = a2 / n; out[o + 3] = a3 / n;
        }
        id.data.set(out);
        cx.putImageData(id, 0, 0);
      }

      /* Build the edited image from a source at any resolution.
         blurScale keeps blur visually identical between preview and full-size export. */
      function compose(source, blurScale) {
        const crop = cropRectFor(source.width, source.height);
        const cw = Math.max(1, Math.round(crop.sw)), ch = Math.max(1, Math.round(crop.sh));
        const blurPx = parseFloat(blur.value) * blurScale;

        const adjusted = document.createElement('canvas');
        adjusted.width = cw; adjusted.height = ch;
        const ax = adjusted.getContext('2d');
        if (ctxFilterSupported) {
          if (blurPx > 0.3) {
            ax.filter = filterString(0);
            ax.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, cw, ch);
          }
          ax.filter = filterString(blurPx);
          ax.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, cw, ch);
          ax.filter = 'none';
        } else {
          ax.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, cw, ch);
          applyColorLoop(adjusted);
          if (blurPx > 0.3 && cw * ch <= 4000000) boxBlurLoop(adjusted, blurPx);
        }

        const swap = rotation === 90 || rotation === 270;
        const out = document.createElement('canvas');
        out.width = swap ? ch : cw;
        out.height = swap ? cw : ch;
        const ox = out.getContext('2d');
        ox.translate(out.width / 2, out.height / 2);
        ox.rotate(rotation * Math.PI / 180);
        ox.scale(flipH ? -1 : 1, flipV ? -1 : 1);
        ox.drawImage(adjusted, -cw / 2, -ch / 2);
        return out;
      }

      function render() {
        if (!previewSrc) return;
        const out = compose(previewSrc, 1);
        canvas.width = out.width; canvas.height = out.height;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(out, 0, 0);
      }

      let queued = false;
      function scheduleRender() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; render(); });
      }

      function updateLabels() {
        $('brightValE').textContent = brightness.value + '%';
        $('contrastValE').textContent = contrast.value + '%';
        $('satValE').textContent = saturation.value + '%';
        $('blurValE').textContent = blur.value + 'px';
      }

      [brightness, contrast, saturation, blur].forEach(el => el.addEventListener('input', () => { updateLabels(); scheduleRender(); }));

      filterChips.forEach(chip => chip.addEventListener('click', () => {
        activeFilter = chip.dataset.filter;
        setPressed(filterChips, chip);
        render();
      }));

      cropChips.forEach(chip => chip.addEventListener('click', () => {
        cropMode = chip.dataset.crop;
        setPressed(cropChips, chip);
        render();
      }));

      $('rotateLeftE').addEventListener('click', () => { rotation = (rotation + 270) % 360; render(); });
      $('rotateRightE').addEventListener('click', () => { rotation = (rotation + 90) % 360; render(); });
      $('flipHE').addEventListener('click', e => { flipH = !flipH; e.currentTarget.setAttribute('aria-pressed', String(flipH)); render(); });
      $('flipVE').addEventListener('click', e => { flipV = !flipV; e.currentTarget.setAttribute('aria-pressed', String(flipV)); render(); });

      $('resetE').addEventListener('click', () => { if (!img) return; resetState(); render(); });

      $('downloadE').addEventListener('click', async () => {
        if (!img) return;
        const btn = $('downloadE');
        P.setLoading(btn, true);
        await P.nextFrame();
        try {
          const full = compose(img, img.width / previewSrc.width);
          await exportCanvas(full, $('formatE').value, 0.92, name, 'edited');
        } catch (err) {
          P.toast(err.message || 'Could not export this image.', { type: 'error' });
        } finally {
          P.setLoading(btn, false);
        }
      });
    })();

    /* ==================== 3. BACKGROUND REMOVER (AI) ==================== */
    (function () {
      if (!document.getElementById('stage-bg')) return;
      const canvas = $('canvasB');
      const ctx = canvas.getContext('2d');
      const overlay = $('bgOverlay'), overlayText = $('bgOverlayText'), overlaySub = $('bgOverlaySub');
      const removeBgBtn = $('removeBgBtn'), bgHint = $('bgHint');
      const swatches = [...document.querySelectorAll('#stage-bg .swatch[data-color]'), $('bgNoneB')];
      const blurBtn = $('blurBgBtn');
      const eraserToggle = $('eraserToggle'), undoStroke = $('undoStroke');
      const edgeClean = $('edgeClean'), brushSize = $('brushSize');

      let img = null, name = 'image';
      let cutoutCanvas = null, rawCutout = null;
      let bgColor = null, blurBackground = false, blurCache = null;
      let segmenter = null, net = null;
      let eraserOn = false, drawing = false, manualErase = null, strokeHistory = [];
      let busy = false;

      P.wireDropzone($('dropB'), $('fileB'), files => load(files[0]));
      $('replaceB').addEventListener('click', () => $('fileB').click());
      handlers.bg = load;

      function setOverlay(on, text, sub) {
        overlay.classList.toggle('active', !!on);
        if (text) overlayText.textContent = text;
        if (sub !== undefined) { overlaySub.textContent = sub || ''; overlaySub.hidden = !sub; }
      }

      function setResultControls(enabled) {
        ['bgBackdrop', 'bgRefine', 'bgEraser'].forEach(id => { $(id).disabled = !enabled; });
        $('downloadB').disabled = !enabled;
        if (!enabled && eraserOn) toggleEraser(false);
      }

      function resetBackdropUi() {
        bgColor = null; blurBackground = false;
        setPressed(swatches, $('bgNoneB'));
        blurBtn.classList.remove('active');
        blurBtn.setAttribute('aria-pressed', 'false');
      }

      function drawOriginal() {
        canvas.width = img.width; canvas.height = img.height;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
      }

      async function load(f) {
        if (busy) { P.toast('Please wait for the current photo to finish.', { type: 'info' }); return; }
        const im = await openImage(f);
        if (!im) return;
        img = im;
        name = P.baseName(f.name);
        $('nameB').textContent = f.name;
        $('metaB').textContent = fileMeta(f, im);
        cutoutCanvas = null; rawCutout = null; manualErase = null; strokeHistory = []; blurCache = null;
        undoStroke.disabled = true;
        resetBackdropUi();
        setResultControls(false);
        removeBgBtn.disabled = false;
        drawOriginal();
        showWorkspace('dropB', 'workB');
      }

      /* ---- Eraser ---- */
      function toggleEraser(force) {
        eraserOn = typeof force === 'boolean' ? force : !eraserOn;
        eraserToggle.setAttribute('aria-pressed', String(eraserOn));
        eraserToggle.classList.toggle('active', eraserOn);
        eraserToggle.querySelector('span').textContent = eraserOn ? 'Eraser on' : 'Eraser off';
        canvas.classList.toggle('erasing', eraserOn);
      }
      eraserToggle.addEventListener('click', () => toggleEraser());

      edgeClean.addEventListener('input', () => { $('edgeCleanVal').textContent = edgeClean.value; });
      edgeClean.addEventListener('change', () => { if (rawCutout) { applyEdgeCleanup(); composite(); } });
      brushSize.addEventListener('input', () => { $('brushVal').textContent = brushSize.value; });

      function canvasPoint(e) {
        const rect = canvas.getBoundingClientRect();
        const sx = canvas.width / rect.width;
        return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * (canvas.height / rect.height), r: parseInt(brushSize.value, 10) * sx * 0.5 };
      }

      function eraseAt(e) {
        if (!cutoutCanvas || !manualErase) return;
        const p = canvasPoint(e);
        const w = cutoutCanvas.width, h = cutoutCanvas.height;
        const x0 = Math.max(0, Math.floor(p.x - p.r)), x1 = Math.min(w - 1, Math.ceil(p.x + p.r));
        const y0 = Math.max(0, Math.floor(p.y - p.r)), y1 = Math.min(h - 1, Math.ceil(p.y + p.r));
        const r2 = p.r * p.r;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const dx = x - p.x, dy = y - p.y;
          if (dx * dx + dy * dy <= r2) manualErase[y * w + x] = 1;
        }
        const c2 = cutoutCanvas.getContext('2d');
        c2.save();
        c2.globalCompositeOperation = 'destination-out';
        c2.beginPath();
        c2.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        c2.fill();
        c2.restore();
        composite();
      }

      canvas.addEventListener('pointerdown', e => {
        if (!eraserOn || !cutoutCanvas) return;
        e.preventDefault();
        canvas.setPointerCapture(e.pointerId);
        drawing = true;
        if (!manualErase) manualErase = new Uint8Array(rawCutout.width * rawCutout.height);
        strokeHistory.push(manualErase.slice());
        if (strokeHistory.length > 10) strokeHistory.shift();
        undoStroke.disabled = false;
        eraseAt(e);
      });
      canvas.addEventListener('pointermove', e => { if (drawing) eraseAt(e); });
      ['pointerup', 'pointercancel'].forEach(ev => canvas.addEventListener(ev, () => { drawing = false; }));

      undoStroke.addEventListener('click', () => {
        if (!strokeHistory.length || !rawCutout) return;
        manualErase = strokeHistory.pop();
        undoStroke.disabled = !strokeHistory.length;
        applyEdgeCleanup();
        composite();
      });

      /* ---- Mask post-processing ---- */
      function dilateOnce(mask, w, h) {
        const out = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (mask[i]) { out[i] = 1; continue; }
          let on = 0;
          for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1 && !on; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ny * w + nx]) on = 1;
          }
          out[i] = on;
        }
        return out;
      }

      function erodeOnce(mask, w, h) {
        const out = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!mask[i]) continue;
          let all = 1;
          for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1 && all; dx++) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[ny * w + nx]) all = 0;
          }
          out[i] = all;
        }
        return out;
      }

      function closeMask(mask, w, h, it) {
        let m = mask;
        for (let i = 0; i < it; i++) m = dilateOnce(m, w, h);
        for (let i = 0; i < it; i++) m = erodeOnce(m, w, h);
        return m;
      }

      function fillEnclosedHoles(mask, w, h) {
        const total = w * h, outside = new Uint8Array(total), queue = new Int32Array(total);
        let head = 0, tail = 0;
        const push = (x, y) => {
          if (x < 0 || y < 0 || x >= w || y >= h) return;
          const p = y * w + x;
          if (outside[p] || mask[p]) return;
          outside[p] = 1; queue[tail++] = p;
        };
        for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
        for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
        while (head < tail) {
          const p = queue[head++], x = p % w, y = (p - x) / w;
          push(x - 1, y); push(x + 1, y); push(x, y - 1); push(x, y + 1);
        }
        const out = new Uint8Array(total);
        for (let i = 0; i < total; i++) out[i] = mask[i] || !outside[i] ? 1 : 0;
        return out;
      }

      function components(mask, w, h, visit) {
        const total = w * h, seen = new Uint8Array(total), queue = new Int32Array(total);
        for (let start = 0; start < total; start++) {
          if (!mask[start] || seen[start]) continue;
          let head = 0, tail = 0;
          queue[tail++] = start; seen[start] = 1;
          while (head < tail) {
            const p = queue[head++], x = p % w, y = (p - x) / w;
            if (x > 0 && !seen[p - 1] && mask[p - 1]) { seen[p - 1] = 1; queue[tail++] = p - 1; }
            if (x < w - 1 && !seen[p + 1] && mask[p + 1]) { seen[p + 1] = 1; queue[tail++] = p + 1; }
            if (y > 0 && !seen[p - w] && mask[p - w]) { seen[p - w] = 1; queue[tail++] = p - w; }
            if (y < h - 1 && !seen[p + w] && mask[p + w]) { seen[p + w] = 1; queue[tail++] = p + w; }
          }
          visit(queue.subarray(0, tail));
        }
      }

      function dropTinyFragments(mask, w, h, minFraction) {
        let fg = 0;
        for (let i = 0; i < mask.length; i++) if (mask[i]) fg++;
        const minSize = Math.max(200, fg * minFraction);
        const out = new Uint8Array(w * h);
        components(mask, w, h, members => { if (members.length >= minSize) for (const p of members) out[p] = 1; });
        return out;
      }

      /* Run a binary-mask operation at reduced size, then scale it back smoothly */
      function processAlpha(target, threshold, maxDim, op, apply) {
        const w = target.width, h = target.height;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale));
        const sc = makeScaledCanvas(target, Math.max(sw, sh));
        const sd = sc.getContext('2d').getImageData(0, 0, sc.width, sc.height).data;
        let mask = new Uint8Array(sc.width * sc.height);
        for (let i = 0; i < mask.length; i++) mask[i] = sd[i * 4 + 3] > threshold ? 1 : 0;
        mask = op(mask, sc.width, sc.height);

        const mc = document.createElement('canvas');
        mc.width = sc.width; mc.height = sc.height;
        const mctx = mc.getContext('2d');
        const mi = mctx.createImageData(mc.width, mc.height);
        for (let i = 0; i < mask.length; i++) {
          const v = mask[i] ? 255 : 0;
          mi.data[i * 4] = v; mi.data[i * 4 + 1] = v; mi.data[i * 4 + 2] = v; mi.data[i * 4 + 3] = 255;
        }
        mctx.putImageData(mi, 0, 0);
        const bc = document.createElement('canvas');
        bc.width = w; bc.height = h;
        const bctx = bc.getContext('2d');
        bctx.imageSmoothingEnabled = true;
        bctx.drawImage(mc, 0, 0, w, h);
        const bd = bctx.getImageData(0, 0, w, h).data;
        const tctx = target.getContext('2d');
        const id = tctx.getImageData(0, 0, w, h);
        apply(id.data, bd, w * h);
        tctx.putImageData(id, 0, 0);
      }

      function denoiseAlpha(target) {
        processAlpha(target, 20, 900,
          (m, w, h) => dropTinyFragments(fillEnclosedHoles(closeMask(m, w, h, 1), w, h), w, h, 0.01),
          (d, bd, n) => { for (let i = 0; i < n; i++) if (bd[i * 4] < 30) d[i * 4 + 3] = 0; });
      }

      function applyEdgeCleanup() {
        const out = document.createElement('canvas');
        out.width = rawCutout.width; out.height = rawCutout.height;
        out.getContext('2d').drawImage(rawCutout, 0, 0);
        const passes = Math.min(3, Math.round(parseInt(edgeClean.value, 10) / 34));
        processAlpha(out, 8, 900,
          (m, w, h) => {
            let mask = dropTinyFragments(fillEnclosedHoles(closeMask(m, w, h, 1), w, h), w, h, 0.03);
            for (let k = 0; k < passes; k++) mask = erodeOnce(mask, w, h);
            return mask;
          },
          (d, bd, n) => {
            for (let p = 0; p < n; p++) {
              const m = bd[p * 4];
              if (m < 30) d[p * 4 + 3] = 0;
              else if (m < 255) d[p * 4 + 3] = Math.round(d[p * 4 + 3] * (m / 255));
            }
          });
        if (manualErase) {
          const octx = out.getContext('2d');
          const id = octx.getImageData(0, 0, out.width, out.height);
          for (let i = 0; i < manualErase.length; i++) if (manualErase[i]) id.data[i * 4 + 3] = 0;
          octx.putImageData(id, 0, 0);
        }
        cutoutCanvas = out;
      }

      function visibleFraction(c) {
        const s = makeScaledCanvas(c, 160);
        const d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data;
        let opaque = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 20) opaque++;
        return opaque / (s.width * s.height);
      }

      /* ---- Engine 1: RMBG-2.0 on the GPU (WebGPU + ONNX Runtime Web) ----
         Uses the WebGPU-compatible export of briaai/RMBG-2.0 (513 MB). The model is
         downloaded once and kept on the device (OPFS / Cache Storage) for later visits.

         Disabled (Oct 2026): with ONNX Runtime Web 1.30, ~1,500 of the model's nodes
         (the deformable-convolution sampling, which uses int64 index math) fall back
         to the WebAssembly CPU backend and exhaust its 4 GB heap at the model's fixed
         1024x1024 input (std::bad_alloc in OrtRun), even on high-end desktop GPUs.
         Re-enable once a runtime or model export keeps those ops on the GPU. */
      const RMBG2_IN_BROWSER = false;
      const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.webgpu.min.mjs';
      const RMBG2_URL = 'https://huggingface.co/yamura4/RMBG-2.0-WebGPU/resolve/main/onnx/model_fp16.onnx';
      const MODEL_CACHE = 'pixnivo-models-v1';
      const RMBG2_SIZE = 1024;
      const RMBG2_MEAN = [0.485, 0.456, 0.406];
      const RMBG2_STD = [0.229, 0.224, 0.225];
      let ortMod = null, rmbg2Session = null, modelWarm = false;

      function skipEngine(reason) {
        const err = new Error(reason);
        err.skip = true;
        return err;
      }

      const IS_MOBILE_BG = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

      function withTimeout(promise, ms, msg) {
        let timer;
        return Promise.race([
          promise,
          new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(msg || 'Operation timed out')), ms); })
        ]).finally(() => clearTimeout(timer));
      }

      /* Returns '' when the high-quality GPU model can run here, otherwise the reason it can't */
      async function webgpuReason() {
        if (IS_MOBILE_BG) return 'Mobile device detected, so the fast lightweight AI model was used.';
        const conn = navigator.connection;
        if (conn && conn.saveData) return 'Data Saver is on, so the lighter model was used.';
        if (navigator.deviceMemory && navigator.deviceMemory < 4) return 'This device has limited memory, so the lighter model was used.';
        if (!navigator.gpu) return 'This browser doesn’t support WebGPU, so the lighter model was used.';
        try {
          if (!(await navigator.gpu.requestAdapter())) return 'No compatible graphics adapter was found, so the lighter model was used.';
        } catch (e) {
          return 'WebGPU is unavailable, so the lighter model was used.';
        }
        return '';
      }

      /* Persist large models in the Origin Private File System (streamed to disk),
         falling back to Cache Storage. A small marker file records a complete download. */
      async function modelDir() {
        try { return navigator.storage && navigator.storage.getDirectory ? await navigator.storage.getDirectory() : null; }
        catch (e) { return null; }
      }

      async function readCachedModel(url, fileName) {
        const dir = await modelDir();
        if (dir) {
          try {
            const marker = await (await (await dir.getFileHandle(fileName + '.ok')).getFile()).text();
            const file = await (await dir.getFileHandle(fileName)).getFile();
            if (String(file.size) === marker.trim()) return new Uint8Array(await file.arrayBuffer());
          } catch (e) { /* not cached yet */ }
        }
        try {
          const hit = await (await caches.open(MODEL_CACHE)).match(url);
          if (hit) return new Uint8Array(await hit.arrayBuffer());
        } catch (e) { /* Cache Storage unavailable */ }
        return null;
      }

      /* Delete earlier BiRefNet versions so a model update doesn't leave hundreds of MB behind */
      async function pruneOldModels(currentUrl, currentFile) {
        const dir = await modelDir();
        if (dir) {
          try {
            const stale = [];
            for await (const name of dir.keys()) {
              if (name.startsWith('birefnet-') && name !== currentFile && name !== currentFile + '.ok') stale.push(name);
            }
            for (const name of stale) { try { await dir.removeEntry(name); } catch (e) { /* in use */ } }
          } catch (e) { /* directory listing unsupported */ }
        }
        try {
          const cache = await caches.open(MODEL_CACHE);
          const current = new URL(currentUrl, location.href).href;
          for (const req of await cache.keys()) {
            if (/\/birefnet-[^/]*\.onnx$/.test(new URL(req.url).pathname) && req.url !== current) await cache.delete(req);
          }
        } catch (e) { /* Cache Storage unavailable */ }
      }

      /* Download a model, trying each source in turn (a CDN first, our own server as the
         fallback). With a SHA-256, a download that doesn't match is discarded and the next
         source is tried, so a third-party host can never hand us a different file. The
         first URL is the cache key, whichever source served the bytes. */
      async function fetchModel(sources, fileName, label, sha256) {
        const urls = [].concat(sources);
        const cached = await readCachedModel(urls[0], fileName);
        if (cached) return cached;
        let lastError = null;
        for (const url of urls) {
          try {
            return await downloadModel(url, urls[0], fileName, label, sha256);
          } catch (e) {
            lastError = e;
          }
        }
        throw lastError;
      }

      async function sha256Hex(bytes) {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
      }

      async function downloadModel(url, cacheKey, fileName, label, sha256) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        let stallTimer = null;
        const armStall = () => { clearTimeout(stallTimer); if (ctrl) stallTimer = setTimeout(() => ctrl.abort(), 20000); };
        armStall();
        let res;
        try { res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined); } finally { clearTimeout(stallTimer); }
        if (!res.ok || !res.body) throw new Error(`Model download failed (${res.status})`);
        const total = parseInt(res.headers.get('content-length'), 10) || 0;

        const dir = await modelDir();
        let writable = null;
        if (dir) {
          try {
            try { await dir.removeEntry(fileName + '.ok'); } catch (e) { /* no marker yet */ }
            writable = await (await dir.getFileHandle(fileName, { create: true })).createWritable();
          } catch (e) { writable = null; }
        }

        let model;
        try {
          // Write straight into one buffer so the model isn't held in memory twice
          const bytes = total ? new Uint8Array(total) : null;
          const chunks = bytes ? null : [];
          const reader = res.body.getReader();
          let loaded = 0, lastPct = -1;
          for (;;) {
            armStall();
            const { done, value } = await reader.read();
            clearTimeout(stallTimer);
            if (done) break;
            if (bytes) bytes.set(value, loaded); else chunks.push(value);
            if (writable) { try { await writable.write(value); } catch (e) { writable = null; } }
            loaded += value.length;
            const pct = total ? Math.floor((loaded / total) * 100) : 0;
            if (pct !== lastPct) {
              lastPct = pct;
              setOverlay(true, `Downloading AI model… ${pct}%`,
                `${label}: ${Math.round(loaded / 1e6)} of ${Math.round(total / 1e6)} MB. This happens once — it's saved in your browser for next time.`);
            }
          }
          if (total && loaded !== total) throw new Error('Model download was incomplete');

          model = bytes;
          if (!model) {
            model = new Uint8Array(loaded);
            let offset = 0;
            for (const c of chunks) { model.set(c, offset); offset += c.length; }
          }
          if (sha256) {
            setOverlay(true, 'Checking AI model…', 'Making sure the download is complete and genuine.');
            if (await sha256Hex(model) !== sha256) throw new Error('Model download did not match its checksum');
          }
        } catch (e) {
          if (writable) { try { await writable.abort(); } catch (err) { /* already closed */ } }
          throw e;
        }

        let saved = false;
        if (writable) {
          try {
            await writable.close();
            const marker = await (await dir.getFileHandle(fileName + '.ok', { create: true })).createWritable();
            await marker.write(String(model.length));
            await marker.close();
            saved = true;
          } catch (e) { /* storage full */ }
        }
        if (!saved) {
          try { await (await caches.open(MODEL_CACHE)).put(cacheKey, new Response(model, { headers: { 'content-type': 'application/octet-stream' } })); }
          catch (e) { /* not cacheable here — it will download again next visit */ }
        }
        return model;
      }

      async function removeWithRmbg2(source) {
        if (!rmbg2Session) {
          const reason = await webgpuReason();
          if (reason) throw skipEngine(reason);
          if (!ortMod) ortMod = await import(ORT_URL);
          let bytes = await fetchModel(RMBG2_URL, 'rmbg-2.0-webgpu-fp16.onnx', 'RMBG-2.0');
          setOverlay(true, 'Preparing AI model…', 'Loading RMBG-2.0 onto your graphics card.');
          try {
            rmbg2Session = await ortMod.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
            bytes = null;
          } catch (e) {
            const err = new Error('RMBG-2.0 could not start: ' + (e && e.message || e));
            err.persistent = true;
            throw err;
          }
        }

        setOverlay(true, 'Removing background…', 'RMBG-2.0 is analyzing your photo on your device.');
        const S = RMBG2_SIZE, plane = S * S;
        const work = document.createElement('canvas');
        work.width = S; work.height = S;
        const wx = work.getContext('2d', { willReadFrequently: true });
        wx.imageSmoothingQuality = 'high';
        wx.drawImage(source, 0, 0, S, S);
        const px = wx.getImageData(0, 0, S, S).data;
        const input = new Float32Array(3 * plane);
        for (let i = 0; i < plane; i++) {
          const p = i * 4;
          input[i] = (px[p] / 255 - RMBG2_MEAN[0]) / RMBG2_STD[0];
          input[plane + i] = (px[p + 1] / 255 - RMBG2_MEAN[1]) / RMBG2_STD[1];
          input[2 * plane + i] = (px[p + 2] / 255 - RMBG2_MEAN[2]) / RMBG2_STD[2];
        }

        let alphas;
        try {
          const feeds = { [rmbg2Session.inputNames[0]]: new ortMod.Tensor('float32', input, [1, 3, S, S]) };
          const result = await rmbg2Session.run(feeds);
          alphas = result[rmbg2Session.outputNames[0]].data;
        } catch (e) {
          rmbg2Session = null;
          const err = new Error('RMBG-2.0 failed while processing: ' + (e && e.message || e));
          err.persistent = true;
          throw err;
        }

        return applyMatte(source, alphas, S, S);
      }

      /* ---- Mask → full-resolution matte ----
         Upscales a low-resolution alpha mask smoothly to the photo's full size.
         (Guided-filter edge snapping was evaluated against RMBG-2.0 output and
         made agreement slightly worse, so a high-quality bilinear upscale is used.) */
      function applyMatte(source, alpha, mw, mh) {
        const mc = document.createElement('canvas');
        mc.width = mw; mc.height = mh;
        const mx = mc.getContext('2d');
        const md = mx.createImageData(mw, mh);
        for (let i = 0; i < mw * mh; i++) {
          const v = alpha[i];
          md.data[i * 4] = 255; md.data[i * 4 + 1] = 255; md.data[i * 4 + 2] = 255;
          md.data[i * 4 + 3] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
        }
        mx.putImageData(md, 0, 0);

        const W = source.width, H = source.height;
        const out = document.createElement('canvas');
        out.width = W; out.height = H;
        const ox = out.getContext('2d', { willReadFrequently: true });
        ox.imageSmoothingQuality = 'high';
        ox.drawImage(mc, 0, 0, W, H);
        const matte = ox.getImageData(0, 0, W, H).data;
        ox.clearRect(0, 0, W, H);
        ox.drawImage(source, 0, 0);
        const id = ox.getImageData(0, 0, W, H);
        const d = id.data;
        for (let q = 3; q < d.length; q += 4) d[q] = Math.round((d[q] * matte[q]) / 255);
        ox.putImageData(id, 0, 0);
        return out;
      }

      /* ---- Engine 0: BiRefNet (MIT) on the GPU ----
         BiRefNet is the open architecture RMBG-2.0 is built on. The full general
         model runs at its native 1024x1024 on WebGPU, re-exported with GridSample-
         based deformable convolutions so it fits in browser memory; MatMul weights
         are 4-bit (239 MB; see scripts/models/build_birefnet.py). Masks agree with
         the original PyTorch model at IoU 0.998 and with RMBG-2.0 at 0.986-0.999 on
         clear subjects. The 512 version lost low-contrast edges (a dark jacket on a
         night background) that 1024 keeps. */
      const BIREFNET = {
        // Sources in order of preference; a CDN copy can go first to save our bandwidth
        urls: ['/models/birefnet-general-1024-q4-v1.onnx'],
        sha256: '4b4d28b9e5a860730744edfd814ce458a2506b9602ae7002483b2f2a3ea7c387',
        file: 'birefnet-general-1024-q4-v1.onnx',
        size: 1024,
        mean: [0.485, 0.456, 0.406],
        std: [0.229, 0.224, 0.225]
      };
      let birefnetSession = null;

      async function removeWithBirefnet(source) {
        if (!birefnetSession) {
          const reason = await webgpuReason();
          if (reason) throw skipEngine(reason);
          if (!ortMod) ortMod = await import(ORT_URL);
          let bytes = await fetchModel(BIREFNET.urls, BIREFNET.file, 'BiRefNet', BIREFNET.sha256);
          pruneOldModels(BIREFNET.urls[0], BIREFNET.file);
          setOverlay(true, 'Preparing AI model…', 'Loading BiRefNet onto your graphics card.');
          try {
            birefnetSession = await ortMod.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
            bytes = null;
          } catch (e) {
            const err = new Error('BiRefNet could not start: ' + (e && e.message || e));
            err.persistent = true;
            throw err;
          }
        }

        setOverlay(true, 'Removing background…', 'BiRefNet is analyzing your photo on your device. This takes a few seconds, longer on older computers.');
        const S = BIREFNET.size, plane = S * S;
        const work = document.createElement('canvas');
        work.width = S; work.height = S;
        const wx = work.getContext('2d', { willReadFrequently: true });
        wx.imageSmoothingQuality = 'high';
        wx.drawImage(source, 0, 0, S, S);
        const px = wx.getImageData(0, 0, S, S).data;
        const input = new Float32Array(3 * plane);
        for (let i = 0; i < plane; i++) {
          const p = i * 4;
          input[i] = (px[p] / 255 - BIREFNET.mean[0]) / BIREFNET.std[0];
          input[plane + i] = (px[p + 1] / 255 - BIREFNET.mean[1]) / BIREFNET.std[1];
          input[2 * plane + i] = (px[p + 2] / 255 - BIREFNET.mean[2]) / BIREFNET.std[2];
        }

        let logits;
        try {
          const result = await birefnetSession.run({ [birefnetSession.inputNames[0]]: new ortMod.Tensor('float32', input, [1, 3, S, S]) });
          logits = result[birefnetSession.outputNames[0]].data;
        } catch (e) {
          birefnetSession = null;
          const err = new Error('BiRefNet failed while processing: ' + (e && e.message || e));
          err.persistent = true;
          throw err;
        }

        const alpha = new Float32Array(plane);
        for (let i = 0; i < plane; i++) alpha[i] = 1 / (1 + Math.exp(-logits[i]));
        return applyMatte(source, alpha, S, S);
      }

      /* ---- Engine 2: IMG.LY ISNet (Multi-CDN + quint8/fp16 auto-retry) ---- */
      const IMGLY_URLS = [
        'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.8/+esm',
        'https://esm.sh/@imgly/background-removal@1.5.8'
      ];
      const IMGLY_DATA_PATHS = [
        undefined,
        'https://unpkg.com/@imgly/background-removal-data@1.5.8/dist/'
      ];
      let imglyMod = null;

      async function loadImglyModule() {
        if (imglyMod) return imglyMod;
        let lastErr = null;
        for (const u of IMGLY_URLS) {
          try {
            imglyMod = await withTimeout(import(u), 20000, 'ISNet module load timed out');
            return imglyMod;
          } catch (e) { lastErr = e; }
        }
        throw lastErr || new Error('Could not load ISNet background removal library');
      }

      async function blobToDrawable(blob) {
        if (typeof createImageBitmap === 'function') {
          try { return await createImageBitmap(blob); } catch (e) { /* fallback */ }
        }
        return await new Promise((resolve, reject) => {
          const url = URL.createObjectURL(blob);
          const im = new Image();
          im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
          im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not decode cutout image')); };
          im.src = url;
        });
      }

      async function removeWithImgly(source) {
        const mod = await loadImglyModule();
        const maxSide = IS_MOBILE_BG ? 1024 : 1536;
        const srcCanvas = makeScaledCanvas(source, Math.min(Math.max(source.width, source.height), maxSide));
        const srcBlob = await P.canvasToBlob(srcCanvas, 'image/png');
        srcCanvas.width = 0; srcCanvas.height = 0;

        const lowMem = IS_MOBILE_BG || (navigator.deviceMemory && navigator.deviceMemory < 6);
        const attempts = lowMem
          ? [
              { model: 'isnet_quint8', publicPath: IMGLY_DATA_PATHS[0] },
              { model: 'isnet_quint8', publicPath: IMGLY_DATA_PATHS[1] }
            ]
          : [
              { model: 'isnet_quint8', publicPath: IMGLY_DATA_PATHS[0] },
              { model: 'isnet_fp16', publicPath: IMGLY_DATA_PATHS[0] },
              { model: 'isnet_quint8', publicPath: IMGLY_DATA_PATHS[1] }
            ];

        let resultBlob = null, lastErr = null;
        for (const cfg of attempts) {
          try {
            const opts = {
              device: 'cpu',
              model: cfg.model,
              proxyToWorker: false,
              output: { format: 'image/png' },
              progress: (key, cur, total) => {
                if (total && key && key.indexOf('fetch') === 0) {
                  setOverlay(true, `Downloading AI model… ${Math.min(100, Math.round(cur / total * 100))}%`, 'Caching fast on-device AI segmentation model once.');
                } else {
                  setOverlay(true, 'Removing background…', 'Analyzing subject edges locally in your browser.');
                }
              }
            };
            if (cfg.publicPath) opts.publicPath = cfg.publicPath;
            resultBlob = await withTimeout(mod.removeBackground(srcBlob, opts), 90000, 'ISNet processing timed out');
            if (resultBlob && resultBlob.size > 0) break;
          } catch (e) {
            lastErr = e;
            console.warn(`ISNet attempt (${cfg.model}) failed, retrying:`, e);
          }
        }
        if (!resultBlob) throw lastErr || new Error('ISNet failed to produce cutout');

        const bmp = await blobToDrawable(resultBlob);
        const out = document.createElement('canvas');
        out.width = source.width; out.height = source.height;
        out.getContext('2d').drawImage(bmp, 0, 0, source.width, source.height);
        if (bmp && typeof bmp.close === 'function') bmp.close();
        return out;
      }

      /* ---- Engine 4: Smart Local Edge-Aware Fallback (Zero Network, Always Works) ---- */
      function removeWithLocalEdgeMatte(source) {
        setOverlay(true, 'Removing background…', 'Running instant local edge-aware segmentation.');
        const small = makeScaledCanvas(source, 720);
        const w = small.width, h = small.height;
        const d = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;

        const samples = [];
        const stepX = Math.max(1, Math.floor(w / 40));
        const stepY = Math.max(1, Math.floor(h / 40));
        for (let x = 0; x < w; x += stepX) {
          for (const y of [0, 1, h - 2, h - 1]) {
            const p = (Math.max(0, Math.min(h - 1, y)) * w + x) * 4;
            samples.push([d[p], d[p + 1], d[p + 2]]);
          }
        }
        for (let y = 0; y < h; y += stepY) {
          for (const x of [0, 1, w - 2, w - 1]) {
            const p = (y * w + Math.max(0, Math.min(w - 1, x))) * 4;
            samples.push([d[p], d[p + 1], d[p + 2]]);
          }
        }

        let mr = 0, mg = 0, mb = 0;
        for (const s0 of samples) { mr += s0[0]; mg += s0[1]; mb += s0[2]; }
        mr /= samples.length; mg /= samples.length; mb /= samples.length;
        let avgSpread = 0;
        for (const s0 of samples) avgSpread += Math.hypot(s0[0] - mr, s0[1] - mg, s0[2] - mb);
        avgSpread /= samples.length;
        const thresh = Math.max(32, Math.min(82, avgSpread * 1.45 + 26));
        const threshSq = thresh * thresh;

        const visited = new Uint8Array(w * h);
        const bgMask = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let qHead = 0, qTail = 0;

        const trySeed = idx => {
          if (visited[idx]) return;
          const p = idx * 4;
          const dr = d[p] - mr, dg = d[p + 1] - mg, db = d[p + 2] - mb;
          if (dr * dr + dg * dg + db * db <= threshSq * 1.35) {
            visited[idx] = 1; bgMask[idx] = 1; queue[qTail++] = idx;
          }
        };
        for (let x = 0; x < w; x++) { trySeed(x); trySeed((h - 1) * w + x); }
        for (let y = 0; y < h; y++) { trySeed(y * w); trySeed(y * w + w - 1); }

        while (qHead < qTail) {
          const cur = queue[qHead++];
          const cx = cur % w, cy = (cur - cx) / w;
          const cp = cur * 4;
          const cr = d[cp], cg = d[cp + 1], cb = d[cp + 2];
          const neighbors = [cx > 0 ? cur - 1 : -1, cx + 1 < w ? cur + 1 : -1, cy > 0 ? cur - w : -1, cy + 1 < h ? cur + w : -1];
          for (let k = 0; k < 4; k++) {
            const ni = neighbors[k];
            if (ni < 0 || visited[ni]) continue;
            const np = ni * 4;
            const dr0 = d[np] - mr, dg0 = d[np + 1] - mg, db0 = d[np + 2] - mb;
            const dr1 = d[np] - cr, dg1 = d[np + 1] - cg, db1 = d[np + 2] - cb;
            const distBgSq = dr0 * dr0 + dg0 * dg0 + db0 * db0;
            const distAdjSq = dr1 * dr1 + dg1 * dg1 + db1 * db1;
            if (distBgSq <= threshSq || (distBgSq <= threshSq * 2.0 && distAdjSq <= 22 * 22)) {
              visited[ni] = 1; bgMask[ni] = 1; queue[qTail++] = ni;
            }
          }
        }

        const alpha = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) alpha[i] = bgMask[i] ? 0 : 1;
        const soft = Float32Array.from(alpha);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            soft[i] = (alpha[i - w - 1] + alpha[i - w] + alpha[i - w + 1] + alpha[i - 1] + alpha[i] * 2 + alpha[i + 1] + alpha[i + w - 1] + alpha[i + w] + alpha[i + w + 1]) / 10;
          }
        }
        return applyMatte(source, soft, w, h);
      }

      /* ---- Engine 3: person segmentation (last resort) ---- */
      async function removeWithBodySeg(source) {
        if (!segmenter && !net) {
          await P.loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.10.0/dist/tf.min.js');
          try {
            await P.loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/body-segmentation@1.0.2/dist/body-segmentation.min.js');
            segmenter = await bodySegmentation.createSegmenter(bodySegmentation.SupportedModels.MediaPipeSelfieSegmentation, { runtime: 'tfjs', modelType: 'general' });
          } catch (e) {
            await P.loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/body-pix@2.2.0/dist/body-pix.min.js');
            net = await bodyPix.load({ architecture: 'MobileNetV1', outputStride: 16, multiplier: 0.75, quantBytes: 2 });
          }
        }
        const small = makeScaledCanvas(source, 900);
        let mask;
        if (segmenter) {
          const people = await segmenter.segmentPeople(small);
          if (!people.length) throw new Error('No subject detected');
          const bin = await bodySegmentation.toBinaryMask(people, { r: 255, g: 255, b: 255, a: 255 }, { r: 0, g: 0, b: 0, a: 0 }, false, 0.35);
          mask = new Uint8Array(small.width * small.height);
          for (let i = 0; i < mask.length; i++) mask[i] = bin.data[i * 4] > 127 ? 1 : 0;
        } else {
          const seg = await net.segmentPerson(small, { internalResolution: 'medium', segmentationThreshold: 0.5 });
          mask = Uint8Array.from(seg.data);
        }
        const mw = small.width, mh = small.height;
        mask = dropTinyFragments(erodeOnce(fillEnclosedHoles(closeMask(mask, mw, mh, 3), mw, mh), mw, mh), mw, mh, 0.01);
        const ms = document.createElement('canvas');
        ms.width = mw; ms.height = mh;
        const msx = ms.getContext('2d');
        const mi = msx.createImageData(mw, mh);
        for (let i = 0; i < mask.length; i++) { const v = mask[i] ? 255 : 0; mi.data[i * 4] = v; mi.data[i * 4 + 1] = v; mi.data[i * 4 + 2] = v; mi.data[i * 4 + 3] = 255; }
        msx.putImageData(mi, 0, 0);
        const big = document.createElement('canvas');
        big.width = source.width; big.height = source.height;
        const bx = big.getContext('2d');
        bx.drawImage(ms, 0, 0, source.width, source.height);
        const md = bx.getImageData(0, 0, source.width, source.height).data;
        const out = document.createElement('canvas');
        out.width = source.width; out.height = source.height;
        const ox = out.getContext('2d');
        ox.drawImage(source, 0, 0);
        const id = ox.getImageData(0, 0, out.width, out.height);
        for (let p = 0; p < source.width * source.height; p++) id.data[p * 4 + 3] = Math.round(id.data[p * 4 + 3] * md[p * 4] / 255);
        ox.putImageData(id, 0, 0);
        return out;
      }

      /* ---- Foreground colour decontamination ----
         Removes the background-coloured fringe that semi-transparent edges (hair,
         fur, soft outlines) pick up from the original photo. Port of "Approximate
         Fast Foreground Colour Estimation" (Forte & Pitié, ICIP 2021) as used by
         BiRefNet's refine_foreground (MIT). Two blur-fusion passes run at a capped
         working resolution; the final colour is solved at full resolution only for
         semi-transparent pixels, so memory stays bounded on large photos. */
      function boxBlurPlanes(planes, w, h, size) {
        const r = Math.max(1, Math.floor(size / 2));
        const tmp = new Float32Array(w * h);
        for (const src of planes) {
          for (let y = 0; y < h; y++) {
            const row = y * w;
            let acc = 0;
            for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k))];
            for (let x = 0; x < w; x++) {
              tmp[row + x] = acc / (2 * r + 1);
              acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
            }
          }
          for (let x = 0; x < w; x++) {
            let acc = 0;
            for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
            for (let y = 0; y < h; y++) {
              src[y * w + x] = acc / (2 * r + 1);
              acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
            }
          }
        }
      }

      /* One blur-fusion pass. I, F, B: 3 planes each; A: alpha plane (0..1).
         Returns { F: new foreground planes, bB: blurred background planes }. */
      function blurFusion(I, F, B, A, w, h, size) {
        const n = w * h;
        const bA = Float32Array.from(A);
        const bFA = [0, 1, 2].map(c => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = F[c][i] * A[i]; return p; });
        const bBA = [0, 1, 2].map(c => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = B[c][i] * (1 - A[i]); return p; });
        boxBlurPlanes([bA, ...bFA, ...bBA], w, h, size);
        const outF = [0, 1, 2].map(() => new Float32Array(n));
        for (let c = 0; c < 3; c++) {
          const fa = bFA[c], ba = bBA[c], of = outF[c], ic = I[c];
          for (let i = 0; i < n; i++) {
            const bf = fa[i] / (bA[i] + 1e-5);
            const bb = ba[i] / (1 - bA[i] + 1e-5);
            const a = A[i];
            const v = bf + a * (ic[i] - a * bf - (1 - a) * bb);
            of[i] = v < 0 ? 0 : v > 1 ? 1 : v;
            ba[i] = bb; // keep blurred background for the caller
            fa[i] = bf;
          }
        }
        return { F: outF, bF: bFA, bB: bBA };
      }

      function decontaminate(cut, source) {
        const W = cut.width, H = cut.height;
        const scale = Math.min(1, (IS_MOBILE_BG ? 1024 : 1536) / Math.max(W, H));
        const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale)), n = w * h;

        // Working-resolution copies of the photo and the alpha matte
        const wc = document.createElement('canvas');
        wc.width = w; wc.height = h;
        const wx = wc.getContext('2d', { willReadFrequently: true });
        wx.imageSmoothingQuality = 'high';
        wx.drawImage(source, 0, 0, w, h);
        const ip = wx.getImageData(0, 0, w, h).data;
        wx.clearRect(0, 0, w, h);
        wx.drawImage(cut, 0, 0, w, h);
        const ap = wx.getImageData(0, 0, w, h).data;
        const I = [0, 1, 2].map(c => { const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = ip[i * 4 + c] / 255; return p; });
        const A = new Float32Array(n);
        for (let i = 0; i < n; i++) A[i] = ap[i * 4 + 3] / 255;

        const long = Math.max(w, h);
        const pass1 = blurFusion(I, I, I, A, w, h, Math.max(9, Math.round(long * 0.088)));
        const pass2 = blurFusion(I, pass1.F, pass1.bB, A, w, h, Math.max(3, Math.round(long * 0.006)));

        // Solve the final colour at full resolution for semi-transparent pixels only
        const cx = cut.getContext('2d', { willReadFrequently: true });
        const full = cx.getImageData(0, 0, W, H);
        const d = full.data;
        const sc = document.createElement('canvas');
        sc.width = W; sc.height = H;
        const sx = sc.getContext('2d', { willReadFrequently: true });
        sx.drawImage(source, 0, 0, W, H);
        const src = sx.getImageData(0, 0, W, H).data;
        const fx = (w - 1) / Math.max(1, W - 1), fy = (h - 1) / Math.max(1, H - 1);
        const bf = pass2.bF, bb = pass2.bB;
        for (let y = 0; y < H; y++) {
          const gy = y * fy, y0 = Math.floor(gy), y1 = Math.min(h - 1, y0 + 1), ty = gy - y0;
          for (let x = 0; x < W; x++) {
            const p = (y * W + x) * 4;
            const a8 = d[p + 3];
            if (a8 === 0 || a8 === 255) continue;
            const a = a8 / 255;
            const gx = x * fx, x0 = Math.floor(gx), x1 = Math.min(w - 1, x0 + 1), tx = gx - x0;
            const i00 = y0 * w + x0, i01 = y0 * w + x1, i10 = y1 * w + x0, i11 = y1 * w + x1;
            const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            for (let c = 0; c < 3; c++) {
              const fc = bf[c], bc = bb[c];
              const F0 = fc[i00] * w00 + fc[i01] * w01 + fc[i10] * w10 + fc[i11] * w11;
              const B0 = bc[i00] * w00 + bc[i01] * w01 + bc[i10] * w10 + bc[i11] * w11;
              const v = F0 + a * (src[p + c] / 255 - a * F0 - (1 - a) * B0);
              d[p + c] = Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * 255);
            }
          }
        }
        cx.putImageData(full, 0, 0);
      }

      /* Engines in order of preference. BiRefNet (best quality) runs on WebGPU;
         ISNet runs in every modern browser; person segmentation is the last resort.
         Engines that crash on a device (for example out of memory) are skipped there
         for two weeks. */
      const ENGINES = [
        RMBG2_IN_BROWSER && { id: 'rmbg2', label: () => 'RMBG-2.0', run: removeWithRmbg2, denoise: true },
        { id: 'birefnet', label: () => 'BiRefNet', run: removeWithBirefnet, denoise: true },
        { id: 'isnet', label: () => 'ISNet AI', run: removeWithImgly, denoise: true },
        { id: 'bodyseg', label: () => 'person segmentation', run: removeWithBodySeg, denoise: false },
        { id: 'localedge', label: () => 'local edge segmentation', run: removeWithLocalEdgeMatte, denoise: false }
      ].filter(Boolean);
      const FAIL_KEY = 'pixnivo_bg_engine_failures_v2';
      const FAIL_TTL = 24 * 3600 * 1000;
      const sessionFailures = new Set();

      function storedFailures() {
        try { return JSON.parse(localStorage.getItem(FAIL_KEY) || '{}') || {}; } catch (e) { return {}; }
      }
      function rememberFailure(id) {
        const f = storedFailures();
        f[id] = Date.now();
        try { localStorage.setItem(FAIL_KEY, JSON.stringify(f)); } catch (e) { /* storage unavailable */ }
      }
      function engineBlocked(id) {
        if (id === 'localedge') return false;
        if (sessionFailures.has(id)) return true;
        const t = storedFailures()[id];
        return !!t && Date.now() - t < FAIL_TTL;
      }

      removeBgBtn.addEventListener('click', async () => {
        if (!img || busy) return;
        busy = true;
        P.setLoading(removeBgBtn, true);
        $('replaceB').disabled = true;
        const started = performance.now();
        setOverlay(true, modelWarm ? 'Removing background…' : 'Loading AI model…', modelWarm ? '' : 'The first run downloads the AI model once; later photos are much faster.');

        let done = false, note = '', bestFallback = null;
        for (const engine of ENGINES) {
          if (engineBlocked(engine.id)) continue;
          try {
            const cut = await engine.run(img);
            if (engine.denoise) denoiseAlpha(cut);
            const visible = visibleFraction(cut);
            if (visible < 0.005 || visible > 0.998) {
              if (!bestFallback && visible > 0.0005 && visible < 0.9999) bestFallback = { cut, engine };
              continue;
            }
            setOverlay(true, 'Refining edges…', 'Cleaning colour fringes around hair and soft edges.');
            await P.nextFrame();
            try { decontaminate(cut, img); } catch (decErr) { console.warn('Decontamination skipped:', decErr); }
            rawCutout = cut;
            if (engine.id !== 'localedge') modelWarm = true;
            manualErase = null; strokeHistory = []; undoStroke.disabled = true;
            applyEdgeCleanup();
            const secs = ((performance.now() - started) / 1000).toFixed(1);
            bgHint.textContent = `Done in ${secs}s using ${engine.label()}. ${note ? note + ' ' : ''}Pick a backdrop or touch up edges below.`;
            done = true;
            break;
          } catch (err) {
            if (err && err.skip) { note = err.message; continue; }
            console.warn(`Background engine (${engine.id}) failed, trying next:`, err);
            if (err && err.persistent) { sessionFailures.add(engine.id); rememberFailure(engine.id); }
          }
        }

        if (!done && bestFallback) {
          try { decontaminate(bestFallback.cut, img); } catch (e) {}
          rawCutout = bestFallback.cut;
          manualErase = null; strokeHistory = []; undoStroke.disabled = true;
          applyEdgeCleanup();
          const secs = ((performance.now() - started) / 1000).toFixed(1);
          bgHint.textContent = `Done in ${secs}s using ${bestFallback.engine.label()}. Use the touch-up eraser below if needed.`;
          done = true;
        }

        setOverlay(false);
        busy = false;
        P.setLoading(removeBgBtn, false);
        $('replaceB').disabled = false;

        if (done) {
          blurCache = null;
          composite();
          setResultControls(true);
          P.toast('Background removed. Download your PNG or choose a new backdrop.', { type: 'success' });
        } else {
          P.toast('Could not detect a clear subject in this photo. Try an image with higher contrast between subject and background.', { type: 'error' });
        }
      });

      /* ---- Compositing ---- */
      function blurredBackground(image) {
        if (blurCache) return blurCache;
        const small = makeScaledCanvas(image, 500);
        if (ctxFilterSupported) {
          const c = document.createElement('canvas');
          c.width = small.width; c.height = small.height;
          const cx = c.getContext('2d');
          cx.drawImage(small, 0, 0);
          cx.filter = 'blur(8px)';
          cx.drawImage(small, 0, 0);
          blurCache = c;
        } else {
          blurCache = small;
        }
        return blurCache;
      }

      function composite() {
        if (!cutoutCanvas) return;
        canvas.width = img.width; canvas.height = img.height;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (blurBackground) {
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(blurredBackground(img), 0, 0, canvas.width, canvas.height);
        } else if (bgColor) {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(cutoutCanvas, 0, 0);
      }

      $('bgNoneB').addEventListener('click', () => {
        resetBackdropUi();
        composite();
      });

      document.querySelectorAll('#stage-bg .swatch[data-color]').forEach(sw => sw.addEventListener('click', () => {
        bgColor = sw.dataset.color; blurBackground = false;
        setPressed(swatches, sw);
        blurBtn.classList.remove('active'); blurBtn.setAttribute('aria-pressed', 'false');
        composite();
      }));

      $('customColorB').addEventListener('input', e => {
        bgColor = e.target.value; blurBackground = false;
        setPressed(swatches, null);
        $('customSwatchB').classList.add('active');
        blurBtn.classList.remove('active'); blurBtn.setAttribute('aria-pressed', 'false');
        composite();
      });

      blurBtn.addEventListener('click', () => {
        blurBackground = !blurBackground;
        if (blurBackground) bgColor = null;
        blurBtn.classList.toggle('active', blurBackground);
        blurBtn.setAttribute('aria-pressed', String(blurBackground));
        setPressed(swatches, blurBackground ? null : $('bgNoneB'));
        $('customSwatchB').classList.remove('active');
        composite();
      });

      $('resetB').addEventListener('click', () => {
        if (!img || busy) return;
        cutoutCanvas = null; rawCutout = null; manualErase = null; strokeHistory = [];
        undoStroke.disabled = true;
        resetBackdropUi();
        $('customSwatchB').classList.remove('active');
        setResultControls(false);
        bgHint.textContent = 'Powered by BiRefNet at full 1024-pixel detail. The first use downloads the AI model (about 240 MB) and saves it in your browser, so later photos take just seconds on most computers.';
        drawOriginal();
      });

      $('downloadB').addEventListener('click', async () => {
        if (!cutoutCanvas) return;
        try {
          const blob = await P.canvasToBlob(canvas, 'image/png');
          P.downloadBlob(blob, `${name}-no-bg.png`);
          P.toast(`Downloaded ${name}-no-bg.png (${P.formatBytes(blob.size)})`, { type: 'success' });
        } catch (err) {
          P.toast(err.message, { type: 'error' });
        }
      });
    })();

  })();
