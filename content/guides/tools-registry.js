/**
 * PIXNIVO Verified Tool Registry
 * Every entry corresponds to an actual, audited tool on https://pixnivo.app
 */
module.exports = {
  categories: [
    { id: 'image-tools', name: 'Image Tools', description: 'Compress, edit, upscale, and remove backgrounds right in your browser.' },
    { id: 'pdf-organize-security', name: 'PDF Organize & Security', description: 'Merge, split, reorder, compress, encrypt, unlock, redact, and archive PDFs.' },
    { id: 'pdf-converters', name: 'PDF Converters', description: 'Convert between PDF, Word, Excel, PowerPoint, JPG, HTML, scans, and Markdown.' },
    { id: 'pdf-edit-ai', name: 'PDF Edit, Sign & AI', description: 'Edit text, sign contracts, add watermarks, repair files, run OCR, and summarize PDFs.' },
    { id: 'ai-ocr', name: 'AI OCR', description: 'Extract editable text from images, scans, receipts, and multi-page PDFs.' },
    { id: 'barcode-qr', name: 'Barcode & QR Tools', description: 'Generate retail, logistics, GS1, and QR barcodes individually or in bulk.' },
    { id: 'exif-privacy', name: 'EXIF & Privacy Tools', description: 'Inspect camera settings, GPS coordinates, and strip private EXIF metadata locally.' },
    { id: 'video-tools', name: 'Video Tools', description: 'Compress MP4, MOV, WebM, AVI, and MKV videos with fast quality, resolution, and audio controls.' }
  ],
  tools: {
    // --- IMAGE TOOLS ---
    'image-compressor': {
      id: 'image-compressor',
      name: 'Image Compressor',
      category: 'Image Tools',
      categoryId: 'image-tools',
      url: '/compress-image',
      ctaLabel: 'Open Image Compressor',
      pageGroup: 'index',
      summary: 'Compress JPG, PNG, and WebP images privately in your browser with quality and format controls.'
    },
    'quick-photo-editor': {
      id: 'quick-photo-editor',
      name: 'Quick Photo Editor',
      category: 'Image Tools',
      categoryId: 'image-tools',
      url: '/quick-photo-editor',
      ctaLabel: 'Open Photo Editor',
      pageGroup: 'index',
      summary: 'Crop, resize, rotate, flip, and adjust brightness, contrast, and saturation directly in your browser.'
    },
    'background-remover': {
      id: 'background-remover',
      name: 'AI Background Remover',
      category: 'Image Tools',
      categoryId: 'image-tools',
      url: '/remove-background',
      ctaLabel: 'Open AI Background Remover',
      pageGroup: 'index',
      summary: 'Remove image backgrounds on your device with AI segmentation and apply transparent or solid backdrops.'
    },
    'image-upscaler': {
      id: 'image-upscaler',
      name: 'Image Upscaler & Enhancer',
      category: 'Image Tools',
      categoryId: 'image-tools',
      url: '/image-upscaler',
      ctaLabel: 'Open Image Upscaler',
      pageGroup: 'image-upscaler',
      summary: 'Enlarge images 1x, 2x, 3x, or 4x with clean resampling, edge sharpening, and live before/after slider.'
    },
    'photo-studio-pro': {
      id: 'photo-studio-pro',
      name: 'Photo Studio Pro',
      category: 'Image Tools',
      categoryId: 'image-tools',
      url: '/photo-editor',
      ctaLabel: 'Launch Photo Studio Pro',
      pageGroup: 'photo-editor',
      summary: 'Full multi-layer browser photo editor with masks, selections, brushes, retouching, filters, and typography.'
    },
    'exif-metadata-viewer-remover': {
      id: 'exif-metadata-viewer-remover',
      name: 'EXIF Metadata Viewer & Remover',
      category: 'EXIF & Privacy Tools',
      categoryId: 'exif-privacy',
      url: '/exif-metadata-viewer-remover',
      ctaLabel: 'Open EXIF Viewer & Remover',
      pageGroup: 'exif-metadata-viewer-remover',
      summary: 'Inspect camera settings, timestamps, and GPS coordinates, and remove private EXIF metadata losslessly in your browser.'
    },
    'video-compressor': {
      id: 'video-compressor',
      name: 'Video Compressor',
      category: 'Video Tools',
      categoryId: 'video-tools',
      url: '/video-compressor',
      ctaLabel: 'Open Video Compressor',
      pageGroup: 'video-compressor',
      summary: 'Reduce MP4, MOV, WebM, AVI, MKV, and M4V video file sizes with presets, CRF quality, resolution, FPS, and audio controls.'
    },
    'video-trimmer': {
      id: 'video-trimmer',
      name: 'Video Trimmer & Cutter',
      category: 'Video Tools',
      categoryId: 'video-tools',
      url: '/video-trimmer',
      ctaLabel: 'Try Pixnivo Video Trimmer',
      pageGroup: 'video-trimmer',
      summary: 'Trim videos on a visual filmstrip timeline, split with the scissors tool, delete unwanted clips, and export locally in your browser.'
    },
    'video-subtitle-generator': {
      id: 'video-subtitle-generator',
      name: 'AI Video Subtitle Generator',
      category: 'Video Tools',
      categoryId: 'video-tools',
      url: '/video-subtitle-generator',
      ctaLabel: 'Open AI Subtitle Generator',
      pageGroup: 'video-subtitle-generator',
      summary: 'Generate synchronized video subtitles locally with open-source OpenAI Whisper AI, style captions, translate, and export SRT, VTT, TXT, ASS, or subtitled MP4.'
    },
    'video-to-mp3': {
      id: 'video-to-mp3',
      name: 'Video to MP3 Converter',
      category: 'Video Tools',
      categoryId: 'video-tools',
      url: '/video-to-mp3',
      ctaLabel: 'Open Video to MP3 Converter',
      pageGroup: 'video-to-mp3',
      summary: 'Extract high-quality MP3 audio from MP4, MOV, WebM, MKV, and AVI videos locally with batch queue, bitrate/sample-rate/channel controls, waveform preview, and ZIP download.'
    },
    'video-background-remover': {
      id: 'video-background-remover',
      name: 'Video Background Remover',
      category: 'Video Tools',
      categoryId: 'video-tools',
      url: '/video-background-remover',
      ctaLabel: 'Open Video Background Remover',
      pageGroup: 'video-background-remover',
      summary: 'Remove or replace video backgrounds 100% locally in your browser with MediaPipe AI, transparent WebM alpha, green screen, solid colors, blur, custom image backdrops, and live webcam preview.'
    },

    // --- PDF ORGANIZE & SECURITY ---
    'pdf-merge': {
      id: 'pdf-merge',
      name: 'Merge PDF',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/merge-pdf',
      ctaLabel: 'Open Merge PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'merge',
      summary: 'Combine multiple PDF documents into a single ordered file privately in your browser.'
    },
    'pdf-split': {
      id: 'pdf-split',
      name: 'Split PDF',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/split-pdf',
      ctaLabel: 'Open Split PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'split',
      summary: 'Extract specific page ranges or split a PDF into individual single-page documents.'
    },
    'pdf-organize': {
      id: 'pdf-organize',
      name: 'Organize, Rotate, Crop & Compare PDF',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/organize-pdf',
      ctaLabel: 'Open Organize PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'organize',
      summary: 'Reorder, delete, rotate, crop margins, or visually compare pages across PDF documents.'
    },
    'pdf-compress': {
      id: 'pdf-compress',
      name: 'Compress PDF',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/compress-pdf',
      ctaLabel: 'Open Compress PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'compress',
      summary: 'Shrink large PDF file sizes for email, portals, and archiving while keeping text readable.'
    },
    'pdf-protect-unlock': {
      id: 'pdf-protect-unlock',
      name: 'Protect & Unlock PDF',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/protect-pdf',
      ctaLabel: 'Open Protect PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'protect',
      summary: 'Add password encryption to sensitive PDFs or unlock authorized password-protected files.'
    },
    'pdf-redact': {
      id: 'pdf-redact',
      name: 'Redact PDF',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/redact-pdf',
      ctaLabel: 'Open Redact PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'redact',
      summary: 'Permanently black out and strip confidential text or regions from PDF pages.'
    },
    'pdf-pdfa': {
      id: 'pdf-pdfa',
      name: 'PDF to PDF/A Converter',
      category: 'PDF Organize & Security',
      categoryId: 'pdf-organize-security',
      url: '/pdf-to-pdfa',
      ctaLabel: 'Open PDF/A Converter',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'pdfa',
      summary: 'Convert standard PDFs into ISO-standardized PDF/A format for long-term archival compliance.'
    },

    // --- PDF CONVERTERS ---
    'pdf-to-office': {
      id: 'pdf-to-office',
      name: 'PDF to Word, Excel & PowerPoint',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/pdf-to-word',
      ctaLabel: 'Open PDF to Word',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'pdf2word',
      summary: 'Convert PDF documents into editable Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) files.'
    },
    'office-to-pdf': {
      id: 'office-to-pdf',
      name: 'Word, Excel & PowerPoint to PDF',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/word-to-pdf',
      ctaLabel: 'Open Word to PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'word2pdf',
      summary: 'Turn Word documents, Excel spreadsheets, and PowerPoint decks into clean, portable PDFs.'
    },
    'pdf-to-jpg': {
      id: 'pdf-to-jpg',
      name: 'PDF to JPG',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/pdf-to-jpg',
      ctaLabel: 'Open PDF to JPG',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'pdf2jpg',
      summary: 'Render PDF pages as crisp high-resolution JPG images for presentations, web, or sharing.'
    },
    'jpg-to-pdf': {
      id: 'jpg-to-pdf',
      name: 'JPG & Images to PDF',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/jpg-to-pdf',
      ctaLabel: 'Open JPG to PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'jpg2pdf',
      summary: 'Combine JPG, PNG, and WebP photos into a properly sized, ordered multi-page PDF.'
    },
    'html-to-pdf': {
      id: 'html-to-pdf',
      name: 'HTML to PDF',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/html-to-pdf',
      ctaLabel: 'Open HTML to PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'html2pdf',
      summary: 'Convert HTML markup and styled web layouts into clean printable PDF documents.'
    },
    'scan-to-pdf': {
      id: 'scan-to-pdf',
      name: 'Scan to PDF',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/scan-to-pdf',
      ctaLabel: 'Open Scan to PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'scan2pdf',
      summary: 'Turn phone camera captures and paper scans into crisp, deskewed PDF documents.'
    },
    'pdf-to-markdown': {
      id: 'pdf-to-markdown',
      name: 'PDF to Markdown',
      category: 'PDF Converters',
      categoryId: 'pdf-converters',
      url: '/pdf-to-markdown',
      ctaLabel: 'Open PDF to Markdown',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'pdf2md',
      summary: 'Extract structured Markdown text from PDFs for docs, wikis, Git repositories, and AI workflows.'
    },

    // --- PDF EDIT, SIGN & AI ---
    'pdf-edit': {
      id: 'pdf-edit',
      name: 'Edit PDF',
      category: 'PDF Edit, Sign & AI',
      categoryId: 'pdf-edit-ai',
      url: '/edit-pdf',
      ctaLabel: 'Open Edit PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'edit',
      summary: 'Add text annotations, drawings, shapes, and highlights directly onto PDF pages.'
    },
    'pdf-sign': {
      id: 'pdf-sign',
      name: 'Sign PDF',
      category: 'PDF Edit, Sign & AI',
      categoryId: 'pdf-edit-ai',
      url: '/sign-pdf',
      ctaLabel: 'Open Sign PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'sign',
      summary: 'Draw, type, or upload your signature and place it accurately onto contracts and forms.'
    },
    'pdf-watermark-numbers': {
      id: 'pdf-watermark-numbers',
      name: 'Watermark & Page Numbers PDF',
      category: 'PDF Edit, Sign & AI',
      categoryId: 'pdf-edit-ai',
      url: '/watermark-pdf',
      ctaLabel: 'Open Watermark PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'watermark',
      summary: 'Stamp text watermarks and automatic page numbering across multi-page PDF documents.'
    },
    'pdf-forms-repair': {
      id: 'pdf-forms-repair',
      name: 'Fill Forms & Repair PDF',
      category: 'PDF Edit, Sign & AI',
      categoryId: 'pdf-edit-ai',
      url: '/fill-pdf-forms',
      ctaLabel: 'Open Fill PDF Forms',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'forms',
      summary: 'Complete interactive PDF form fields or rebuild damaged and unreadable PDF structures.'
    },
    'pdf-ocr': {
      id: 'pdf-ocr',
      name: 'OCR PDF',
      category: 'PDF Edit, Sign & AI',
      categoryId: 'pdf-edit-ai',
      url: '/ocr-pdf',
      ctaLabel: 'Open OCR PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'ocr',
      summary: 'Run optical character recognition on scanned PDFs to extract selectable, searchable text.'
    },
    'pdf-ai-summarize-translate': {
      id: 'pdf-ai-summarize-translate',
      name: 'AI Summarize & Translate PDF',
      category: 'PDF Edit, Sign & AI',
      categoryId: 'pdf-edit-ai',
      url: '/ai-pdf-summarizer',
      ctaLabel: 'Open AI Summarize PDF',
      pageGroup: 'pdf-tools',
      pdfToolKey: 'summarize',
      summary: 'Generate concise summaries or translate PDF content into other languages directly in PIXNIVO.'
    },

    // --- AI OCR ---
    'ai-ocr': {
      id: 'ai-ocr',
      name: 'AI OCR Studio',
      category: 'AI OCR',
      categoryId: 'ai-ocr',
      url: '/ai-ocr',
      ctaLabel: 'Open AI OCR Studio',
      pageGroup: 'ai-ocr',
      summary: 'Extract text from images and PDFs in 12 languages using Enhanced or fully private in-browser OCR.'
    },

    // --- BARCODE & QR TOOLS ---
    'barcode-generator': {
      id: 'barcode-generator',
      name: 'Bulk Barcode & QR Generator',
      category: 'Barcode & QR Tools',
      categoryId: 'barcode-qr',
      url: '/barcode-tools',
      ctaLabel: 'Open Barcode Generator',
      pageGroup: 'barcode-tools',
      summary: 'Generate QR codes, Code 128, EAN-13, UPC-A, and Data Matrix labels in bulk with PDF, PNG, Word, and Excel export.'
    },
    'aidc-studio': {
      id: 'aidc-studio',
      name: 'AIDC Barcode & GTIN Studio',
      category: 'Barcode & QR Tools',
      categoryId: 'barcode-qr',
      url: '/aidc-studio',
      ctaLabel: 'Open AIDC Studio',
      pageGroup: 'aidc-studio',
      summary: 'Industrial 25+ symbology barcode generator with GTIN check-digit validation, UUIDs, GS1 Digital Links, and vector exports.'
    }
  }
};
