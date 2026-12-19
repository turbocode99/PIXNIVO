#!/usr/bin/env node
/**
 * PIXNIVO IndexNow CLI — Automatic Delta & Optional Bulk Submission
 *
 * Usage:
 *   node scripts/submit_indexnow.js --diff <prevRef> [currRef]   (Submit only added, updated, or deleted public pages)
 *   node scripts/submit_indexnow.js --urls <url1> <url2> ...     (Submit explicit canonical URLs)
 *   node scripts/submit_indexnow.js --bulk-sitemap               (One-time bulk submit all eligible sitemap.xml URLs)
 *   node scripts/submit_indexnow.js --verify-key                 (Check live key file returns HTTP 200 with exact key)
 *   Add --dry-run to preview filtered URLs without sending a POST request.
 */

'use strict';

const path = require('path');
const client = require('./indexnow-client');

const ROOT = path.resolve(__dirname, '..');
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const cleanArgs = args.filter(a => a !== '--dry-run');

  if (cleanArgs.includes('--verify-key')) {
    const v = await client.verifyKeyFile();
    console.log(`[IndexNow] Key Verification: ${v.keyLocation} -> HTTP ${v.status}, exactMatch=${v.bodyMatches}`);
    process.exit(v.ok ? 0 : 1);
  }

  if (cleanArgs[0] === '--diff') {
    const prevRef = cleanArgs[1];
    const currRef = cleanArgs[2] || 'HEAD';
    if (!prevRef) {
      console.error('Usage: node scripts/submit_indexnow.js --diff <prevRef> [currRef]');
      process.exit(1);
    }
    const delta = client.detectGitDeltaUrls(prevRef, currRef, { rootDir: ROOT });
    console.log(`[IndexNow] Git delta (${prevRef}..${currRef}): +${delta.added.length} new, ~${delta.modified.length} updated, -${delta.deleted.length} deleted -> ${delta.accepted.length} eligible URL(s).`);
    const res = await client.submitUrls(delta.accepted, {
      rootDir: ROOT,
      deletedUrls: delta.deleted,
      dryRun
    });
    if (!res.ok) process.exit(1);
    return;
  }

  if (cleanArgs[0] === '--urls') {
    const urls = cleanArgs.slice(1);
    if (!urls.length) {
      console.error('Usage: node scripts/submit_indexnow.js --urls <url1> [url2 ...]');
      process.exit(1);
    }
    const res = await client.submitUrls(urls, { rootDir: ROOT, dryRun });
    if (!res.ok) process.exit(1);
    return;
  }

  if (cleanArgs.includes('--bulk-sitemap')) {
    const { accepted, rejected } = client.readSitemapUrls(SITEMAP_PATH, { rootDir: ROOT });
    console.log(`[IndexNow] Bulk sitemap mode: ${accepted.length} eligible canonical URL(s) (${rejected.length} filtered).`);
    const res = await client.submitUrls(accepted, { rootDir: ROOT, dryRun });
    if (!res.ok) process.exit(1);
    return;
  }

  console.log('PIXNIVO IndexNow CLI:');
  console.log('  --diff <prevRef> [currRef]   Submit only newly published, updated, or deleted URLs');
  console.log('  --urls <url1> [url2 ...]     Submit specific canonical URLs');
  console.log('  --bulk-sitemap               One-time bulk submit all canonical URLs from sitemap.xml');
  console.log('  --verify-key                 Verify live verification key file');
  console.log('  --dry-run                    Validate & preview without POSTing to IndexNow');
}

main().catch(err => {
  console.error('[IndexNow] Fatal error:', err && err.message ? err.message : err);
  process.exit(1);
});
