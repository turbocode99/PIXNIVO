/**
 * PIXNIVO Production IndexNow Client & Intelligent SEO URL Filter
 * Zero external dependencies — uses native Node.js (fs, path, child_process, fetch).
 *
 * Official API: https://api.indexnow.org/indexnow
 * Env configuration (optional):
 *   INDEXNOW_KEY       (default: 33d9aefc84cb4604ad787344bb51a396)
 *   INDEXNOW_HOST      (default: pixnivo.app)
 *   INDEXNOW_ENDPOINT  (default: https://api.indexnow.org/indexnow)
 *   INDEXNOW_DRY_RUN   (default: false)
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DEFAULT_HOST = (process.env.INDEXNOW_HOST || 'pixnivo.app').trim();
const DEFAULT_KEY = (process.env.INDEXNOW_KEY || '33d9aefc84cb4604ad787344bb51a396').trim();
const DEFAULT_ENDPOINT = (process.env.INDEXNOW_ENDPOINT || 'https://api.indexnow.org/indexnow').trim();
const MAX_BATCH_SIZE = 10000;

// Paths that must NEVER be submitted to IndexNow
const DISALLOWED_PREFIXES = [
  '/admin',
  '/api/',
  '/post',
  '/scripts/',
  '/tests/',
  '/backend/',
  '/content/',
  '/assets/',
  '/draft',
  '/preview',
  '/tmp/',
  '/404'
];

const DISALLOWED_EXACT = new Set([
  '/admin',
  '/admin.html',
  '/post',
  '/post.html',
  '/404.html',
  '/barcode-tools.html',
  '/index.html'
]);

/**
 * Convert a repo-relative file path to its canonical HTTPS URL on Pixnivo,
 * or return null if the file is not a publicly indexable HTML page.
 */
function repoPathToCanonicalUrl(relPath, host = DEFAULT_HOST) {
  if (!relPath) return null;
  const normalized = String(relPath).replace(/\\/g, '/').replace(/^\.\//, '');

  // Only HTML pages represent public URLs
  if (!normalized.endsWith('.html')) return null;

  // Reject non-root private directories (except guides/<slug>/index.html and guides/index.html)
  if (normalized.includes('/')) {
    if (normalized === 'guides/index.html') {
      return `https://${host}/guides/`;
    }
    const m = normalized.match(/^guides\/([a-z0-9-]+)\/index\.html$/);
    if (m) {
      return `https://${host}/guides/${m[1]}/`;
    }
    return null;
  }

  // Root-level HTML files
  if (normalized === 'index.html') {
    return `https://${host}/`;
  }
  const base = normalized.slice(0, -5); // strip .html
  const route = `/${base}`;
  if (DISALLOWED_EXACT.has(route) || DISALLOWED_EXACT.has(`/${normalized}`)) {
    return null;
  }
  return `https://${host}${route}`;
}

/**
 * Map a canonical URL back to its local HTML file path in the repo (if it exists).
 */
function canonicalUrlToLocalFile(urlStr, rootDir) {
  try {
    const u = new URL(urlStr);
    const p = u.pathname;
    if (p === '/') return path.join(rootDir, 'index.html');
    if (p.endsWith('/')) {
      return path.join(rootDir, p.slice(1), 'index.html');
    }
    return path.join(rootDir, `${p.slice(1)}.html`);
  } catch (_) {
    return null;
  }
}

/**
 * Check if an existing local HTML file contains a `noindex` robots directive.
 */
function hasNoindexMeta(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  try {
    const head = fs.readFileSync(filePath, 'utf8').slice(0, 6000);
    return /<meta\s+[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(head) ||
           /<meta\s+[^>]*content=["'][^"']*noindex[^"']*["'][^>]*name=["']robots["']/i.test(head);
  } catch (_) {
    return false;
  }
}

/**
 * Validate and filter a list of candidate URLs according to strict SEO rules:
 *  - Must be HTTPS on the exact canonical host
 *  - No query params, no hash fragments
 *  - No admin, API, draft, internal, or disallowed paths
 *  - No `.html` non-canonical duplicates
 *  - No pages with `<meta name="robots" content="noindex">` (unless deleted)
 *  - Strictly deduplicated
 */
function filterEligibleUrls(rawUrls, options = {}) {
  const host = options.host || DEFAULT_HOST;
  const rootDir = options.rootDir || path.resolve(__dirname, '..');
  const deletedUrls = new Set(options.deletedUrls || []);

  const accepted = [];
  const rejected = [];
  const seen = new Set();

  for (const raw of rawUrls || []) {
    const str = String(raw || '').trim();
    if (!str) continue;

    let parsed;
    try {
      parsed = new URL(str);
    } catch (_) {
      rejected.push({ url: str, reason: 'malformed_url' });
      continue;
    }

    if (parsed.protocol !== 'https:') {
      rejected.push({ url: str, reason: 'non_https' });
      continue;
    }
    if (parsed.hostname.toLowerCase() !== host.toLowerCase()) {
      rejected.push({ url: str, reason: 'wrong_host' });
      continue;
    }
    if (parsed.search) {
      rejected.push({ url: str, reason: 'has_query_params' });
      continue;
    }
    if (parsed.hash) {
      rejected.push({ url: str, reason: 'has_hash_fragment' });
      continue;
    }

    const pathname = parsed.pathname;
    if (pathname.endsWith('.html')) {
      rejected.push({ url: str, reason: 'non_canonical_html_extension' });
      continue;
    }
    if (DISALLOWED_EXACT.has(pathname) || DISALLOWED_PREFIXES.some(pref => pathname === pref || pathname.startsWith(pref))) {
      rejected.push({ url: str, reason: 'disallowed_path' });
      continue;
    }

    const canonical = `https://${host}${pathname}`;
    if (seen.has(canonical)) {
      rejected.push({ url: str, reason: 'duplicate' });
      continue;
    }

    // Check local file for noindex (skip for intentionally deleted URLs)
    if (!deletedUrls.has(canonical) && options.checkLocalNoindex !== false) {
      const localFp = canonicalUrlToLocalFile(canonical, rootDir);
      if (hasNoindexMeta(localFp)) {
        rejected.push({ url: canonical, reason: 'noindex_meta' });
        continue;
      }
    }

    seen.add(canonical);
    accepted.push(canonical);
  }

  return { accepted, rejected };
}

/**
 * Parse all canonical HTTPS URLs from sitemap.xml.
 */
function readSitemapUrls(sitemapPath, options = {}) {
  const xml = fs.readFileSync(sitemapPath, 'utf8');
  const raw = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(m => m[1].trim());
  return filterEligibleUrls(raw, options);
}

/**
 * Detect Added, Modified, and Deleted public HTML pages between two git revisions
 * and map them to eligible canonical URLs.
 */
function detectGitDeltaUrls(prevRef, currRef = 'HEAD', options = {}) {
  const rootDir = options.rootDir || path.resolve(__dirname, '..');
  const host = options.host || DEFAULT_HOST;
  let diffOutput = '';

  if (options.mockDiffLines) {
    diffOutput = options.mockDiffLines.join('\n');
  } else {
    diffOutput = execFileSync('git', ['diff', '--name-status', prevRef, currRef], {
      cwd: rootDir,
      encoding: 'utf8'
    });
  }

  const added = [];
  const modified = [];
  const deleted = [];

  for (const line of diffOutput.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\t+/);
    const status = parts[0];

    if (status.startsWith('R') && parts.length >= 3) {
      // Rename: treat old path as deleted, new path as added
      const oldUrl = repoPathToCanonicalUrl(parts[1], host);
      const newUrl = repoPathToCanonicalUrl(parts[2], host);
      if (oldUrl) deleted.push(oldUrl);
      if (newUrl) added.push(newUrl);
      continue;
    }

    const relPath = parts[1];
    const url = repoPathToCanonicalUrl(relPath, host);
    if (!url) continue;

    if (status === 'A') added.push(url);
    else if (status === 'M') modified.push(url);
    else if (status === 'D') deleted.push(url);
  }

  const allCandidates = [...added, ...modified, ...deleted];
  const filtered = filterEligibleUrls(allCandidates, {
    host,
    rootDir,
    deletedUrls: deleted,
    checkLocalNoindex: options.checkLocalNoindex
  });

  return {
    added,
    modified,
    deleted,
    accepted: filtered.accepted,
    rejected: filtered.rejected
  };
}

/**
 * Verify that https://<host>/<key>.txt is publicly accessible (HTTP 200)
 * and contains the exact IndexNow key.
 */
async function verifyKeyFile(options = {}) {
  const host = options.host || DEFAULT_HOST;
  const key = options.key || DEFAULT_KEY;
  const fetchImpl = options.fetchImpl || global.fetch;
  const keyLocation = `https://${host}/${key}.txt`;

  const res = await fetchImpl(keyLocation, { method: 'GET' });
  const text = (await res.text()).trim();
  const ok = res.status === 200 && text === key;
  return {
    ok,
    status: res.status,
    keyLocation,
    bodyMatches: text === key
  };
}

/**
 * Submit canonical URLs to IndexNow API in batches with exponential backoff retries
 * and structured logging.
 */
async function submitUrls(rawUrls, options = {}) {
  const host = options.host || DEFAULT_HOST;
  const key = options.key || DEFAULT_KEY;
  const endpoint = options.endpoint || DEFAULT_ENDPOINT;
  const keyLocation = `https://${host}/${key}.txt`;
  const dryRun = Boolean(options.dryRun || process.env.INDEXNOW_DRY_RUN === '1' || process.env.INDEXNOW_DRY_RUN === 'true');
  const maxRetries = options.maxRetries !== undefined ? options.maxRetries : 3;
  const retryDelayMs = options.retryDelayMs !== undefined ? options.retryDelayMs : 1200;
  const batchSize = Math.min(options.batchSize || MAX_BATCH_SIZE, MAX_BATCH_SIZE);
  const fetchImpl = options.fetchImpl || global.fetch;
  const logger = options.logger || console;

  const { accepted, rejected } = filterEligibleUrls(rawUrls, {
    host,
    rootDir: options.rootDir,
    deletedUrls: options.deletedUrls,
    checkLocalNoindex: options.checkLocalNoindex
  });

  if (rejected.length > 0) {
    logger.log(`[IndexNow] Filtered out ${rejected.length} ineligible URL(s).`);
  }

  if (accepted.length === 0) {
    logger.log('[IndexNow] No eligible canonical URLs to submit. Skipping API call.');
    return {
      ok: true,
      dryRun,
      submittedCount: 0,
      rejectedCount: rejected.length,
      batches: []
    };
  }

  if (!dryRun && options.skipKeyVerify !== true) {
    const keyRes = await verifyKeyFile({ host, key, fetchImpl });
    if (!keyRes.ok) {
      const msg = `Key file verification failed at ${keyRes.keyLocation} (HTTP ${keyRes.status}, matches=${keyRes.bodyMatches})`;
      logger.error(`[IndexNow] ERROR: ${msg}`);
      return {
        ok: false,
        dryRun,
        error: msg,
        submittedCount: 0,
        rejectedCount: rejected.length,
        batches: []
      };
    }
  }

  const batches = [];
  let totalSubmitted = 0;
  let allOk = true;

  for (let i = 0; i < accepted.length; i += batchSize) {
    const chunk = accepted.slice(i, i + batchSize);
    const payload = {
      host,
      key,
      keyLocation,
      urlList: chunk
    };

    if (dryRun) {
      logger.log(`[IndexNow] DRY RUN — would submit ${chunk.length} URL(s) to ${endpoint}`);
      batches.push({ status: 0, ok: true, count: chunk.length, attempts: 0, dryRun: true, payload });
      totalSubmitted += chunk.length;
      continue;
    }

    let attempt = 0;
    let lastStatus = 0;
    let lastBody = '';
    let batchOk = false;

    while (attempt < maxRetries) {
      attempt++;
      try {
        const res = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify(payload)
        });
        lastStatus = res.status;
        lastBody = (await res.text()).trim();

        // 200 OK or 202 Accepted = success per IndexNow protocol
        if (lastStatus === 200 || lastStatus === 202) {
          batchOk = true;
          totalSubmitted += chunk.length;
          logger.log(`[IndexNow] Batch ${batches.length + 1}: HTTP ${lastStatus} (${chunk.length} URLs accepted on attempt ${attempt})`);
          break;
        }

        // Non-retryable client errors (400 Bad Request, 403 Forbidden/Key mismatch, 422 Unprocessable)
        if (lastStatus === 400 || lastStatus === 403 || lastStatus === 422) {
          logger.error(`[IndexNow] Batch ${batches.length + 1}: Non-retryable HTTP ${lastStatus}${lastBody ? ' — ' + lastBody : ''}`);
          break;
        }

        // Retryable (429 Too Many Requests, 5xx Server Error)
        logger.warn(`[IndexNow] Batch ${batches.length + 1}: HTTP ${lastStatus} on attempt ${attempt}/${maxRetries}${lastBody ? ' — ' + lastBody : ''}`);
      } catch (err) {
        lastBody = err && err.message ? err.message : String(err);
        logger.warn(`[IndexNow] Batch ${batches.length + 1}: Network error on attempt ${attempt}/${maxRetries}: ${lastBody}`);
      }

      if (attempt < maxRetries && retryDelayMs > 0) {
        await new Promise(r => setTimeout(r, retryDelayMs * attempt));
      }
    }

    if (!batchOk) allOk = false;
    batches.push({
      status: lastStatus,
      ok: batchOk,
      count: chunk.length,
      attempts: attempt,
      body: lastBody
    });
  }

  return {
    ok: allOk,
    dryRun,
    host,
    keyLocation,
    submittedCount: totalSubmitted,
    rejectedCount: rejected.length,
    rejected,
    batches
  };
}

module.exports = {
  DEFAULT_HOST,
  DEFAULT_KEY,
  DEFAULT_ENDPOINT,
  repoPathToCanonicalUrl,
  canonicalUrlToLocalFile,
  hasNoindexMeta,
  filterEligibleUrls,
  readSitemapUrls,
  detectGitDeltaUrls,
  verifyKeyFile,
  submitUrls
};
