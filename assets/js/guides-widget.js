/**
 * PIXNIVO Tool-Page Guides Widget
 * Lightweight vanilla JS — renders related guides on each tool page
 * without touching or slowing down existing tool functionality.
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

  function renderWidget(container, guides, toolIds, headingOverride) {
    let matches = guides.filter(g => toolIds.includes(g.toolId));
    if (!matches.length) matches = guides.slice(0, 6);
    const limit = parseInt(container.getAttribute('data-guides-limit') || '6', 10);
    const shown = matches.slice(0, limit);
    const title = headingOverride || container.getAttribute('data-guides-title') || 'Helpful Guides & Tutorials';
    const filterParam = toolIds.length === 1 ? `?tool=${encodeURIComponent(toolIds[0])}` : '';

    container.innerHTML = `
      <div class="tool-guides-widget-head">
        <h2>${esc(title)}</h2>
        <a href="/guides/${filterParam}">Browse all ${guides.length}+ guides &rarr;</a>
      </div>
      <div class="tool-guides-widget-grid">
        ${shown.map(g => `
          <a class="tool-guide-mini-card" href="${esc(g.url)}">
            <span class="tg-cat">${esc(g.toolName || g.category)}</span>
            <h3>${esc(g.title)}</h3>
            <p>${esc(g.excerpt)}</p>
          </a>
        `).join('')}
      </div>
    `;
  }

  async function init() {
    const containers = document.querySelectorAll('[data-guides-widget]');
    if (!containers.length) return;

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

    containers.forEach(container => {
      const rawTools = (container.getAttribute('data-guides-tools') || '').split(',').map(s => s.trim()).filter(Boolean);
      const isPdfHub = container.getAttribute('data-guides-dynamic-pdf') === 'true';

      function update() {
        if (isPdfHub) {
          const activeToolId = mapPdfHashToToolId(window.location.hash);
          if (activeToolId) {
            const toolMeta = (data.tools || {})[activeToolId];
            renderWidget(container, guides, [activeToolId], toolMeta ? `Guides for ${toolMeta.name}` : 'Guides for This Tool');
            return;
          }
        }
        renderWidget(container, guides, rawTools);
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
