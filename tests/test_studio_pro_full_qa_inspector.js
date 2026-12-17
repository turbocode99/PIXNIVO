const fs = require('fs');
const path = require('path');
const http = require('http');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg'
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  let fp = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(fp) && fs.existsSync(fp + '.html')) fp += '.html';
  if (!fs.existsSync(fp)) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(4298, r));
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(err.message));

  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    await page.goto('http://localhost:4298/photo-editor', { waitUntil: 'networkidle2' });

    const qa = await page.evaluate(async () => {
      const app = window.PixnivoStudio.app;
      const P = window.PixnivoStudio;
      const out = {};

      const getPx = (x, y) => {
        const d = app.mainCanvas.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      };
      const getLayerPx = (layer, x, y) => {
        const d = layer.ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
      };
      const ev = (extra = {}) => ({ altKey: false, shiftKey: false, ctrlKey: false, button: 0, pressure: 0.5, ...extra });

      window.prompt = () => 'PIXNIVO QA';

      // ========================================================
      // 1. HISTORY PANEL AUTO-SYNC & CLICK-TO-RESTORE
      // ========================================================
      const histDomInit = document.querySelectorAll('#historyList .history-item').length;
      document.getElementById('menuLayerNew').click();
      const histDomAfterLayer = document.querySelectorAll('#historyList .history-item').length;
      const layersAfterNew = app.document.layers.length;
      document.querySelectorAll('#historyList .history-item')[0].click();
      const layersAfterRestore = app.document.layers.length;
      out.historySync = {
        ok: histDomInit >= 1 && histDomAfterLayer > histDomInit && layersAfterNew === 2 && layersAfterRestore === 1,
        detail: `init=${histDomInit}, afterLayer=${histDomAfterLayer}, layers=${layersAfterNew}->${layersAfterRestore}`
      };

      // ========================================================
      // 2. ALL 21 NEWLY WIRED MENU BUTTONS + CONSTRAIN PROPORTIONS
      // ========================================================
      document.getElementById('menuLayerNew').click();
      const cntNew = app.document.layers.length;
      document.getElementById('menuLayerDup').click();
      const cntDup = app.document.layers.length;
      document.getElementById('menuLayerMerge').click();
      const cntMerge = app.document.layers.length;
      document.getElementById('menuLayerDelete').click();
      const cntDel = app.document.layers.length;
      document.getElementById('menuLayerNew').click();
      document.getElementById('menuLayerFlatten').click();
      const cntFlat = app.document.layers.length;
      out.layerMenus = {
        ok: cntNew === 2 && cntDup === 3 && cntMerge === 2 && cntDel === 1 && cntFlat === 1,
        detail: `new=${cntNew}, dup=${cntDup}, merge=${cntMerge}, del=${cntDel}, flat=${cntFlat}`
      };

      const bg = app.document.getActiveLayer();
      bg.ctx.fillStyle = '#cc4422';
      bg.ctx.fillRect(0, 0, app.document.width, app.document.height);
      bg.ctx.fillStyle = '#2288ee';
      bg.ctx.fillRect(100, 100, 300, 300);
      app.render();

      const pxBeforeInv = getPx(50, 50);
      document.getElementById('menuImgInvert').click();
      const pxAfterInv = getPx(50, 50);
      document.getElementById('menuImgBW').click();
      const pxAfterBW = getPx(50, 50);
      const isGray = Math.abs(pxAfterBW[0] - pxAfterBW[1]) <= 2 && Math.abs(pxAfterBW[1] - pxAfterBW[2]) <= 2;
      out.imgMenus = {
        ok: pxAfterInv[0] !== pxBeforeInv[0] && isGray,
        detail: `before=${pxBeforeInv.slice(0,3)} inv=${pxAfterInv.slice(0,3)} bw=${pxAfterBW.slice(0,3)}`
      };

      const histBeforeFilters = app.history.stack.length;
      const filterIds = [
        'menuImgAutoEnhance', 'menuImgPortrait',
        'menuFilterMotion', 'menuFilterRadial', 'menuFilterNoise',
        'menuFilterDenoise', 'menuFilterEmboss', 'menuFilterFlare'
      ];
      for (const id of filterIds) {
        document.getElementById(id).click();
      }
      const histAfterFilters = app.history.stack.length;
      out.filterMenus = {
        ok: histAfterFilters >= histBeforeFilters + filterIds.length,
        detail: `history ${histBeforeFilters} -> ${histAfterFilters} (+${histAfterFilters - histBeforeFilters})`
      };

      // View Menus: Rulers, Grid, Snap
      const rulerTop = document.querySelector('.ruler-top');
      const rulerDispBefore = getComputedStyle(rulerTop).display;
      document.getElementById('menuViewRulers').click();
      const rulerDispAfter = rulerTop.style.display;
      document.getElementById('menuViewRulers').click();

      const gridBefore = app.showGrid;
      document.getElementById('menuViewGrid').click();
      const gridAfter = app.showGrid;
      document.getElementById('menuViewGrid').click();

      const snapBefore = app.document.snapToGrid;
      document.getElementById('menuViewSnap').click();
      const snapAfter = app.document.snapToGrid;
      out.viewMenus = {
        ok: rulerDispAfter === 'none' && gridAfter === !gridBefore && snapAfter === !snapBefore,
        detail: `ruler=${rulerDispBefore}->${rulerDispAfter}, grid=${gridBefore}->${gridAfter}, snap=${snapBefore}->${snapAfter}`
      };

      // Constrain Proportions in Image Size modal
      document.getElementById('menuImgImageSize').click();
      const wIn = document.getElementById('inputImageWidth');
      const hIn = document.getElementById('inputImageHeight');
      const origW = parseInt(wIn.value, 10);
      const origH = parseInt(hIn.value, 10);
      document.getElementById('chkConstrainProportions').checked = true;
      wIn.value = String(Math.round(origW / 2));
      wIn.dispatchEvent(new Event('input'));
      const newH = parseInt(hIn.value, 10);
      document.getElementById('modalImageSize').hidden = true;
      out.constrainProportions = {
        ok: Math.abs(newH - Math.round(origH / 2)) <= 2,
        detail: `${origW}x${origH} -> ${wIn.value}x${newH}`
      };

      // ========================================================
      // 3. MOVE TOOL (LIVE RENDER + HISTORY)
      // ========================================================
      app.newDocument(800, 600, '#ffffff');
      const moveLayer = new P.Layer('RedBox', 800, 600);
      moveLayer.ctx.fillStyle = '#ff0000';
      moveLayer.ctx.fillRect(100, 100, 80, 80);
      app.document.addLayer(moveLayer);
      app.render();

      const histBeforeMove = app.history.stack.length;
      app.toolManager.setTool('move');
      app.toolManager.onPointerDown(ev(), { x: 140, y: 140 });
      app.toolManager.onPointerMove(ev(), { x: 340, y: 240 });
      const liveMovedPx = getPx(340, 240);
      app.toolManager.onPointerUp(ev(), { x: 340, y: 240 });
      out.moveTool = {
        ok: moveLayer.x === 200 && moveLayer.y === 100 && liveMovedPx[0] > 200 && liveMovedPx[1] < 50 && app.history.stack.length === histBeforeMove + 1,
        detail: `offset=(${moveLayer.x},${moveLayer.y}), livePx=${liveMovedPx.slice(0,3)}, hist=+${app.history.stack.length - histBeforeMove}`
      };

      // ========================================================
      // 4. CLONE STAMP TOOL (FIXED INVERTED SIGN BUG!)
      // ========================================================
      app.newDocument(800, 600, '#ffffff');
      const cloneL = app.document.getActiveLayer();
      cloneL.ctx.fillStyle = '#00ff00';
      cloneL.ctx.fillRect(150, 150, 100, 100);
      app.render();

      app.toolManager.setTool('clone');
      app.toolManager.brush.size = 40;
      app.toolManager.onPointerDown(ev({ altKey: true }), { x: 200, y: 200 });
      app.toolManager.onPointerUp(ev({ altKey: true }), { x: 200, y: 200 });
      app.toolManager.onPointerDown(ev(), { x: 500, y: 200 });
      app.toolManager.onPointerMove(ev(), { x: 510, y: 200 });
      const clonedPx = getPx(500, 200);
      app.toolManager.onPointerUp(ev(), { x: 510, y: 200 });
      out.cloneStamp = {
        ok: clonedPx[1] > 200 && clonedPx[0] < 60 && clonedPx[2] < 60,
        detail: `clonedPx@(500,200)=${clonedPx.slice(0,3)}`
      };

      // ========================================================
      // 5. SPOT HEALING BRUSH
      // ========================================================
      app.newDocument(800, 600, '#c8c8c8');
      const healL = app.document.getActiveLayer();
      healL.ctx.fillStyle = '#000000';
      healL.ctx.fillRect(396, 296, 8, 8);
      app.render();
      const beforeHeal = getPx(400, 300)[0];
      app.toolManager.setTool('heal');
      app.toolManager.brush.size = 30;
      app.toolManager.onPointerDown(ev(), { x: 400, y: 300 });
      app.toolManager.onPointerUp(ev(), { x: 400, y: 300 });
      const afterHeal = getPx(400, 300)[0];
      out.spotHeal = {
        ok: beforeHeal < 20 && afterHeal > 120,
        detail: `luminance ${beforeHeal} -> ${afterHeal}`
      };

      // ========================================================
      // 6. PAINT BUCKET (IMMEDIATE RENDER + FLOOD FILL)
      // ========================================================
      app.newDocument(800, 600, '#ffffff');
      const bktL = app.document.getActiveLayer();
      bktL.ctx.strokeStyle = '#000000';
      bktL.ctx.lineWidth = 4;
      bktL.ctx.strokeRect(100, 100, 150, 150);
      app.render();

      app.toolManager.setTool('bucket');
      app.fgColor = '#0000ff';
      app.toolManager.onPointerDown(ev(), { x: 175, y: 175 });
      app.toolManager.onPointerUp(ev(), { x: 175, y: 175 });
      const insidePx = getPx(175, 175);
      const outsidePx = getPx(50, 50);
      out.paintBucket = {
        ok: insidePx[2] > 220 && insidePx[0] < 30 && outsidePx[0] > 240 && outsidePx[1] > 240,
        detail: `inside=${insidePx.slice(0,3)}, outside=${outsidePx.slice(0,3)}`
      };

      // ========================================================
      // 7. ALL 6 SHAPE TYPES (rect, rounded_rect, ellipse, polygon, star, line)
      // ========================================================
      const shapeTypes = ['rect', 'rounded_rect', 'ellipse', 'polygon', 'star', 'line'];
      const shapeOk = {};
      app.toolManager.setTool('shape');
      app.fgColor = '#ff5500';
      for (const st of shapeTypes) {
        app.newDocument(400, 300, '#ffffff');
        const sel = document.getElementById('shapeTypeSelect');
        sel.value = st;
        sel.dispatchEvent(new Event('change'));
        app.toolManager.onPointerDown(ev(), { x: 80, y: 60 });
        app.toolManager.onPointerMove(ev(), { x: 320, y: 240 });
        const hasPreview = !!app.toolManager.dragPreview;
        app.toolManager.onPointerUp(ev(), { x: 320, y: 240 });
        const cPx = getPx(200, 150);
        shapeOk[st] = hasPreview && cPx[0] > 200 && cPx[2] < 80;
      }
      out.shapesAll6 = {
        ok: Object.values(shapeOk).every(Boolean),
        detail: JSON.stringify(shapeOk)
      };

      // ========================================================
      // 8. GRADIENT TOOL
      // ========================================================
      app.newDocument(400, 300, '#ffffff');
      app.toolManager.setTool('gradient');
      app.fgColor = '#ff0000';
      app.bgColor = '#0000ff';
      app.toolManager.onPointerDown(ev(), { x: 0, y: 150 });
      app.toolManager.onPointerMove(ev(), { x: 400, y: 150 });
      app.toolManager.onPointerUp(ev(), { x: 400, y: 150 });
      const gStart = getPx(10, 150);
      const gEnd = getPx(390, 150);
      out.gradientTool = {
        ok: gStart[0] > 200 && gStart[2] < 60 && gEnd[2] > 200 && gEnd[0] < 60,
        detail: `start=${gStart.slice(0,3)}, end=${gEnd.slice(0,3)}`
      };

      // ========================================================
      // 9. PEN TOOL (ADD POINTS + ENTER COMMITS STROKE)
      // ========================================================
      app.newDocument(400, 300, '#ffffff');
      app.toolManager.setTool('pen');
      app.fgColor = '#111111';
      app.toolManager.shape.strokeWidth = 10;
      app.toolManager.onPointerDown(ev(), { x: 50, y: 150 });
      app.toolManager.onPointerUp(ev(), { x: 50, y: 150 });
      app.toolManager.onPointerDown(ev(), { x: 350, y: 150 });
      app.toolManager.onPointerUp(ev(), { x: 350, y: 150 });
      const ptsBeforeCommit = app.toolManager.pen.points.length;
      app.toolManager.commitPenPath(false);
      const penMidPx = getPx(200, 150);
      out.penTool = {
        ok: ptsBeforeCommit === 2 && app.toolManager.pen.points.length === 0 && penMidPx[0] < 50,
        detail: `pts=${ptsBeforeCommit}, midPx=${penMidPx.slice(0,3)}`
      };

      // ========================================================
      // 10. MAGIC WAND (CONTIGUOUS FLOOD-FILL MASK)
      // ========================================================
      app.newDocument(400, 300, '#ffffff');
      const mwL = app.document.getActiveLayer();
      mwL.ctx.fillStyle = '#ff0000';
      mwL.ctx.fillRect(30, 30, 80, 80);   // Island 1
      mwL.ctx.fillRect(250, 30, 80, 80);  // Island 2 (disconnected!)
      app.render();

      app.toolManager.setTool('magic_wand');
      app.toolManager.onPointerDown(ev(), { x: 70, y: 70 });
      app.toolManager.onPointerUp(ev(), { x: 70, y: 70 });
      const mCtx = app.toolManager.selectionMaskCanvas.getContext('2d');
      const island1Alpha = mCtx.getImageData(70, 70, 1, 1).data[3];
      const island2Alpha = mCtx.getImageData(290, 70, 1, 1).data[3];
      const bgAlpha = mCtx.getImageData(180, 70, 1, 1).data[3];
      out.magicWand = {
        ok: island1Alpha === 255 && island2Alpha === 0 && bgAlpha === 0,
        detail: `island1=${island1Alpha}, island2=${island2Alpha}, bg=${bgAlpha}`
      };

      // ========================================================
      // 11. MARQUEE ELLIPSE (TRUE ELLIPTICAL MASK)
      // ========================================================
      app.toolManager.setTool('marquee_ellipse');
      app.toolManager.onPointerDown(ev(), { x: 100, y: 50 });
      app.toolManager.onPointerMove(ev(), { x: 300, y: 250 });
      app.toolManager.onPointerUp(ev(), { x: 300, y: 250 });
      const eCtx = app.toolManager.selectionMaskCanvas.getContext('2d');
      const eCenter = eCtx.getImageData(200, 150, 1, 1).data[3];
      const eCorner = eCtx.getImageData(102, 52, 1, 1).data[3];
      out.marqueeEllipse = {
        ok: app.toolManager.selectionShape === 'ellipse' && eCenter === 255 && eCorner === 0,
        detail: `shape=${app.toolManager.selectionShape}, center=${eCenter}, corner=${eCorner}`
      };
      app.toolManager.clearSelection();

      // ========================================================
      // 12. TEXT TOOL (IMMEDIATE RENDER)
      // ========================================================
      app.newDocument(400, 300, '#ffffff');
      app.toolManager.setTool('text');
      app.fgColor = '#000000';
      app.toolManager.onPointerDown(ev(), { x: 50, y: 150 });
      app.toolManager.onPointerUp(ev(), { x: 50, y: 150 });
      const textLayerAdded = app.document.layers.some(l => l.type === 'text');
      const imgData = app.mainCanvas.getContext('2d').getImageData(40, 100, 300, 80).data;
      let darkPixels = 0;
      for (let i = 0; i < imgData.length; i += 4) if (imgData[i] < 100) darkPixels++;
      out.textTool = {
        ok: textLayerAdded && darkPixels > 20,
        detail: `textLayer=${textLayerAdded}, darkPixels=${darkPixels}`
      };

      // ========================================================
      // 13. EYEDROPPER, BRUSH, ERASER, ZOOM
      // ========================================================
      app.newDocument(400, 300, '#ffffff');
      const miscL = app.document.getActiveLayer();
      miscL.ctx.fillStyle = '#ff00aa';
      miscL.ctx.fillRect(10, 10, 40, 40);
      app.render();

      app.toolManager.setTool('eyedropper');
      app.toolManager.onPointerDown(ev(), { x: 25, y: 25 });
      app.toolManager.onPointerUp(ev(), { x: 25, y: 25 });
      const picked = app.fgColor.toLowerCase();

      app.toolManager.setTool('brush');
      app.toolManager.brush.size = 20;
      app.toolManager.onPointerDown(ev(), { x: 200, y: 150 });
      app.toolManager.onPointerMove(ev(), { x: 240, y: 150 });
      app.toolManager.onPointerUp(ev(), { x: 240, y: 150 });
      const brushPx = getPx(220, 150);

      app.toolManager.setTool('eraser');
      app.toolManager.brush.size = 30;
      app.toolManager.onPointerDown(ev(), { x: 220, y: 150 });
      app.toolManager.onPointerUp(ev(), { x: 220, y: 150 });
      const erasedAlpha = getLayerPx(miscL, 220, 150)[3];

      const zoomBefore = app.zoom;
      app.toolManager.setTool('zoom');
      const vp = document.getElementById('canvasViewport');
      const vRect = vp.getBoundingClientRect();
      vp.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, clientX: vRect.left + vRect.width / 2, clientY: vRect.top + vRect.height / 2, button: 0
      }));
      const zoomAfter = app.zoom;

      out.coreTools = {
        ok: picked === '#ff00aa' && brushPx[0] > 200 && brushPx[2] > 140 && erasedAlpha < 50 && zoomAfter > zoomBefore,
        detail: `picked=${picked}, brush=${brushPx.slice(0,3)}, erasedA=${erasedAlpha}, zoom=${zoomBefore.toFixed(2)}->${zoomAfter.toFixed(2)}`
      };

      // ========================================================
      // 14. ERASER BRUSH MODE TOGGLE, OPTIONS SYNC & MAGIC ERASER
      // ========================================================
      app.newDocument(400, 300, '#ffffff');
      const erL = app.document.getActiveLayer();
      erL.ctx.fillStyle = '#cc2222';
      erL.ctx.fillRect(40, 40, 80, 80);   // Island 1
      erL.ctx.fillRect(240, 40, 80, 80);  // Island 2
      app.render();

      // Switch to Eraser via top Brush Options Bar toggle
      document.getElementById('btnModeEraser').click();
      const eraserBtnActive = document.getElementById('btnModeEraser').classList.contains('active');
      const szIn = document.getElementById('brushSizeInput');
      szIn.value = '60'; szIn.dispatchEvent(new Event('input'));
      const shSel = document.getElementById('brushShapeSelect');
      shSel.value = 'square'; shSel.dispatchEvent(new Event('change'));
      const eraserSynced = app.toolManager.eraser.size === 60 && app.toolManager.eraser.shape === 'square';

      // Erase a square patch at (280, 80) on Island 2
      app.toolManager.onPointerDown(ev(), { x: 280, y: 80 });
      app.toolManager.onPointerUp(ev(), { x: 280, y: 80 });
      const erasedSquareAlpha = getLayerPx(erL, 280, 80)[3];

      // Magic Eraser on Island 1 -> erases Island 1 only, NOT remaining corner of Island 2
      const histBeforeMagic = app.history.stack.length;
      document.getElementById('btnModeMagicEraser').click();
      app.toolManager.onPointerDown(ev(), { x: 80, y: 80 });
      app.toolManager.onPointerUp(ev(), { x: 80, y: 80 });
      const island1ErasedA = getLayerPx(erL, 80, 80)[3];
      const island2CornerA = getLayerPx(erL, 245, 45)[3];
      const magicHistAdded = app.history.stack.length === histBeforeMagic + 1;

      out.eraserSuite = {
        ok: eraserBtnActive && eraserSynced && erasedSquareAlpha === 0 && island1ErasedA === 0 && island2CornerA === 255 && magicHistAdded,
        detail: `btn=${eraserBtnActive}, sync=${eraserSynced}, sqA=${erasedSquareAlpha}, m1A=${island1ErasedA}, m2CornerA=${island2CornerA}, hist=${magicHistAdded}`
      };

      return out;
    });

    for (const [k, v] of Object.entries(qa)) {
      check(k, v.ok, v.detail);
    }
    check('zeroConsoleErrors', consoleErrors.length === 0, consoleErrors.join('; '));
    check('zeroPageErrors', pageErrors.length === 0, pageErrors.join('; '));

    const failed = results.filter(r => !r.ok);
    console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} PASSED`);
    if (failed.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
})();
