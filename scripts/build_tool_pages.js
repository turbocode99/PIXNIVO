#!/usr/bin/env node
/**
 * PIXNIVO Dedicated Tool Pages Builder (1 Page = 1 Working Tool)
 *
 * Reads:
 *   - content/tools/tool-pages-config.js (35 dedicated tool definitions)
 *   - index.html (live working Image Tool stages: compress, edit, bg)
 *   - pdf-tools.html (live working PDF Tool stages + shared PDF CSS)
 *
 * Writes:
 *   - assets/css/pdf-tools.css (shared PDF stage styles)
 *   - <slug>.html in site root for all 35 dedicated tools
 *   - Updates sitemap.xml with all 35 dedicated tool URLs
 *   - Updates _redirects with clean URL rewrites
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE_ORIGIN = 'https://pixnivo.app';
const toolsConfig = require(path.join(ROOT, 'content', 'tools', 'tool-pages-config.js'));

const EXISTING_STANDALONE_META = {
  'photo-editor': { name: 'Photo Studio Pro', desc: 'Multi-layer browser photo editor with brushes, eraser, masks, straighten, and perspective transform.' },
  'image-upscaler': { name: 'Image Upscaler', desc: 'Enlarge images 2× to 4× cleanly in your browser with edge sharpening and before/after slider.' },
  'ai-ocr': { name: 'AI OCR & Translator', desc: 'Extract editable text from images and PDFs in 13 languages and translate in one click.' },
  'aidc-studio': { name: 'AIDC Barcode Studio', desc: 'Generate, validate, and export 25+ linear and 2D barcodes, QR codes, and GTINs in bulk.' },
  'barcode-tools': { name: 'Bulk Barcode & QR Generator', desc: 'Create bulk QR codes and barcodes line-by-line or from CSV right in your browser.' },
  'exif-metadata-viewer-remover': { name: 'EXIF Metadata Viewer & Remover', desc: 'Inspect camera settings and GPS coordinates, then strip private EXIF data losslessly.' }
};

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Extract a balanced <section ... id="stageId">...</section> block from source HTML.
 */
function extractStageHtml(sourceHtml, stageId) {
  const openRe = new RegExp(`<section\\b[^>]*\\bid=["']${stageId}["'][^>]*>`, 'i');
  const m = openRe.exec(sourceHtml);
  if (!m) throw new Error(`Could not find <section id="${stageId}"> in source HTML`);

  const startIdx = m.index;
  let depth = 0;
  const tagRe = /<\/?section\b[^>]*>/gi;
  tagRe.lastIndex = startIdx;
  let endIdx = -1;
  let tm;
  while ((tm = tagRe.exec(sourceHtml)) !== null) {
    if (tm[0].startsWith('</')) {
      depth--;
      if (depth === 0) {
        endIdx = tm.index + tm[0].length;
        break;
      }
    } else {
      depth++;
    }
  }
  if (endIdx === -1) throw new Error(`Unbalanced <section> tag for id="${stageId}"`);

  let block = sourceHtml.slice(startIdx, endIdx);
  // Ensure the stage is immediately visible on its dedicated standalone page
  block = block.replace(/^<section\b([^>]*)>/i, (_, attrs) => {
    let cleaned = attrs.replace(/\s+hidden(?=\s|$|=)/gi, '');
    if (/class=["'][^"']*["']/i.test(cleaned)) {
      cleaned = cleaned.replace(/class=["']([^"']*)["']/i, (__, cls) => {
        const parts = cls.split(/\s+/).filter(Boolean);
        if (!parts.includes('active')) parts.push('active');
        return `class="${parts.join(' ')}"`;
      });
    } else {
      cleaned += ' class="studio-card active"';
    }
    return `<section${cleaned}>`;
  });
  return block;
}

/**
 * Shared PDF styles already live in /assets/css/pdf-studio.css
 */

function renderNav(activeKey) {
  const c = k => (activeKey === k ? ' aria-current="page"' : '');
  return `  <a class="skip-link" href="#main">Skip to main content</a>

  <header class="site-header">
    <div class="nav-container">
      <a class="brand" href="/" aria-label="PIXNIVO home">
        <span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>
        <span class="brand-name">PIX<span>NIVO</span></span>
      </a>

      <nav class="nav-links" id="navLinks" aria-label="Main">
        <a class="nav-link" href="/"${c('home')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/></svg><span>Image Tools</span></a>
        <a class="nav-link" href="/photo-editor"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/></svg><span>Photo Studio</span></a>
        <a class="nav-link" href="/pdf-tools"${c('pdf-tools')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg><span>PDF Tools</span></a>
        <a class="nav-link" href="/ai-ocr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/></svg><span>AI OCR</span></a>
        <a class="nav-link" href="/aidc-studio"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5v14M8 5v14M12 5v14M17 5v14M21 5v14M5 12h14"/></svg><span>AIDC Studio</span><span class="nav-badge-pro" style="font-size:0.65rem; font-weight:700; color:#fff; background:linear-gradient(135deg,#cf4a0c,#f97316); padding:2px 6px; border-radius:4px; margin-left:4px; text-transform:uppercase;">PRO</span></a>
        <a class="nav-link" href="/exif-metadata-viewer-remover"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><circle cx="12" cy="11" r="3"/><path d="M12 8v0"/></svg><span>EXIF Tools</span></a>
        <a class="nav-link" href="/video-compressor"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg><span>Video Tools</span></a>
        <a class="nav-link" href="/guides/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg><span>Guides</span></a>
        <div class="nav-divider" role="separator"></div>
        <a class="nav-link nav-secondary" href="/about"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg><span>About</span></a>
        <a class="nav-link nav-secondary" href="/contact"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg><span>Contact</span></a>
      </nav>

      <div class="nav-actions">
        <button class="theme-toggle" id="themeToggle" type="button" aria-label="Toggle color theme">
          <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
          <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
        </button>
        <button class="mobile-toggle" id="mobileToggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="navLinks">
          <svg class="icon-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
          <svg class="icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    </div>
  </header>`;
}

function renderFooter() {
  return `  <footer class="site-footer">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/" aria-label="PIXNIVO home">
          <span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>
          <span class="brand-name">PIX<span>NIVO</span></span>
        </a>
        <p>Fast, privacy-first image, EXIF, PDF, OCR, and barcode tools that run right in your browser. No sign-up, no watermarks.</p>
      </div>
      <div class="footer-col">
        <h2>Image &amp; EXIF tools</h2>
        <ul>
          <li><a href="/compress-image">Compress Image</a></li>
          <li><a href="/quick-photo-editor">Quick Photo Editor</a></li>
          <li><a href="/remove-background">AI Background Remover</a></li>
          <li><a href="/image-upscaler">Image Upscaler</a></li>
          <li><a href="/photo-editor">Photo Studio Pro</a></li>
          <li><a href="/exif-metadata-viewer-remover">EXIF Metadata Viewer &amp; Remover</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2>Document &amp; ID tools</h2>
        <ul>
          <li><a href="/merge-pdf">Merge PDF</a></li>
          <li><a href="/split-pdf">Split PDF</a></li>
          <li><a href="/compress-pdf">Compress PDF</a></li>
          <li><a href="/pdf-to-word">PDF to Word</a></li>
          <li><a href="/ai-ocr">AI OCR (13 Languages)</a></li>
          <li><a href="/aidc-studio">AIDC Barcode Studio</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2>Knowledge Center</h2>
        <ul>
          <li><a href="/guides/">All 143 Guides</a></li>
          <li><a href="/guides/?category=Image+Tools">Image Guides</a></li>
          <li><a href="/guides/?category=PDF+Organize+%26+Security">PDF Guides</a></li>
          <li><a href="/guides/?category=EXIF+%26+Privacy+Tools">EXIF &amp; Privacy Guides</a></li>
          <li><a href="/guides/?category=AI+OCR">OCR Guides</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2>Company &amp; Legal</h2>
        <ul>
          <li><a href="/about">About</a></li>
          <li><a href="/contact">Contact</a></li>
          <li><a href="/privacy">Privacy Policy</a></li>
          <li><a href="/cookie-policy">Cookie Policy</a></li>
          <li><a href="/terms">Terms &amp; Conditions</a></li>
          <li><a href="#cookie-settings" data-open-cookie-settings>Cookie Settings</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>&copy; <span data-year>2026</span> PIXNIVO. All rights reserved.</span>
      <span>Privacy-first tools &middot; Most processing happens directly on your device.</span>
    </div>
  </footer>`;
}

function renderToolPage(tool, stageHtml, bySlug) {
  const canonical = `${SITE_ORIGIN}/${tool.slug}`;
  const isPdf = tool.source === 'pdf';

  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: `PIXNIVO ${tool.name}`,
        url: canonical,
        description: tool.description,
        applicationCategory: isPdf ? 'BusinessApplication' : 'MultimediaApplication',
        operatingSystem: 'Web, Windows, macOS, Android, iOS, iPadOS',
        isAccessibleForFree: true,
        featureList: '100% free, no signup required, no watermarks, fast browser-based tool',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        publisher: { '@type': 'Organization', name: 'PIXNIVO', url: `${SITE_ORIGIN}/` }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: tool.category, item: `${SITE_ORIGIN}${tool.categoryHref}` },
          { '@type': 'ListItem', position: 3, name: tool.name, item: canonical }
        ]
      },
      {
        '@type': 'FAQPage',
        mainEntity: tool.faqs.map(([q, a]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a }
        }))
      }
    ]
  };

  const relatedCards = (tool.related || []).map(rSlug => {
    const t = bySlug.get(rSlug);
    const ex = EXISTING_STANDALONE_META[rSlug];
    const rName = t ? t.name : (ex ? ex.name : rSlug);
    const rDesc = t ? t.subtitle : (ex ? ex.desc : '');
    return `        <a class="tool-rel-card" href="/${rSlug}">
          <h3>${esc(rName)}</h3>
          <p>${esc(rDesc)}</p>
        </a>`;
  }).join('\n');

  const stepsHtml = tool.steps.map(s => `          <li>${esc(s)}</li>`).join('\n');
  const featuresHtml = tool.features.map(f => `          <li>${esc(f)}</li>`).join('\n');
  const faqsHtml = tool.faqs.map(([q, a]) => `        <details class="px-faq-item">
          <summary>${esc(q)}</summary>
          <p class="px-faq-a">${esc(a)}</p>
        </details>`).join('\n');

  const extraCss = isPdf
    ? `  <link rel="stylesheet" href="/assets/css/pdf-studio.css?v=20261109_v3" />\n`
    : '';
  const engineScript = isPdf
    ? `  <script src="/assets/js/pdf/pdf-studio.js?v=20261221_tr"></script>`
    : `  <script src="/assets/js/image-tools-engine.js?v=20261221"></script>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(tool.title)}</title>
  <meta name="description" content="${esc(tool.description)}" />
  <link rel="canonical" href="${canonical}" />
  <meta name="robots" content="index, follow" />
  <meta name="theme-color" content="#fafafa" />

  <!-- Open Graph / Social Meta -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:title" content="${esc(tool.title)}" />
  <meta property="og:description" content="${esc(tool.description)}" />
  <meta property="og:image" content="${SITE_ORIGIN}/assets/og-image.png" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(tool.title)}" />
  <meta name="twitter:description" content="${esc(tool.description)}" />
  <meta name="twitter:image" content="${SITE_ORIGIN}/assets/og-image.png" />

  <!-- Google Consent Mode v2 Default -->
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    try {
      var savedConsent = localStorage.getItem('pixnivo_consent_v2');
      if (savedConsent) {
        var parsed = JSON.parse(savedConsent);
        gtag('consent', 'default', {
          'analytics_storage': parsed.analytics ? 'granted' : 'denied',
          'ad_storage': parsed.advertising ? 'granted' : 'denied',
          'ad_user_data': parsed.advertising ? 'granted' : 'denied',
          'ad_personalization': parsed.advertising ? 'granted' : 'denied'
        });
      } else {
        gtag('consent', 'default', {
          'analytics_storage': 'denied',
          'ad_storage': 'denied',
          'ad_user_data': 'denied',
          'ad_personalization': 'denied'
        });
      }
    } catch(e) {
      gtag('consent', 'default', {
        'analytics_storage': 'denied',
        'ad_storage': 'denied',
        'ad_user_data': 'denied',
        'ad_personalization': 'denied'
      });
    }
  </script>

  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-9RDW8F1H9D"></script>
  <script>
    gtag('js', new Date());
    gtag('config', 'G-9RDW8F1H9D');
  </script>

  <!-- Google AdSense -->
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8972850134795669" crossorigin="anonymous"></script>

  <!-- Microsoft Clarity -->
  <script type="text/javascript">
    (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "zuhd9dakmu");
  </script>

  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&family=JetBrains+Mono:wght@400;500;600&display=swap" media="print" onload="this.media='all'" />
  <noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&family=JetBrains+Mono:wght@400;500;600&display=swap" /></noscript>
  <link rel="stylesheet" href="/assets/css/main.css?v=20261218_nav" />
  <link rel="stylesheet" href="/assets/css/guides.css?v=20261217" />
${extraCss}  <script defer src="/assets/js/guides-widget.js?v=20261217"></script>
  <script src="/assets/js/site.js?v=20261010"></script>

  <!-- Instant Theme Detection -->
  <script>
    (function() {
      try {
        const saved = localStorage.getItem('pixnivo_theme');
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const theme = saved || (prefersDark ? 'dark' : 'light');
        document.documentElement.setAttribute('data-theme', theme);
      } catch(e) {}
    })();
  </script>

  <style>
    .tool-page-breadcrumb {
      max-width: 1080px;
      margin: 18px auto 0;
      padding: 0 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 0.84rem;
      color: var(--text-3);
    }
    .tool-page-breadcrumb a { color: var(--text-2); text-decoration: none; }
    .tool-page-breadcrumb a:hover { color: var(--brand-vivid, #f97316); }
    .tool-info-grid {
      max-width: 960px;
      margin: 34px auto 0;
      padding: 0 20px;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
    }
    .tool-info-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px;
    }
    .tool-info-card h2 { font-size: 1.18rem; margin: 0 0 12px; color: var(--text); }
    .tool-info-card ol, .tool-info-card ul { padding-left: 20px; margin: 0; color: var(--text-2); font-size: 0.92rem; line-height: 1.65; }
    .tool-info-card li + li { margin-top: 7px; }
    .tool-rel-section { max-width: 960px; margin: 36px auto 12px; padding: 0 20px; }
    .tool-rel-section h2 { font-size: 1.35rem; margin: 0 0 16px; color: var(--text); }
    .tool-rel-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; }
    .tool-rel-card {
      display: block; padding: 16px; border-radius: 14px;
      background: var(--surface); border: 1px solid var(--border);
      text-decoration: none; transition: border-color 0.16s ease, transform 0.15s ease;
    }
    .tool-rel-card:hover { border-color: var(--brand, #f97316); transform: translateY(-2px); }
    .tool-rel-card h3 { font-size: 0.96rem; margin: 0 0 6px; color: var(--text); }
    .tool-rel-card p { font-size: 0.83rem; line-height: 1.5; margin: 0; color: var(--text-2); }
    @media (max-width: 760px) { .tool-info-grid { grid-template-columns: 1fr; } }
  </style>

  <!-- Structured Data -->
  <script type="application/ld+json">
${JSON.stringify(schema, null, 2)}
  </script>
</head>
<body>
${renderNav(tool.navActive)}

  <main id="main">
    <nav class="tool-page-breadcrumb" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span aria-hidden="true">&rsaquo;</span>
      <a href="${tool.categoryHref}">${esc(tool.category)}</a>
      <span aria-hidden="true">&rsaquo;</span>
      <span aria-current="page">${esc(tool.name)}</span>
    </nav>

    <section class="hero" style="padding-top:20px; padding-bottom:22px;">
      <div class="badge-privacy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
        ${esc(tool.badge)}
      </div>
      <h1>${esc(tool.h1)}</h1>
      <p class="hero-subtitle">${esc(tool.subtitle)}</p>
    </section>

    <div class="studio-container">
      ${stageHtml}
    </div>

    <!-- Instructions & Features -->
    <section class="tool-info-grid" aria-label="How to use and key features">
      <article class="tool-info-card">
        <h2>How to Use ${esc(tool.name)}</h2>
        <ol>
${stepsHtml}
        </ol>
      </article>
      <article class="tool-info-card">
        <h2>Why Use PIXNIVO ${esc(tool.name)}</h2>
        <ul>
${featuresHtml}
        </ul>
      </article>
    </section>

    <!-- Tool-Specific FAQ Section -->
    <section class="px-faq-section" aria-label="${esc(tool.name)} Frequently Asked Questions">
      <div class="px-faq-head">
        <h2>${esc(tool.name)} — Frequently Asked Questions</h2>
        <p>Helpful answers about using ${esc(tool.name)} privately and for free on PIXNIVO.</p>
      </div>
      <div class="px-faq-list">
${faqsHtml}
      </div>
    </section>

    <!-- Related Dedicated Tools -->
    <section class="tool-rel-section" aria-label="Related PIXNIVO tools">
      <h2>Related PIXNIVO Tools</h2>
      <div class="tool-rel-grid">
${relatedCards}
      </div>
    </section>

    <!-- Relevant Guides Widget -->
    <section class="tool-guides-widget" data-guides-widget data-guides-tools="${esc(tool.guideToolId)}" data-guides-limit="4" data-guides-title="${esc(tool.name)} Guides &amp; Tutorials" aria-label="${esc(tool.name)} guides"></section>
  </main>

${renderFooter()}

${engineScript}
</body>
</html>
`;
}

function updateSitemap(slugs) {
  const smPath = path.join(ROOT, 'sitemap.xml');
  let xml = fs.readFileSync(smPath, 'utf8');
  xml = xml.replace(/\s*<!-- Dedicated Tool Pages -->[\s\S]*?<!-- End Dedicated Tool Pages -->\s*/g, '\n');

  const today = '2026-12-21';
  const entries = [
    '  <!-- Dedicated Tool Pages -->',
    ...slugs.map(slug =>
      `  <url>\n    <loc>${SITE_ORIGIN}/${slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.92</priority>\n  </url>`
    ),
    '  <!-- End Dedicated Tool Pages -->'
  ].join('\n');

  xml = xml.replace(/<\/urlset>/i, `\n${entries}\n</urlset>`);
  fs.writeFileSync(smPath, xml, 'utf8');
}

function updateRedirects(slugs) {
  const redPath = path.join(ROOT, '_redirects');
  if (!fs.existsSync(redPath)) return;
  let txt = fs.readFileSync(redPath, 'utf8');
  txt = txt.replace(/\r?\n?# Dedicated Tool Pages[\s\S]*?# End Dedicated Tool Pages\r?\n?/g, '\n');
  const block = [
    '# Dedicated Tool Pages',
    '/exif-viewer-remover                 /exif-metadata-viewer-remover           301!',
    ...slugs.map(slug => `/${slug.padEnd(36)} /${slug}.html`.padEnd(76) + ' 200'),
    '# End Dedicated Tool Pages'
  ].join('\n');
  fs.writeFileSync(redPath, txt.trimEnd() + '\n\n' + block + '\n', 'utf8');
}

function main() {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const pdfHtml = fs.readFileSync(path.join(ROOT, 'pdf-tools.html'), 'utf8');

  // 1. Validate uniqueness & SEO bounds
  const seenSlugs = new Set();
  const seenTitles = new Set();
  const seenDescs = new Set();
  const bySlug = new Map();
  const errors = [];

  for (const t of toolsConfig) {
    if (!t.slug || !/^[a-z0-9-]+$/.test(t.slug)) errors.push(`Invalid slug: ${t.slug}`);
    if (seenSlugs.has(t.slug)) errors.push(`Duplicate slug: ${t.slug}`);
    seenSlugs.add(t.slug);
    bySlug.set(t.slug, t);

    if (!t.title || t.title.length > 65 || t.title.length < 25) {
      errors.push(`Title length (${(t.title || '').length}) out of 25-65 in ${t.slug}: ${t.title}`);
    }
    if (seenTitles.has(t.title)) errors.push(`Duplicate title in ${t.slug}`);
    seenTitles.add(t.title);

    if (!t.description || t.description.length > 160 || t.description.length < 105) {
      errors.push(`Description length (${(t.description || '').length}) out of 105-160 in ${t.slug}`);
    }
    if (seenDescs.has(t.description)) errors.push(`Duplicate description in ${t.slug}`);
    seenDescs.add(t.description);
  }

  if (errors.length) {
    console.error('TOOL PAGE VALIDATION FAILED:\n' + errors.map(e => '  - ' + e).join('\n'));
    process.exit(1);
  }

  // 2. Build every dedicated tool page
  for (const tool of toolsConfig) {
    const srcHtml = tool.source === 'pdf' ? pdfHtml : indexHtml;
    const stageHtml = extractStageHtml(srcHtml, tool.stageId);
    const outHtml = renderToolPage(tool, stageHtml, bySlug);
    fs.writeFileSync(path.join(ROOT, `${tool.slug}.html`), outHtml, 'utf8');
  }

  // 4. Update sitemap.xml & _redirects
  const slugs = toolsConfig.map(t => t.slug);
  updateSitemap(slugs);
  updateRedirects(slugs);

  console.log(`SUCCESS: Built ${toolsConfig.length} dedicated working tool pages + updated sitemap.xml & _redirects.`);
}

main();
