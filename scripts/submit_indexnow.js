#!/usr/bin/env node
/**
 * PIXNIVO IndexNow Instant URL Submission Script
 * Reads all canonical HTTPS URLs from sitemap.xml and submits them to IndexNow
 * (notifying Microsoft Bing, Yandex, Seznam, Naver, and Microsoft Copilot).
 */

const fs = require('fs');
const path = require('path');

const HOST = 'pixnivo.app';
const KEY = '779065af27c4a620376207dc14bc3bd7';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const SITEMAP_PATH = path.resolve(__dirname, '..', 'sitemap.xml');

(async () => {
  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const urlList = [...new Set([...xml.matchAll(/<loc>(https:\/\/pixnivo\.app[^<]+)<\/loc>/g)].map(m => m[1].trim()))];

  if (!urlList.length) {
    console.error('No URLs found in sitemap.xml');
    process.exit(1);
  }

  // Verify key file is live before submitting
  const keyCheck = await fetch(KEY_LOCATION);
  const keyText = (await keyCheck.text()).trim();
  if (keyCheck.status !== 200 || keyText !== KEY) {
    console.error(`Key file verification failed at ${KEY_LOCATION}: HTTP ${keyCheck.status}`);
    process.exit(1);
  }

  const payload = {
    host: HOST,
    key: KEY,
    keyLocation: KEY_LOCATION,
    urlList
  };

  console.log(`Submitting ${urlList.length} canonical URLs to https://api.indexnow.org/indexnow ...`);
  const res = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload)
  });

  const body = await res.text();
  console.log(`IndexNow response: HTTP ${res.status} ${res.statusText}${body ? ' — ' + body : ''}`);
  if (res.status !== 200 && res.status !== 202) {
    process.exit(1);
  }
  console.log(`SUCCESS: ${urlList.length} URLs submitted to IndexNow!`);
})();
