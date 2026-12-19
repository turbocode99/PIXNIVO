const fs = require('fs');
const path = require('path');
const os = require('os');
const client = require('../scripts/indexnow-client');

const ROOT = path.resolve(__dirname, '..');
const EXPECTED_KEY = '33d9aefc84cb4604ad787344bb51a396';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' — ' + detail : ''}`);
}

const silentLogger = { log: () => {}, warn: () => {}, error: () => {} };

(async () => {
  // 1. Key file exists in root & contains exact key with no BOM
  const keyPath = path.join(ROOT, `${EXPECTED_KEY}.txt`);
  const rawBuf = fs.readFileSync(keyPath);
  const hasBom = rawBuf[0] === 0xEF && rawBuf[1] === 0xBB && rawBuf[2] === 0xBF;
  const keyText = rawBuf.toString('utf8');
  check('keyFileExactUtf8', !hasBom && keyText === EXPECTED_KEY && client.DEFAULT_KEY === EXPECTED_KEY, `len=${keyText.length}, bom=${hasBom}`);

  // 2. Intelligent SEO URL Filtering (including local noindex detection)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixnivo-indexnow-'));
  fs.writeFileSync(path.join(tmpDir, 'secret-draft.html'), '<!doctype html><html><head><meta name="robots" content="noindex, nofollow"></head><body></body></html>');
  fs.writeFileSync(path.join(tmpDir, 'valid-page.html'), '<!doctype html><html><head><meta name="robots" content="index, follow"></head><body></body></html>');

  const mixed = [
    'https://pixnivo.app/valid-page',
    'https://pixnivo.app/valid-page',                // duplicate
    'https://pixnivo.app/secret-draft',              // noindex
    'http://pixnivo.app/valid-page',                 // non-https
    'https://staging.pixnivo.app/valid-page',        // wrong host
    'https://pixnivo.app/admin',                     // admin
    'https://pixnivo.app/admin.html',                // admin.html
    'https://pixnivo.app/api/v1/pdf/merge',          // internal API
    'https://pixnivo.app/post',                      // disallowed
    'https://pixnivo.app/guides/?category=Image',    // query params
    'https://pixnivo.app/pdf-tools#merge',           // hash fragment
    'https://pixnivo.app/pdf-tools.html',            // non-canonical .html
    'not-a-valid-url'                                // malformed
  ];
  const filtered = client.filterEligibleUrls(mixed, { rootDir: tmpDir });
  check('seoFiltering',
    filtered.accepted.length === 1 && filtered.accepted[0] === 'https://pixnivo.app/valid-page' && filtered.rejected.length === 12,
    `accepted=${filtered.accepted.length}, rejected=${filtered.rejected.length}`
  );
  fs.rmSync(tmpDir, { recursive: true, force: true });

  // 3. Git Delta Detection: Added (new), Modified (updated), Deleted (removed), plus non-public ignored
  const delta = client.detectGitDeltaUrls('HEAD~1', 'HEAD', {
    rootDir: ROOT,
    checkLocalNoindex: false,
    mockDiffLines: [
      'A\tguides/brand-new-exif-article/index.html',
      'M\texif-metadata-viewer-remover.html',
      'D\tguides/retired-article/index.html',
      'M\tadmin.html',
      'M\tassets/css/main.css',
      'A\tscripts/helper.js'
    ]
  });
  check('deltaNewUpdatedDeleted',
    delta.added.includes('https://pixnivo.app/guides/brand-new-exif-article/') &&
    delta.modified.includes('https://pixnivo.app/exif-metadata-viewer-remover') &&
    delta.deleted.includes('https://pixnivo.app/guides/retired-article/') &&
    delta.accepted.length === 3,
    `accepted=${JSON.stringify(delta.accepted)}`
  );

  // 4. Retry on 429 then succeed on 202 + verify exact JSON payload structure
  let attempts429 = 0;
  let capturedPayload = null;
  const mockFetchRetry = async (url, opts) => {
    if (opts.method === 'GET') {
      return { status: 200, text: async () => EXPECTED_KEY };
    }
    attempts429++;
    capturedPayload = JSON.parse(opts.body);
    if (attempts429 === 1) return { status: 429, text: async () => 'Too Many Requests' };
    return { status: 202, text: async () => '' };
  };
  const retryRes = await client.submitUrls(delta.accepted, {
    deletedUrls: delta.deleted,
    checkLocalNoindex: false,
    retryDelayMs: 10,
    fetchImpl: mockFetchRetry,
    logger: silentLogger
  });
  check('apiRetry429Then202',
    retryRes.ok && attempts429 === 2 && retryRes.submittedCount === 3 &&
    capturedPayload.host === 'pixnivo.app' &&
    capturedPayload.key === EXPECTED_KEY &&
    capturedPayload.keyLocation === `https://pixnivo.app/${EXPECTED_KEY}.txt` &&
    capturedPayload.urlList.length === 3,
    `attempts=${attempts429}, status=${retryRes.batches[0]?.status}`
  );

  // 5. Non-retryable 403 error handled cleanly without retrying
  let attempts403 = 0;
  const mockFetch403 = async (url, opts) => {
    if (opts.method === 'GET') return { status: 200, text: async () => EXPECTED_KEY };
    attempts403++;
    return { status: 403, text: async () => 'Invalid key' };
  };
  const errRes = await client.submitUrls(['https://pixnivo.app/'], {
    checkLocalNoindex: false,
    retryDelayMs: 5,
    fetchImpl: mockFetch403,
    logger: silentLogger
  });
  check('api403ErrorHandling', !errRes.ok && attempts403 === 1 && errRes.batches[0]?.status === 403, `attempts=${attempts403}, status=${errRes.batches[0]?.status}`);

  // 6. Sitemap parsing reads all canonical URLs cleanly
  const sm = client.readSitemapUrls(path.join(ROOT, 'sitemap.xml'), { rootDir: ROOT });
  check('sitemapParsing', sm.accepted.length >= 150 && sm.rejected.length === 0, `accepted=${sm.accepted.length}, rejected=${sm.rejected.length}`);

  const failed = results.filter(r => !r.ok);
  console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} PASSED`);
  if (failed.length > 0) process.exit(1);
})();
