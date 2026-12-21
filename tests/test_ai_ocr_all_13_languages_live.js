const puppeteer = require('puppeteer');

const LANG_TESTS = [
  { code: 'eng', name: 'English', sample: 'Hello PIXNIVO Document Scanner 2026', expectSub: 'PIXNIVO' },
  { code: 'spa', name: 'Spanish', sample: 'Hola mundo documento escaneado rapido', expectSub: 'Hola' },
  { code: 'fra', name: 'French', sample: 'Bonjour le monde document numerise', expectSub: 'Bonjour' },
  { code: 'deu', name: 'German', sample: 'Guten Tag Dokument Scanner Qualitat', expectSub: 'Guten' },
  { code: 'por', name: 'Portuguese', sample: 'Ola mundo documento digitalizado hoje', expectSub: 'mundo' },
  { code: 'ita', name: 'Italian', sample: 'Buongiorno documento scansionato bene', expectSub: 'Buongiorno' },
  { code: 'rus', name: 'Russian', sample: 'Привет мир сканер документов', expectSub: 'Привет' },
  { code: 'ara', name: 'Arabic', sample: 'مرحبا بكم في برنامج مسح المستندات', expectSub: 'مرحبا' },
  { code: 'hin', name: 'Hindi', sample: 'नमस्ते दुनिया दस्तावेज़ स्कैनर', expectSub: 'नमस्ते' },
  { code: 'urd', name: 'Urdu', sample: 'خوش آمدید دستاویز اسکینر', expectSub: 'آمدید' },
  { code: 'chi_sim', name: 'Chinese', sample: '你好世界文档扫描仪测试', expectSub: '你好' },
  { code: 'jpn', name: 'Japanese', sample: 'こんにちは世界ドキュメントスキャン', expectSub: 'こんにちは' },
  { code: 'kor', name: 'Korean', sample: '안녕하세요 세계 문서 스캐너', expectSub: '안녕' }
];

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });

  try {
    await page.goto('https://pixnivo.app/ai-ocr', { waitUntil: 'networkidle2' });

    const res = await page.evaluate(async (tests) => {
      const out = { ocr: [], translate: [] };

      // 1. Test /api/ocr live for ALL 13 languages
      for (const t of tests) {
        const c = document.createElement('canvas');
        c.width = 900; c.height = 180;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 42px "Segoe UI", "Noto Sans", Arial, sans-serif';
        ctx.textBaseline = 'middle';
        ctx.direction = (t.code === 'ara' || t.code === 'urd') ? 'rtl' : 'ltr';
        ctx.textAlign = (t.code === 'ara' || t.code === 'urd') ? 'right' : 'left';
        ctx.fillText(t.sample, (t.code === 'ara' || t.code === 'urd') ? 860 : 40, 90);

        const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        const fd = new FormData();
        fd.append('file', new File([blob], `sample_${t.code}.png`, { type: 'image/png' }));
        fd.append('enhance', 'none');
        fd.append('lang', t.code);

        const r = await fetch('/api/ocr', { method: 'POST', body: fd });
        const d = await r.json().catch(() => ({}));
        const txt = (d.text || '').trim();
        out.ocr.push({
          code: t.code,
          name: t.name,
          status: r.status,
          ok: r.status === 200 && txt.length >= 3,
          extracted: txt.slice(0, 80)
        });
      }

      // 2. Test /api/translate live into ALL 13 target languages
      for (const t of tests) {
        const srcText = t.code === 'eng'
          ? 'Hola mundo, esto es una prueba de documento.'
          : 'Hello world, this is a scanned document test.';
        const r = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: srcText, source_lang: 'auto', target_lang: t.code })
        });
        const d = await r.json().catch(() => ({}));
        const tr = (d.translated_text || '').trim();
        out.translate.push({
          code: t.code,
          name: t.name,
          status: r.status,
          ok: r.status === 200 && tr.length >= 3 && tr !== srcText,
          translated: tr.slice(0, 80)
        });
      }

      return out;
    }, LANG_TESTS);

    let passOcr = 0, passTr = 0;
    console.log('=== LIVE OCR RESULTS (ALL 13 LANGUAGES) ===');
    for (const r of res.ocr) {
      if (r.ok) passOcr++;
      console.log(`${r.ok ? 'PASS' : 'FAIL'} | OCR [${r.code}] ${r.name} (HTTP ${r.status}) => "${r.extracted}"`);
    }
    console.log('\n=== LIVE TRANSLATION RESULTS (ALL 13 LANGUAGES) ===');
    for (const r of res.translate) {
      if (r.ok) passTr++;
      console.log(`${r.ok ? 'PASS' : 'FAIL'} | TRANSLATE -> [${r.code}] ${r.name} (HTTP ${r.status}) => "${r.translated}"`);
    }
    console.log(`\nSUMMARY: OCR ${passOcr}/${LANG_TESTS.length} PASSED | TRANSLATE ${passTr}/${LANG_TESTS.length} PASSED`);
    if (passOcr < LANG_TESTS.length || passTr < LANG_TESTS.length) process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
