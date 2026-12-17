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
  await new Promise(r => server.listen(4295, r));
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const failures = [];

  try {
    await page.goto('http://localhost:4295/photo-editor', { waitUntil: 'networkidle2' });

    const res = await page.evaluate(async () => {
      const app = window.PixnivoStudio.app;
      const P = window.PixnivoStudio;
      const out = {};

      // 1. Straighten angle math (horizon tilted +5° -> correction -5°; building edge tilted 86° -> +4°)
      const aHoriz = P.StraightenEngine.computeStraightenAngle({ x: 0, y: 0 }, { x: 100, y: 8.75 });
      const aVert = P.StraightenEngine.computeStraightenAngle({ x: 0, y: 0 }, { x: 8.75, y: 100 });
      out.straightenAngles = { aHoriz, aVert, ok: Math.abs(aHoriz + 5) < 0.2 && Math.abs(aVert - 5) < 0.2 };

      // 2. Straighten preview + commit + history
      const histBefore = app.history.stack.length;
      app.toolManager.setTool('straighten');
      app.previewStraightenAngle(-6.5);
      app.commitStraighten();
      out.straightenCommit = {
        historyIncreased: app.history.stack.length === histBefore + 1,
        optionsVisible: document.querySelector('[data-opt-group="straighten"]').style.display === 'inline-flex'
      };

      // 3. Perspective / Keystone Transform + Commit + Cancel
      const l = app.document.getActiveLayer();
      l.ctx.fillStyle = '#ff0000';
      l.ctx.fillRect(300, 200, 400, 400);
      app.render();

      app.transformController.start('perspective');
      app.transformController.updateFromParams({ keystoneV: 25, angle: 3 });
      app.transformController.commit();
      out.perspectiveCommit = {
        activeAfterCommit: app.transformController.active === false,
        historyAdded: app.history.stack[app.history.index].name.includes('Transform')
      };

      // 4. Layer Fill + Reorder
      const layer2 = new P.Layer('Overlay Shape', app.document.width, app.document.height);
      layer2.fill = 0.5;
      layer2.blendMode = 'multiply';
      app.document.addLayer(layer2);
      app.updateLayersUI();
      const fillVal = document.getElementById('layerFillInput').value;
      app.document.moveLayer(1, 0);
      out.layerControls = { fillSynced: fillVal === '50', reordered: app.document.layers[0].name === 'Overlay Shape' };

      // 5. Save & Open .pixnivo Project Round-Trip
      app.document.dpi = 300;
      const serialized = P.ProjectIO.serialize(app.document);
      const restored = await P.ProjectIO.deserialize(serialized);
      out.projectRoundTrip = {
        validJson: serialized.includes('pixnivo-project'),
        layerCountMatches: restored.layers.length === app.document.layers.length,
        dpiPreserved: restored.dpi === 300,
        fillPreserved: restored.layers[0].fill === 0.5,
        blendPreserved: restored.layers[0].blendMode === 'multiply'
      };

      // 6. Multi-Format Export Engine (PNG, JPG, WebP, SVG, PDF)
      app.document.composite();
      const pngBlob = await P.ExportEngine.renderExportBlob(app.document.compositeCanvas, { format: 'png', width: 640, height: 360 });
      const jpgBlob = await P.ExportEngine.renderExportBlob(app.document.compositeCanvas, { format: 'jpg', width: 640, height: 360, quality: 0.85, matte: '#ffffff' });
      const webpBlob = await P.ExportEngine.renderExportBlob(app.document.compositeCanvas, { format: 'webp', width: 640, height: 360, quality: 0.85 });
      const svgBlob = await P.ExportEngine.renderExportBlob(app.document.compositeCanvas, { format: 'svg', width: 640, height: 360 });
      const pdfBlob = await P.ExportEngine.renderExportBlob(app.document.compositeCanvas, { format: 'pdf', width: 640, height: 360, dpi: 150 });

      const pngMagic = Array.from(new Uint8Array(await pngBlob.arrayBuffer()).slice(0, 4));
      const jpgMagic = Array.from(new Uint8Array(await jpgBlob.arrayBuffer()).slice(0, 3));
      const svgText = await svgBlob.text();
      const pdfHead = new TextDecoder().decode(new Uint8Array(await pdfBlob.arrayBuffer()).slice(0, 8));

      out.exports = {
        pngOk: pngMagic[0] === 0x89 && pngMagic[1] === 0x50 && pngBlob.size > 100,
        jpgOk: jpgMagic[0] === 0xFF && jpgMagic[1] === 0xD8 && jpgBlob.size > 100,
        webpOk: webpBlob && webpBlob.size > 50,
        svgOk: svgText.includes('<svg') && svgText.includes('width="640"'),
        pdfOk: pdfHead.startsWith('%PDF-1.4') && pdfBlob.size > 500
      };

      // 7. New Document Transparent Background
      app.newDocument(800, 600, 'TransparentTest', 'transparent');
      const px = app.document.layers[0].ctx.getImageData(10, 10, 1, 1).data;
      out.transparentNewDoc = { w: app.document.width, h: app.document.height, alphaZero: px[3] === 0 };

      return out;
    });

    console.log('V2.6 UPGRADE TEST RESULTS:', JSON.stringify(res, null, 2));
    if (!res.straightenAngles.ok) failures.push('Straighten angle math failed');
    if (!res.straightenCommit.historyIncreased || !res.straightenCommit.optionsVisible) failures.push('Straighten commit/options failed');
    if (!res.perspectiveCommit.activeAfterCommit || !res.perspectiveCommit.historyAdded) failures.push('Perspective commit failed');
    if (!res.layerControls.fillSynced || !res.layerControls.reordered) failures.push('Layer Fill/Reorder failed');
    if (!res.projectRoundTrip.layerCountMatches || !res.projectRoundTrip.dpiPreserved || !res.projectRoundTrip.fillPreserved) failures.push('Project Save/Open round-trip failed');
    if (!res.exports.pngOk || !res.exports.jpgOk || !res.exports.webpOk || !res.exports.svgOk || !res.exports.pdfOk) failures.push('Multi-format export failed');
    if (!res.transparentNewDoc.alphaZero) failures.push('Transparent New Document failed');
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error('FAILED:', failures);
    process.exit(1);
  }
  console.log('ALL V2.6 PHOTO STUDIO PRO UPGRADE TESTS PASSED (0 FAILURES)!');
})();
