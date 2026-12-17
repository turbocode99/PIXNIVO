/**
 * PIXNIVO Unified Guides Runtime Helper
 * 1. Dynamically updates [data-total-guides-count] with the exact count of unique guides.
 * 2. Renders tool-specific guides sections on tool pages using the exact unified
 *    `.guides-section` / `.guides-grid` / `.guide-card` design language.
 */
(function () {
  'use strict';

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function mapPdfHashToToolId(hash) {
    const h = (hash || '').replace('#', '').trim().toLowerCase();
    const map = {
      merge: 'pdf-merge',
      split: 'pdf-split',
      organize: 'pdf-organize',
      rotate: 'pdf-organize',
      crop: 'pdf-organize',
      compare: 'pdf-organize',
      compress: 'pdf-compress',
      protect: 'pdf-protect-unlock',
      unlock: 'pdf-protect-unlock',
      redact: 'pdf-redact',
      pdfa: 'pdf-pdfa',
      pdf2word: 'pdf-to-office',
      pdf2pptx: 'pdf-to-office',
      pdf2xlsx: 'pdf-to-office',
      word2pdf: 'office-to-pdf',
      pptx2pdf: 'office-to-pdf',
      xlsx2pdf: 'office-to-pdf',
      pdf2jpg: 'pdf-to-jpg',
      jpg2pdf: 'jpg-to-pdf',
      img2pdf: 'jpg-to-pdf',
      html2pdf: 'html-to-pdf',
      scan2pdf: 'scan-to-pdf',
      pdf2md: 'pdf-to-markdown',
      edit: 'pdf-edit',
      sign: 'pdf-sign',
      watermark: 'pdf-watermark-numbers',
      pagenumbers: 'pdf-watermark-numbers',
      forms: 'pdf-forms-repair',
      repair: 'pdf-forms-repair',
      ocr: 'pdf-ocr',
      summarize: 'pdf-ai-summarize-translate',
      translate: 'pdf-ai-summarize-translate'
    };
    return map[h] || null;
  }

  function countUniqueGuides(guides) {
    const seen = new Set();
    for (const g of guides) {
      if (g && g.url) seen.add(g.url.replace(/\/+$/, '').toLowerCase());
    }
    return seen.size;
  }

  function renderUnifiedToolGuides(container, guides, totalUnique, toolIds, headingOverride) {
    let matches = guides.filter(g => toolIds.includes(g.toolId));
    if (!matches.length) matches = guides.slice(0, 6);
    const limit = parseInt(container.getAttribute('data-guides-limit') || '6', 10);
    const shown = matches.slice(0, limit);
    const title = headingOverride || container.getAttribute('data-guides-title') || 'Guides & best practices';
    const filterParam = toolIds.length === 1 ? `?tool=${encodeURIComponent(toolIds[0])}` : '';

    container.className = 'guides-section';
    container.innerHTML = `
      <div class="guides-head">
        <span class="section-eyebrow">Guides</span>
        <h2>${esc(title)}</h2>
        <p>Step-by-step tutorials, tips, and troubleshooting for this tool.</p>
      </div>
      <div class="guides-grid">
        ${shown.map(g => `
          <a class="guide-card" href="${esc(g.url)}">
            <span class="card-tag">${esc(g.toolName || g.category)}</span>
            <h3>${esc(g.title)}</h3>
            <p>${esc(g.excerpt)}</p>
            <div class="meta"><span>Read guide &rarr;</span><span>${esc(g.readTime || '5 min read')}</span></div>
          </a>
        `).join('')}
      </div>
      <div class="center-cta">
        <a class="btn btn-ghost" href="/guides/${filterParam}">Browse all ${totalUnique} guides <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg></a>
      </div>
    `;
  }

  async function init() {
    const countEls = document.querySelectorAll('[data-total-guides-count]');
    const containers = document.querySelectorAll('[data-guides-widget]');
    if (!countEls.length && !containers.length) return;

    let data;
    try {
      const res = await fetch('/assets/data/guides-index.json');
      if (!res.ok) return;
      data = await res.json();
    } catch (e) {
      return;
    }

    const guides = Array.isArray(data.guides) ? data.guides : [];
    if (!guides.length) return;

    const totalUnique = countUniqueGuides(guides);

    // 1. Dynamically sync all total guide count badges across the page
    countEls.forEach(el => {
      el.textContent = String(totalUnique);
    });

    // 2. Render tool-specific guides on tool pages using unified .guides-section design
    containers.forEach(container => {
      const rawTools = (container.getAttribute('data-guides-tools') || '').split(',').map(s => s.trim()).filter(Boolean);
      const isPdfHub = container.getAttribute('data-guides-dynamic-pdf') === 'true';

      function update() {
        if (isPdfHub) {
          const activeToolId = mapPdfHashToToolId(window.location.hash);
          if (activeToolId) {
            const toolMeta = (data.tools || {})[activeToolId];
            renderUnifiedToolGuides(container, guides, totalUnique, [activeToolId], toolMeta ? `Guides for ${toolMeta.name}` : 'Guides & best practices');
            return;
          }
        }
        renderUnifiedToolGuides(container, guides, totalUnique, rawTools);
      }

      update();
      if (isPdfHub) {
        window.addEventListener('hashchange', update);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
