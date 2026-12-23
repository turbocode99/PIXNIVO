#!/usr/bin/env node
/**
 * PIXNIVO Static Guides & Knowledge Center Builder
 * Scales cleanly to 100, 200, or 500+ guides.
 *
 * Reads:  content/guides/tools-registry.js + content/guides/batch-*.js
 * Writes:
 *   - guides/<slug>/index.html        (static SEO-optimized article pages)
 *   - guides/index.html               (premium Guides Hub with search, filters, collections, pagination)
 *   - blog.html                       (synced Guides Hub so /blog and /guides/ stay unified)
 *   - assets/data/guides-index.json   (lightweight index for search & tool-page widgets)
 *   - sitemap.xml                     (auto-updated with all /guides/<slug>/ URLs)
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const CONTENT_DIR = path.join(ROOT, 'content', 'guides');
const GUIDES_OUT_DIR = path.join(ROOT, 'guides');
const DATA_OUT_PATH = path.join(ROOT, 'assets', 'data', 'guides-index.json');
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');
const SITE_ORIGIN = 'https://pixnivo.app';

const registry = require(path.join(CONTENT_DIR, 'tools-registry.js'));

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugifyId(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function countWords(guide) {
  const parts = [guide.title, guide.intro, guide.conclusion];
  for (const s of guide.sections || []) {
    parts.push(s.h2);
    if (s.paragraphs) parts.push(...s.paragraphs);
    if (s.steps) parts.push(...s.steps);
    if (s.bullets) parts.push(...s.bullets);
    if (s.callout) parts.push(s.callout);
    if (s.subsections) {
      for (const sub of s.subsections) parts.push(sub.h3, sub.text);
    }
    if (s.table) {
      parts.push(...s.table.headers);
      for (const row of s.table.rows) parts.push(...row);
    }
  }
  for (const m of guide.mistakes || []) parts.push(m.mistake, m.fix);
  for (const f of guide.faqs || []) parts.push(f.q, f.a);
  return parts.join(' ').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
}

function renderHeader(activeNav) {
  return `  <a class="skip-link" href="#main">Skip to main content</a>

  <header class="site-header">
    <div class="nav-container">
      <a class="brand" href="/" aria-label="PIXNIVO home">
        <span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>
        <span class="brand-name">PIX<span>NIVO</span></span>
      </a>

      <nav class="nav-links" id="navLinks" aria-label="Main">
        <a class="nav-link" href="/"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/></svg><span>Image Tools</span></a>
        <a class="nav-link" href="/photo-editor"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/></svg><span>Photo Studio</span></a>
        <a class="nav-link" href="/pdf-tools"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg><span>PDF Tools</span></a>
        <a class="nav-link" href="/ai-ocr"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h8"/><path d="M7 12h10"/><path d="M7 16h6"/></svg><span>AI OCR</span></a>
        <a class="nav-link" href="/aidc-studio"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5v14M8 5v14M12 5v14M17 5v14M21 5v14M5 12h14"/></svg><span>AIDC Studio</span><span class="nav-badge-pro" style="font-size:0.65rem; font-weight:700; color:#fff; background:linear-gradient(135deg,#cf4a0c,#f97316); padding:2px 6px; border-radius:4px; margin-left:4px; text-transform:uppercase;">PRO</span></a>
        <a class="nav-link" href="/exif-metadata-viewer-remover"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><circle cx="12" cy="11" r="3"/><path d="M12 8v0"/></svg><span>EXIF Tools</span></a>
        <a class="nav-link" href="/video-compressor"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg><span>Video Tools</span></a>
        <a class="nav-link" href="/guides/"${activeNav === 'guides' ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg><span>Guides</span></a>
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
          <svg class="icon-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>
          <svg class="icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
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
        <p>Fast, privacy-first image, PDF, OCR, and barcode tools that run right in your browser. No sign-up, no watermarks.</p>
      </div>
      <div class="footer-col">
        <h2>Image tools</h2>
        <ul>
          <li><a href="/?tab=compress">Image Compressor</a></li>
          <li><a href="/?tab=edit">Quick Photo Editor</a></li>
          <li><a href="/?tab=bg">AI Background Remover</a></li>
          <li><a href="/image-upscaler">Image Upscaler</a></li>
          <li><a href="/photo-editor">Photo Studio Pro</a></li>
          <li><a href="/exif-metadata-viewer-remover">EXIF Metadata Viewer &amp; Remover</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2>Document &amp; ID tools</h2>
        <ul>
          <li><a href="/pdf-tools#merge">Merge PDF</a></li>
          <li><a href="/pdf-tools#compress">Compress PDF</a></li>
          <li><a href="/pdf-tools#pdf2word">PDF to Word</a></li>
          <li><a href="/ai-ocr">AI OCR</a></li>
          <li><a href="/barcode-tools">Barcode Generator</a></li>
          <li><a href="/aidc-studio">AIDC Studio</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2>Knowledge Center</h2>
        <ul>
          <li><a href="/guides/">All 120+ Guides</a></li>
          <li><a href="/guides/?category=Image+Tools">Image Guides</a></li>
          <li><a href="/guides/?category=PDF+Organize+%26+Security">PDF Security Guides</a></li>
          <li><a href="/guides/?category=PDF+Converters">PDF Converter Guides</a></li>
          <li><a href="/guides/?category=AI+OCR">OCR Guides</a></li>
          <li><a href="/guides/?category=Barcode+%26+QR+Tools">Barcode &amp; QR Guides</a></li>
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

function renderHeadScripts() {
  return `  <!-- Google Consent Mode v2 Default (MUST run before Gtag & AdSense) -->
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
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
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
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&family=JetBrains+Mono:wght@400;500;600&display=swap" />
  <link rel="stylesheet" href="/assets/css/main.css?v=20261217" />
  <link rel="stylesheet" href="/assets/css/guides.css?v=20261217" />
  <script src="/assets/js/site.js?v=20261217"></script>

  <!-- Instant Theme Detection Script -->
  <script>
    (function() {
      try {
        const saved = localStorage.getItem('pixnivo_theme');
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const theme = saved || (prefersDark ? 'dark' : 'light');
        document.documentElement.setAttribute('data-theme', theme);
      } catch(e) {}
    })();
  </script>`;
}

function renderWorkflowDiagram(guide, tool) {
  const steps = guide.diagramSteps || ['1. Select File', `2. Open ${tool.name}`, '3. Adjust Settings', '4. Export Result'];
  const caption = guide.diagramCaption || `Workflow overview for ${guide.title} using PIXNIVO ${tool.name}.`;
  return `      <figure class="guide-diagram-card">
        <svg viewBox="0 0 760 150" role="img" aria-label="${esc(caption)}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <marker id="arrowHead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f97316"/>
            </marker>
          </defs>
          ${steps.slice(0, 4).map((label, idx) => {
            const x = 14 + idx * 188;
            const arrow = idx < 3
              ? `<line x1="${x + 162}" y1="75" x2="${x + 184}" y2="75" stroke="#f97316" stroke-width="2" marker-end="url(#arrowHead)"/>`
              : '';
            const shortLabel = label.length > 22 ? label.slice(0, 20) + '…' : label;
            return `
          <rect x="${x}" y="34" width="160" height="82" rx="12" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="1.5"/>
          <circle cx="${x + 26}" cy="56" r="11" fill="#f97316"/>
          <text x="${x + 26}" y="60" text-anchor="middle" fill="#ffffff" font-family="Inter, sans-serif" font-size="11" font-weight="700">${idx + 1}</text>
          <text x="${x + 16}" y="94" fill="currentColor" font-family="Inter, sans-serif" font-size="12.5" font-weight="600">${esc(shortLabel.replace(/^\d+\.\s*/, ''))}</text>
          ${arrow}`;
          }).join('')}
        </svg>
        <figcaption class="guide-diagram-caption">${esc(caption)}</figcaption>
      </figure>`;
}

function renderArticleHtml(guide, tool, relatedGuides) {
  const canonical = `${SITE_ORIGIN}/guides/${guide.slug}/`;
  const words = countWords(guide);
  const readMins = Math.max(3, Math.round(words / 210));
  const published = guide.publishedDate || '2026-12-17';
  const updated = guide.updatedDate || '2026-12-17';

  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.title,
    description: guide.metaDescription,
    datePublished: published,
    dateModified: updated,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonical
    },
    author: {
      '@type': 'Organization',
      name: 'PIXNIVO',
      url: `${SITE_ORIGIN}/`
    },
    publisher: {
      '@type': 'Organization',
      name: 'PIXNIVO',
      url: `${SITE_ORIGIN}/`
    }
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_ORIGIN}/guides/` },
      { '@type': 'ListItem', position: 3, name: tool.category, item: `${SITE_ORIGIN}/guides/?category=${encodeURIComponent(tool.category)}` },
      { '@type': 'ListItem', position: 4, name: guide.title, item: canonical }
    ]
  };

  const tocItems = (guide.sections || []).map(s => ({ id: slugifyId(s.h2), label: s.h2 }));
  if (guide.mistakes && guide.mistakes.length) tocItems.push({ id: 'common-mistakes', label: 'Common Mistakes and Solutions' });
  if (guide.faqs && guide.faqs.length) tocItems.push({ id: 'frequently-asked-questions', label: 'Frequently Asked Questions' });

  const sectionsHtml = (guide.sections || []).map(sec => {
    const sid = slugifyId(sec.h2);
    let inner = `\n      <h2 id="${sid}">${esc(sec.h2)}</h2>\n`;
    for (const p of sec.paragraphs || []) {
      inner += `      <p>${p}</p>\n`;
    }
    if (sec.steps && sec.steps.length) {
      inner += `      <ol>\n${sec.steps.map(st => `        <li>${st}</li>`).join('\n')}\n      </ol>\n`;
    }
    if (sec.bullets && sec.bullets.length) {
      inner += `      <ul>\n${sec.bullets.map(b => `        <li>${b}</li>`).join('\n')}\n      </ul>\n`;
    }
    if (sec.subsections && sec.subsections.length) {
      for (const sub of sec.subsections) {
        inner += `      <h3>${esc(sub.h3)}</h3>\n      <p>${sub.text}</p>\n`;
      }
    }
    if (sec.table && sec.table.headers && sec.table.rows) {
      inner += `      <div class="table-wrap">\n        <table>\n          <thead><tr>${sec.table.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>\n          <tbody>\n${sec.table.rows.map(r => `            <tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('\n')}\n          </tbody>\n        </table>\n      </div>\n`;
    }
    if (sec.callout) {
      inner += `      <div class="callout-box"><p>${sec.callout}</p></div>\n`;
    }
    return inner;
  }).join('');

  const mistakesHtml = (guide.mistakes && guide.mistakes.length) ? `
      <h2 id="common-mistakes">Common Mistakes and Solutions</h2>
      <div class="mistakes-list">
${guide.mistakes.map(m => `        <div class="mistake-item">
          <h3>${esc(m.mistake)}</h3>
          <p>${m.fix}</p>
        </div>`).join('\n')}
      </div>` : '';

  const faqsHtml = (guide.faqs && guide.faqs.length) ? `
      <h2 id="frequently-asked-questions">Frequently Asked Questions</h2>
      <div class="faq-list">
${guide.faqs.map(f => `        <details class="faq-item">
          <summary>${esc(f.q)}</summary>
          <div class="faq-answer">${f.a}</div>
        </details>`).join('\n')}
      </div>` : '';

  const relatedHtml = relatedGuides.length ? `
    <section class="related-guides-section" aria-label="Related guides">
      <h2>Related Guides</h2>
      <div class="related-guides-grid">
${relatedGuides.map(rg => `        <a class="guide-card" href="${esc(rg.url)}">
          <span class="card-tag">${esc(rg.toolName)}</span>
          <h3>${esc(rg.title)}</h3>
          <p>${esc(rg.metaDescription)}</p>
          <div class="meta"><span>Read guide &rarr;</span><span>${esc(rg.readTime || '5 min read')}</span></div>
        </a>`).join('\n')}
      </div>
    </section>` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(guide.metaTitle)}</title>
  <meta name="description" content="${esc(guide.metaDescription)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${canonical}" />
  <meta name="theme-color" content="#fafafa" />

  <!-- Open Graph / Social Meta -->
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:title" content="${esc(guide.metaTitle)}" />
  <meta property="og:description" content="${esc(guide.metaDescription)}" />

${renderHeadScripts()}

  <!-- Structured Data (Schema.org) -->
  <script type="application/ld+json">
${JSON.stringify(articleLd, null, 2)}
  </script>
  <script type="application/ld+json">
${JSON.stringify(breadcrumbLd, null, 2)}
  </script>
</head>
<body>

${renderHeader('guides')}

  <main id="main" class="article-wrap">
    <nav class="guide-breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a>
      <span class="sep" aria-hidden="true">/</span>
      <a href="/guides/">Guides</a>
      <span class="sep" aria-hidden="true">/</span>
      <a href="/guides/?category=${encodeURIComponent(tool.category)}">${esc(tool.category)}</a>
      <span class="sep" aria-hidden="true">/</span>
      <span aria-current="page">${esc(tool.name)}</span>
    </nav>

    <header class="article-header">
      <div class="article-eyebrow">${esc(tool.category)}</div>
      <h1>${esc(guide.title)}</h1>
      <div class="guide-meta-bar">
        <a class="guide-tool-pill" href="${esc(tool.url)}">Tool: ${esc(tool.name)}</a>
        <span>Updated ${esc(updated)}</span>
        <span aria-hidden="true">&middot;</span>
        <span>${readMins} min read</span>
      </div>
    </header>

    <article class="article-content">
      <p>${guide.intro}</p>

      <div class="try-tool-banner">
        <div class="try-tool-copy">
          <div class="try-tool-eyebrow">Ready to try it?</div>
          <h3>${esc(tool.name)}</h3>
          <p>${esc(tool.summary)}</p>
        </div>
        <a class="try-tool-btn" href="${esc(tool.url)}">${esc(tool.ctaLabel)} &rarr;</a>
      </div>

      <nav class="guide-toc" aria-label="On this page">
        <p class="guide-toc-title">In this guide</p>
        <ul>
${tocItems.map(item => `          <li><a href="#${item.id}">${esc(item.label)}</a></li>`).join('\n')}
        </ul>
      </nav>

${renderWorkflowDiagram(guide, tool)}
${sectionsHtml}
${mistakesHtml}
${faqsHtml}

      <h2>Conclusion</h2>
      <p>${guide.conclusion}</p>

      <div class="try-tool-banner" style="margin-top:32px;">
        <div class="try-tool-copy">
          <div class="try-tool-eyebrow">Put this guide into practice</div>
          <h3>Use ${esc(tool.name)} on PIXNIVO</h3>
          <p>Free, fast, and built with privacy in mind — no sign-up or watermark required.</p>
        </div>
        <a class="try-tool-btn" href="${esc(tool.url)}">${esc(tool.ctaLabel)} &rarr;</a>
      </div>
    </article>
${relatedHtml}
  </main>

${renderFooter()}

</body>
</html>
`;
}

function renderHubHtml(allGuides, canonicalUrl, seoOverride) {
  const featured = allGuides.filter(g => g.featured).slice(0, 6);
  const popular = allGuides.filter(g => g.popular).slice(0, 6);
  const toolCounts = {};
  for (const g of allGuides) {
    toolCounts[g.toolId] = (toolCounts[g.toolId] || 0) + 1;
  }

  const pageTitle = (seoOverride && seoOverride.title) || `Guides & Best Practices — ${allGuides.length} Tutorials | PIXNIVO`;
  const pageDesc = (seoOverride && seoOverride.desc) || `Browse all ${allGuides.length} practical guides for PIXNIVO image, PDF, AI OCR, and barcode tools. Search by topic, category, or tool.`;

  const hubLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: pageTitle,
    url: canonicalUrl,
    description: pageDesc,
    isPartOf: {
      '@type': 'WebSite',
      name: 'PIXNIVO',
      url: `${SITE_ORIGIN}/`
    }
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(pageDesc)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${canonicalUrl}" />
  <meta name="theme-color" content="#fafafa" />

  <!-- Open Graph / Social Meta -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${esc(pageTitle)}" />
  <meta property="og:description" content="${esc(pageDesc)}" />

${renderHeadScripts()}

  <!-- Structured Data (Schema.org) -->
  <script type="application/ld+json">
${JSON.stringify(hubLd, null, 2)}
  </script>
</head>
<body>

${renderHeader('guides')}

  <main id="main">
    <section class="hero">
      <div class="badge-privacy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        PIXNIVO Knowledge Center &middot; ${allGuides.length} Guides
      </div>
      <h1>The complete <em>image, PDF &amp; OCR</em> guides library</h1>
      <p class="hero-subtitle">Clear, practical tutorials for every PIXNIVO tool — from compressing photos and merging private PDFs to extracting text with OCR and generating GS1 barcodes.</p>
    </section>

    <!-- Search & Category Filters -->
    <section class="guides-section blog-index" aria-label="Search and browse all guides">
      <div class="blog-toolbar">
        <div class="search-field">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <label class="sr-only" for="guideSearchInput">Search all guides</label>
          <input type="search" id="guideSearchInput" placeholder="Search ${allGuides.length} guides — e.g. merge PDF, WebP, OCR, barcode, redact..." autocomplete="off" />
        </div>
        <div class="chips" id="categoryPills" role="group" aria-label="Filter by category"></div>
      </div>

      <!-- Browse by Tool Collection -->
      <details class="faq-item" style="margin-bottom:20px;">
        <summary>Browse by individual tool (${Object.keys(registry.tools).length} tool collections)</summary>
        <div class="faq-answer">
          <div class="tool-collections-grid" id="toolCollectionsGrid">
            <button type="button" class="tool-collection-btn active" data-tool-filter="all">
              <span class="tc-name">All Tools</span>
              <span class="tc-meta">${allGuides.length} guides</span>
            </button>
${Object.values(registry.tools).map(t => `            <button type="button" class="tool-collection-btn" data-tool-filter="${esc(t.id)}">
              <span class="tc-name">${esc(t.name)}</span>
              <span class="tc-meta">${toolCounts[t.id] || 0} guides &middot; ${esc(t.category)}</span>
            </button>`).join('\n')}
          </div>
        </div>
      </details>

      <p class="hint blog-count" id="resultCount" aria-live="polite">Showing ${Math.min(24, allGuides.length)} of ${allGuides.length} guides</p>

      <div class="guides-grid" id="guidesGrid">
${allGuides.map(g => `        <a class="guide-card" href="${esc(g.url)}">
          <span class="card-tag">${esc(g.toolName)}</span>
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.excerpt)}</p>
          <div class="meta"><span>Read guide &rarr;</span><span>${esc(g.readTime)}</span></div>
        </a>`).join('\n')}
      </div>

      <div class="guides-pagination" id="guidesPagination">
        <button type="button" class="btn-load-more" id="btnLoadMore">Load more guides</button>
      </div>
    </section>

    <!-- Featured Guides -->
    <section class="guides-hub-section" aria-label="Featured guides">
      <div class="guides-hub-header">
        <h2>Featured Guides</h2>
        <p>Essential workflows across image, PDF, OCR, and barcode tools.</p>
      </div>
      <div class="guides-grid">
${featured.map(g => `        <a class="guide-card" href="${esc(g.url)}">
          <span class="card-tag">${esc(g.toolName)}</span>
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.excerpt)}</p>
          <div class="meta"><span>Read guide &rarr;</span><span>${esc(g.readTime)}</span></div>
        </a>`).join('\n')}
      </div>
    </section>

    <!-- Popular Guides -->
    <section class="guides-hub-section" aria-label="Popular guides">
      <div class="guides-hub-header">
        <h2>Popular Guides</h2>
        <p>Most-read tutorials for everyday document and photo tasks.</p>
      </div>
      <div class="guides-grid">
${popular.map(g => `        <a class="guide-card" href="${esc(g.url)}">
          <span class="card-tag">${esc(g.toolName)}</span>
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.excerpt)}</p>
          <div class="meta"><span>Read guide &rarr;</span><span>${esc(g.readTime)}</span></div>
        </a>`).join('\n')}
      </div>
    </section>
  </main>

${renderFooter()}

  <script>
  (function () {
    'use strict';
    const grid = document.getElementById('guidesGrid');
    const pills = document.getElementById('categoryPills');
    const search = document.getElementById('guideSearchInput');
    const countEl = document.getElementById('resultCount');
    const loadMoreBtn = document.getElementById('btnLoadMore');
    const toolBtns = document.querySelectorAll('[data-tool-filter]');

    const PAGE_SIZE = 24;
    let allGuides = [];
    let activeCategory = 'all';
    let activeTool = 'all';
    let query = '';
    let visibleCount = PAGE_SIZE;

    function esc(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function readUrlParams() {
      const p = new URLSearchParams(window.location.search);
      if (p.get('category')) activeCategory = p.get('category');
      if (p.get('tool')) activeTool = p.get('tool');
      if (p.get('q')) { query = p.get('q').toLowerCase().trim(); search.value = p.get('q'); }
    }

    function renderCategoryPills() {
      const cats = ['all'];
      allGuides.forEach(g => {
        if (g.category && !cats.includes(g.category)) cats.push(g.category);
      });
      pills.innerHTML = '';
      cats.forEach(c => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (c.toLowerCase() === activeCategory.toLowerCase() ? ' on' : '');
        b.setAttribute('aria-pressed', String(c.toLowerCase() === activeCategory.toLowerCase()));
        b.textContent = c === 'all' ? 'All categories' : c;
        b.addEventListener('click', () => {
          activeCategory = c;
          activeTool = 'all';
          visibleCount = PAGE_SIZE;
          syncToolButtons();
          renderCategoryPills();
          renderGrid();
        });
        pills.appendChild(b);
      });
    }

    function syncToolButtons() {
      toolBtns.forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-tool-filter') === activeTool);
      });
    }

    toolBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        activeTool = btn.getAttribute('data-tool-filter') || 'all';
        activeCategory = 'all';
        visibleCount = PAGE_SIZE;
        syncToolButtons();
        renderCategoryPills();
        renderGrid();
      });
    });

    function getFiltered() {
      return allGuides.filter(g => {
        const inCat = activeCategory === 'all' || (g.category || '').toLowerCase() === activeCategory.toLowerCase();
        const inTool = activeTool === 'all' || g.toolId === activeTool;
        const hay = (g.title + ' ' + g.excerpt + ' ' + g.category + ' ' + g.toolName).toLowerCase();
        return inCat && inTool && (!query || hay.includes(query));
      });
    }

    function renderGrid() {
      const filtered = getFiltered();
      const shown = filtered.slice(0, visibleCount);
      countEl.textContent = filtered.length === 0
        ? '0 guides found'
        : 'Showing ' + shown.length + ' of ' + filtered.length + ' guides' + (query ? ' matching “' + search.value.trim() + '”' : '');

      if (!filtered.length) {
        grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><h4>No guides found</h4><p>Try another search term or switch back to All categories.</p></div>';
        loadMoreBtn.hidden = true;
        return;
      }

      grid.innerHTML = shown.map(g =>
        '<a class="guide-card" href="' + esc(g.url) + '">' +
          '<span class="card-tag">' + esc(g.toolName || g.category) + '</span>' +
          '<h3>' + esc(g.title) + '</h3>' +
          '<p>' + esc(g.excerpt) + '</p>' +
          '<div class="meta"><span>Read guide &rarr;</span><span>' + esc(g.readTime) + '</span></div>' +
        '</a>'
      ).join('');

      loadMoreBtn.hidden = shown.length >= filtered.length;
      if (!loadMoreBtn.hidden) {
        loadMoreBtn.textContent = 'Load more guides (' + (filtered.length - shown.length) + ' remaining)';
      }
    }

    loadMoreBtn.addEventListener('click', () => {
      visibleCount += PAGE_SIZE;
      renderGrid();
    });

    let timer = null;
    search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        query = search.value.toLowerCase().trim();
        visibleCount = PAGE_SIZE;
        renderGrid();
      }, 100);
    });

    fetch('/assets/data/guides-index.json')
      .then(r => r.json())
      .then(data => {
        allGuides = data.guides || [];
        readUrlParams();
        syncToolButtons();
        renderCategoryPills();
        renderGrid();
      })
      .catch(() => {});
  })();
  </script>
</body>
</html>
`;
}

function updateSitemap(guideSlugs) {
  let xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  // Remove any previously generated guides block
  xml = xml.replace(/\s*<!-- Generated Guides Knowledge Center -->[\s\S]*?<!-- End Generated Guides Knowledge Center -->\s*/g, '\n');

  const today = '2026-12-17';
  const entries = [
    `  <!-- Generated Guides Knowledge Center -->`,
    `  <url>\n    <loc>${SITE_ORIGIN}/guides/</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.92</priority>\n  </url>`,
    ...guideSlugs.map(slug =>
      `  <url>\n    <loc>${SITE_ORIGIN}/guides/${slug}/</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.75</priority>\n  </url>`
    ),
    `  <!-- End Generated Guides Knowledge Center -->`
  ].join('\n');

  xml = xml.replace(/<\/urlset>/i, `\n${entries}\n</urlset>`);
  fs.writeFileSync(SITEMAP_PATH, xml, 'utf8');
}

function generateLlmsTxt(indexGuides) {
  const lines = [];
  lines.push('# PIXNIVO');
  lines.push('');
  lines.push('> PIXNIVO (https://pixnivo.app/) is a free, privacy-first browser platform offering image optimization, online photo editing, 32 PDF tools, 12-language AI OCR, and bulk barcode/QR/GS1 AIDC tools with no sign-up and no watermarks.');
  lines.push('');
  lines.push('Most PIXNIVO tools run directly inside the user\'s web browser so files stay on the user\'s device. Server-assisted capabilities (such as Enhanced OCR, Office document conversion, PDF/A archival conversion, and permanent PDF redaction) process files transiently without permanent file storage.');
  lines.push('');

  lines.push('## Core Platform & Public Pages');
  lines.push('');
  lines.push(`- [PIXNIVO Home — Image Studio](${SITE_ORIGIN}/): Main browser-based workspace for Image Compressor, Quick Photo Editor, AI Background Remover, and Image Upscaler.`);
  lines.push(`- [EXIF Metadata Viewer & Remover](${SITE_ORIGIN}/exif-metadata-viewer-remover): 100% browser-based EXIF viewer and lossless metadata remover for JPG, PNG, WebP, TIFF, and HEIC/HEIF photos.`);
  lines.push(`- [PDF Tools Suite Hub](${SITE_ORIGIN}/pdf-tools): Hub for all 32 free PDF tools (organize, security, converters, edit, sign, OCR, and AI tools).`);
  lines.push(`- [Guides & Best Practices Directory](${SITE_ORIGIN}/guides/): Unified knowledge center with ${indexGuides.length} practical guides, search, category filters, and tool collections.`);
  lines.push(`- [PIXNIVO Blog](${SITE_ORIGIN}/blog): Editorial articles and tutorials covering image optimization, document privacy, OCR, and barcodes.`);
  lines.push(`- [About PIXNIVO](${SITE_ORIGIN}/about): Overview of PIXNIVO's privacy-first architecture and tool processing model.`);
  lines.push(`- [Contact & Support](${SITE_ORIGIN}/contact): Technical support, bug reports, advertising inquiries, and data privacy contacts.`);
  lines.push(`- [Privacy Policy](${SITE_ORIGIN}/privacy): How PIXNIVO handles browser-side and server-assisted file processing.`);
  lines.push(`- [Cookie Policy](${SITE_ORIGIN}/cookie-policy): Essential cookies, analytics, and Google AdSense consent disclosures.`);
  lines.push(`- [Terms & Conditions](${SITE_ORIGIN}/terms): Permitted use, intellectual property, and service terms.`);
  lines.push(`- [XML Sitemap](${SITE_ORIGIN}/sitemap.xml): Complete machine-readable XML sitemap of all public pages and guides.`);
  lines.push('');

  lines.push('## Tools by Category');
  lines.push('');
  for (const cat of registry.categories) {
    const catTools = Object.values(registry.tools).filter(t => t.categoryId === cat.id);
    if (!catTools.length) continue;
    lines.push(`### ${cat.name}`);
    lines.push('');
    for (const t of catTools) {
      lines.push(`- [${t.name}](${SITE_ORIGIN}${t.url}): ${t.summary}`);
    }
    lines.push('');
  }

  lines.push(`## Published Guides (${indexGuides.length} Unique Guides)`);
  lines.push('');
  for (const cat of registry.categories) {
    const catGuides = indexGuides.filter(g => g.categoryId === cat.id);
    if (!catGuides.length) continue;
    lines.push(`### ${cat.name} (${catGuides.length} guides)`);
    lines.push('');
    for (const g of catGuides) {
      lines.push(`- [${g.title}](${SITE_ORIGIN}${g.url}): ${g.excerpt}`);
    }
    lines.push('');
  }

  const outPath = path.join(ROOT, 'llms.txt');
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  return outPath;
}

function main() {
  const batchFiles = fs.readdirSync(CONTENT_DIR)
    .filter(f => f.startsWith('batch-') && f.endsWith('.js'))
    .sort();

  if (!batchFiles.length) {
    console.error('No batch-*.js files found in content/guides/');
    process.exit(1);
  }

  const rawGuides = [];
  for (const bf of batchFiles) {
    const items = require(path.join(CONTENT_DIR, bf));
    rawGuides.push(...items);
  }

  // Validate uniqueness & SEO bounds
  const seenSlugs = new Set();
  const seenTitles = new Set();
  const seenDescs = new Set();
  const errors = [];

  for (const g of rawGuides) {
    if (!g.slug || !/^[a-z0-9-]+$/.test(g.slug)) errors.push(`Invalid slug: ${g.slug}`);
    if (seenSlugs.has(g.slug)) errors.push(`Duplicate slug: ${g.slug}`);
    seenSlugs.add(g.slug);

    if (!registry.tools[g.toolId]) errors.push(`Unknown toolId "${g.toolId}" in ${g.slug}`);

    if (!g.metaTitle || g.metaTitle.length > 60 || g.metaTitle.length < 25) {
      errors.push(`metaTitle length (${(g.metaTitle || '').length}) out of 25-60 range in ${g.slug}: ${g.metaTitle}`);
    }
    if (seenTitles.has(g.metaTitle)) errors.push(`Duplicate metaTitle in ${g.slug}`);
    seenTitles.add(g.metaTitle);

    if (!g.metaDescription || g.metaDescription.length > 155 || g.metaDescription.length < 115) {
      errors.push(`metaDescription length (${(g.metaDescription || '').length}) out of 115-155 range in ${g.slug}`);
    }
    if (seenDescs.has(g.metaDescription)) errors.push(`Duplicate metaDescription in ${g.slug}`);
    seenDescs.add(g.metaDescription);
  }

  if (errors.length) {
    console.error('SEO VALIDATION FAILED:\n' + errors.map(e => '  - ' + e).join('\n'));
    process.exit(1);
  }

  // Prepare output directories
  fs.mkdirSync(GUIDES_OUT_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(DATA_OUT_PATH), { recursive: true });

  // Build unified deduplicated index (13 original root guides + 126 generated guides)
  const legacyPath = path.join(CONTENT_DIR, 'legacy-guides.js');
  const legacyRaw = fs.existsSync(legacyPath) ? require(legacyPath) : [];

  const legacyIndexed = legacyRaw.map(lg => {
    const tool = registry.tools[lg.toolId];
    if (!tool) throw new Error(`Unknown toolId "${lg.toolId}" in legacy guide ${lg.slug}`);
    return {
      id: lg.id || `legacy-${lg.slug}`,
      slug: lg.slug,
      url: lg.url,
      title: lg.title,
      metaTitle: lg.title,
      excerpt: lg.excerpt,
      toolId: lg.toolId,
      toolName: tool.name,
      toolUrl: tool.url,
      category: tool.category,
      categoryId: tool.categoryId,
      featured: Boolean(lg.featured),
      popular: Boolean(lg.popular),
      readTime: lg.readTime || '5 min read',
      words: 900,
      updatedDate: lg.updatedDate || '2026-10-23',
      isLegacyRoot: true
    };
  });

  const generatedIndexed = rawGuides.map(g => {
    const tool = registry.tools[g.toolId];
    const words = countWords(g);
    const readMins = Math.max(3, Math.round(words / 210));
    return {
      id: `guide-${g.slug}`,
      slug: g.slug,
      url: `/guides/${g.slug}/`,
      title: g.title,
      metaTitle: g.metaTitle,
      excerpt: g.metaDescription,
      toolId: g.toolId,
      toolName: tool.name,
      toolUrl: tool.url,
      category: tool.category,
      categoryId: tool.categoryId,
      featured: Boolean(g.featured),
      popular: Boolean(g.popular),
      readTime: `${readMins} min read`,
      words,
      updatedDate: g.updatedDate || '2026-12-17',
      isLegacyRoot: false
    };
  });

  // Deduplicate strictly by normalized URL so every unique guide is counted once
  const seenUrls = new Set();
  const indexGuides = [];
  for (const item of [...generatedIndexed, ...legacyIndexed]) {
    const normUrl = item.url.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(normUrl)) continue;
    seenUrls.add(normUrl);
    indexGuides.push(item);
  }

  // Render every static article page
  for (let i = 0; i < rawGuides.length; i++) {
    const g = rawGuides[i];
    const tool = registry.tools[g.toolId];
    const sameTool = indexGuides.filter(x => x.toolId === g.toolId && x.slug !== g.slug);
    const sameCat = indexGuides.filter(x => x.category === tool.category && x.toolId !== g.toolId);
    const related = [...sameTool.slice(0, 3), ...sameCat.slice(0, 3)].slice(0, 6);

    const outDir = path.join(GUIDES_OUT_DIR, g.slug);
    fs.mkdirSync(outDir, { recursive: true });
    const html = renderArticleHtml(g, tool, related.map(r => ({
      slug: r.slug,
      url: r.url,
      title: r.title,
      toolName: r.toolName,
      readTime: r.readTime,
      metaDescription: r.excerpt
    })));
    fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  }

  // Write unified central guides-index.json
  fs.writeFileSync(
    DATA_OUT_PATH,
    JSON.stringify({
      generatedAt: '2026-12-17',
      totalGuides: indexGuides.length,
      categories: registry.categories,
      tools: registry.tools,
      guides: indexGuides
    }, null, 2),
    'utf8'
  );

  // Render unified Guides Hub at guides/index.html and blog.html with unique SEO titles & descriptions
  fs.writeFileSync(path.join(GUIDES_OUT_DIR, 'index.html'), renderHubHtml(indexGuides, `${SITE_ORIGIN}/guides/`), 'utf8');
  fs.writeFileSync(path.join(ROOT, 'blog.html'), renderHubHtml(indexGuides, `${SITE_ORIGIN}/blog`, {
    title: `PIXNIVO Blog — ${indexGuides.length} Image, PDF & OCR Articles`,
    desc: `Explore ${indexGuides.length} tutorials and articles on the PIXNIVO Blog covering photo compression, private PDF workflows, AI OCR, and barcode generation.`
  }), 'utf8');

  // Keep dynamic count placeholder in index.html synchronized at build time too
  const indexPath = path.join(ROOT, 'index.html');
  if (fs.existsSync(indexPath)) {
    let idxHtml = fs.readFileSync(indexPath, 'utf8');
    idxHtml = idxHtml.replace(
      /(<span\s+data-total-guides-count>)\d+(<\/span>)/g,
      `$1${indexGuides.length}$2`
    );
    fs.writeFileSync(indexPath, idxHtml, 'utf8');
  }

  // Update sitemap.xml and llms.txt automatically from central registry
  updateSitemap(rawGuides.map(g => g.slug));
  generateLlmsTxt(indexGuides);

  const avgWords = Math.round(generatedIndexed.reduce((s, g) => s + g.words, 0) / generatedIndexed.length);
  console.log(`BUILD COMPLETE: ${indexGuides.length} total unique guides (${rawGuides.length} generated, avg ${avgWords} words + ${legacyIndexed.length} preserved root guides).`);
}

main();
