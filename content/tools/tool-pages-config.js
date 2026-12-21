/**
 * PIXNIVO Dedicated Tool Pages Registry (1 Page = 1 Working Tool)
 * Covers all 35 tools that previously lived only as tabs/cards inside index.html (3) and pdf-tools.html (32).
 * Combined with the 6 existing standalone tool pages (/photo-editor, /image-upscaler, /ai-ocr,
 * /aidc-studio, /barcode-tools, /exif-metadata-viewer-remover), all 41 tools have dedicated SEO URLs.
 */

'use strict';

module.exports = [
  // =========================================================================
  // IMAGE TOOLS (3 new dedicated pages; /image-upscaler & /photo-editor already standalone)
  // =========================================================================
  {
    slug: 'compress-image',
    source: 'index',
    stageId: 'stage-compress',
    category: 'Image Tools',
    categoryHref: '/',
    navActive: 'home',
    guideToolId: 'image-compressor',
    name: 'Compress Image',
    h1: 'Compress Images Online for Free',
    title: 'Compress Images Free — Shrink JPG, PNG & WebP Fast | PIXNIVO',
    description: 'Cut image file sizes fast without blurry quality. Compress JPG, PNG, WebP & HEIC with live preview right in your browser — 100% free, private, zero uploads.',
    subtitle: 'Reduce JPG, PNG, and WebP file sizes in seconds directly in your browser—no uploads, no watermarks, and instant quality control.',
    badge: '100% Browser-Based · Photos Never Leave Your Device',
    steps: [
      'Drop your JPG, PNG, WebP, or HEIC image into the upload area or click browse.',
      'Choose your output format (JPG for photos, WebP for smallest web size, or PNG for transparency).',
      'Adjust the quality slider or max width while checking the live compressed size preview.',
      'Click Download to save the optimized copy while keeping your original image untouched.'
    ],
    features: [
      'Local browser compression keeps personal photos, IDs, and client designs completely private.',
      'Live byte-size comparison shows exact savings before you download.',
      'Format conversion between JPG, PNG, and WebP built right into the workflow.',
      'Works on Android, iPhone, iPad, Windows, and Mac with zero file-count paywalls.'
    ],
    related: ['quick-photo-editor', 'remove-background', 'image-upscaler', 'exif-metadata-viewer-remover'],
    faqs: [
      ['How do I compress an image online without losing quality?', 'Upload your image, keep quality between 75% and 85%, and pick JPG or WebP. Most camera photos shrink by 50–80% with little to no visible quality change.'],
      ['Which image formats can I compress?', 'You can upload JPG, JPEG, PNG, WebP, and HEIC images and export to JPG, PNG, or WebP.'],
      ['Are my photos uploaded to a remote server?', 'No. Compression runs locally inside your browser memory so your files never leave your device.'],
      ['How do I preserve transparent backgrounds when compressing?', 'Select PNG or WebP as your output format. JPG does not support transparency.'],
      ['Is Pixnivo Image Compressor free with no watermarks?', 'Yes. Compress as many images as you need for free without creating an account or seeing watermarks.']
    ]
  },
  {
    slug: 'quick-photo-editor',
    source: 'index',
    stageId: 'stage-edit',
    category: 'Image Tools',
    categoryHref: '/',
    navActive: 'home',
    guideToolId: 'quick-photo-editor',
    name: 'Quick Photo Editor',
    h1: 'Quick Photo Editor Online Free',
    title: 'Free Photo Editor — Crop, Resize & Adjust Online | PIXNIVO',
    description: 'Crop, resize, rotate, flip & fine-tune brightness, contrast and saturation in seconds. Instant browser photo editing with zero watermarks and no sign-up.',
    subtitle: 'Crop to aspect ratios, resize dimensions, rotate, flip, and fine-tune exposure and filters right in your browser with instant preview.',
    badge: '100% Browser-Based · Zero Uploads',
    steps: [
      'Drop a JPG, PNG, WebP, or HEIC photo into the editor or paste from clipboard.',
      'Pick a crop ratio (1:1, 4:3, 16:9, or free), rotate or flip, and adjust brightness, contrast, saturation, or blur.',
      'Apply optional one-click color filters and check the live canvas preview.',
      'Select your export format (JPG, PNG, or WebP) and click Download.'
    ],
    features: [
      'Real-time HTML5 canvas preview responds immediately to every slider and crop change.',
      'Preset aspect ratios make social posts, thumbnails, and ID crops effortless.',
      'Non-destructive local editing leaves your original photo untouched on disk.',
      'Need layers, masks, or perspective correction? Jump straight into Photo Studio Pro.'
    ],
    related: ['compress-image', 'photo-editor', 'remove-background', 'image-upscaler'],
    faqs: [
      ['What edits are available in the Quick Photo Editor?', 'You can crop, rotate 90°, flip horizontally or vertically, apply filters, and adjust brightness, contrast, saturation, and blur.'],
      ['Does editing overwrite my original image?', 'No. All changes happen on an in-memory copy and downloading creates a new edited file.'],
      ['Can I use this photo editor on my phone?', 'Yes. Touch controls, mobile gallery uploads, and direct downloads work on both iOS and Android browsers.'],
      ['When should I use Photo Studio Pro instead?', 'Use Photo Studio Pro when you need multi-layer editing, brushes, eraser, clone stamp, straighten, or perspective warp.'],
      ['Are my photos uploaded to a server?', 'No. All image editing runs 100% locally inside your web browser.']
    ]
  },
  {
    slug: 'remove-background',
    source: 'index',
    stageId: 'stage-bg',
    category: 'Image Tools',
    categoryHref: '/',
    navActive: 'home',
    guideToolId: 'background-remover',
    name: 'AI Background Remover',
    h1: 'Remove Image Background Online Free',
    title: 'Free AI Background Remover — Transparent PNG in 1 Click | PIXNIVO',
    description: 'Erase photo backgrounds automatically with on-device AI. Download crisp transparent PNGs or swap in solid & blurred backdrops — 100% free, no uploads.',
    subtitle: 'Cut out portraits, products, and logos cleanly using on-device AI—export transparent PNGs or swap in solid or blurred backdrops privately.',
    badge: 'On-Device AI · Photos Stay Private',
    steps: [
      'Upload a JPG, PNG, WebP, or HEIC image containing a clear subject.',
      'Click Remove Background to run the local AI segmentation model in your browser.',
      'Keep a transparent PNG, pick a white or custom color backdrop, or enable background blur.',
      'Refine edges with the built-in touch-up eraser if needed, then download your PNG.'
    ],
    features: [
      'Runs AI segmentation locally in your browser so product photos and portraits are never uploaded.',
      'Supports transparent PNG cutouts, pure white e-commerce backgrounds, custom colors, and soft blur.',
      'Built-in manual refinement eraser with undo lets you clean tricky edges.',
      'Completely free with full-resolution downloads and zero watermarks.'
    ],
    related: ['compress-image', 'quick-photo-editor', 'photo-editor', 'image-upscaler'],
    faqs: [
      ['Does Pixnivo upload my photos to remove the background?', 'No. The open-source AI model downloads once into your browser cache and runs locally on your device.'],
      ['Why does the very first removal take slightly longer?', 'The first run caches the AI segmentation weights in your browser. Every photo after that processes much faster.'],
      ['Can I add a pure white background for product listings or passport photos?', 'Yes. After removing the background, click the white color swatch and download the clean result.'],
      ['What file format is exported?', 'Cutouts export as lossless PNG to preserve crisp transparent edges.'],
      ['Is there any watermark or sign-up required?', 'No watermarks, no sign-up, and no per-image credits required.']
    ]
  },

  // =========================================================================
  // PDF ORGANIZE & SECURITY (11 PDF Tools)
  // =========================================================================
  {
    slug: 'merge-pdf',
    source: 'pdf',
    stageId: 'stage-merge',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-merge',
    name: 'Merge PDF',
    h1: 'Merge PDF Files Online for Free',
    title: 'Merge PDF Online Free — Combine Files in Seconds | PIXNIVO',
    description: 'Combine multiple PDF documents into one clean file in your exact page order. Fast, 100% private browser merging with zero uploads, limits or watermarks.',
    subtitle: 'Combine two or more PDF documents into a single clean file in seconds—reorder pages freely with on-device browser processing.',
    badge: 'Processed On-Device · No Watermarks',
    steps: [
      'Drop two or more PDF files into the Merge PDF workspace or click browse.',
      'Use the Up and Down buttons to arrange documents in your exact desired order.',
      'Click Merge PDFs to combine every page into one clean PDF document.',
      'Download your merged PDF immediately or click Clear to start a new batch.'
    ],
    features: [
      'Combines PDFs locally in your browser using pdf-lib without rasterizing sharp vector text.',
      'Shows live per-file page counts and file sizes before merging.',
      'Supports unlimited reordering, adding more PDFs, and one-click queue clearing.',
      'Works smoothly on iPhone, Android, Windows, and Mac with zero watermarks.'
    ],
    related: ['split-pdf', 'organize-pdf', 'compress-pdf', 'images-to-pdf'],
    faqs: [
      ['How do I merge multiple PDF files into one?', 'Select or drag two or more PDFs into the box above, put them in order, and click Merge PDFs.'],
      ['Are my PDFs uploaded to a server when merging?', 'Standard PDF merging runs 100% locally in your browser. Only damaged or encrypted PDFs that fail browser parsing use a transient fallback without storage.'],
      ['Does merging PDFs reduce text or image quality?', 'No. Original PDF pages and vector fonts are copied directly without re-compression.'],
      ['Can I merge PDFs on my phone?', 'Yes. Tap the upload area to pick PDFs from your phone Files app, reorder them, and save the combined file.'],
      ['Is Merge PDF free with no page limits?', 'Yes, completely free with zero watermarks and no sign-up.']
    ]
  },
  {
    slug: 'split-pdf',
    source: 'pdf',
    stageId: 'stage-split',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-split',
    name: 'Split PDF',
    h1: 'Split PDF Online for Free',
    title: 'Split PDF Online Free — Extract Pages Instantly | PIXNIVO',
    description: 'Pull out exact page ranges or split every PDF page into separate files in seconds. Runs privately on your device — 100% free, no login, no watermarks.',
    subtitle: 'Extract specific pages or burst every page of a PDF into separate files inside a ZIP archive—processed privately on your device.',
    badge: 'Processed On-Device · Instant Range Validation',
    steps: [
      'Drop your PDF into the Split PDF upload area or tap to browse.',
      'Enter specific page ranges (for example: 1-3, 5) or leave the field blank to extract every page into a ZIP.',
      'Click Split Document to generate your extracted PDF or ZIP archive.',
      'Download the result right away while your original PDF stays untouched.'
    ],
    features: [
      'Supports both custom page ranges (single extracted PDF) and full-document burst (ZIP of single-page PDFs).',
      'Automatically validates requested page numbers against the document page count.',
      'Runs locally in your browser using pdf-lib and JSZip for complete document privacy.',
      'Includes a one-click Clear button and full mobile browser compatibility.'
    ],
    related: ['merge-pdf', 'organize-pdf', 'compress-pdf', 'rotate-pdf'],
    faqs: [
      ['Can I extract only selected pages from a large PDF?', 'Yes. Enter comma-separated page numbers or ranges such as "1-3, 7, 10-12" and click Split Document.'],
      ['How do I split every page into its own separate PDF?', 'Leave the page range box empty and click Split Document to download a ZIP containing page-1.pdf, page-2.pdf, and so on.'],
      ['Does Split PDF work on iPhone and Android?', 'Yes. Select any PDF from your phone storage, pick your range, and download the output directly.'],
      ['Are my files uploaded when splitting a PDF?', 'No. Standard PDF splitting runs directly inside your browser memory.'],
      ['What if I enter a page number beyond the PDF length?', 'Pixnivo checks your range against the actual page count and alerts you immediately instead of creating a broken file.']
    ]
  },
  {
    slug: 'organize-pdf',
    source: 'pdf',
    stageId: 'stage-organize',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-organize',
    name: 'Organize PDF',
    h1: 'Organize PDF Pages Online Free',
    title: 'Organize PDF Pages Free — Reorder, Rotate & Delete | PIXNIVO',
    description: 'Visually drag and drop PDF pages into order, rotate sideways scans, or delete blank pages in seconds. 100% private in-browser PDF organizer — free.',
    subtitle: 'Preview every page thumbnail, drag pages into a new order, rotate sideways scans, or delete unwanted pages locally in your browser.',
    badge: 'Processed On-Device · Visual Page Grid',
    steps: [
      'Upload your PDF to render visual thumbnails of every page.',
      'Drag and drop pages into the exact order you want, or rotate and delete individual pages.',
      'Click Save Organized PDF to rebuild the document cleanly.',
      'Download your updated PDF with zero watermarks.'
    ],
    features: [
      'Interactive visual thumbnail grid makes rearranging long contracts and reports intuitive.',
      'Rotate individual sideways pages or remove blank separator pages in one pass.',
      'Runs 100% locally in your browser so sensitive documents stay on your device.',
      'Preserves sharp vector text, links, and original page quality.'
    ],
    related: ['merge-pdf', 'split-pdf', 'rotate-pdf', 'crop-pdf'],
    faqs: [
      ['Can I delete a single blank page from a PDF?', 'Yes. Upload the PDF, click the remove button on the blank page thumbnail, and click Save Organized PDF.'],
      ['Can I rotate just one page instead of the whole document?', 'Yes. Each page card has its own rotate control so you can fix individual sideways scans.'],
      ['Does organizing pages reduce quality?', 'No. Pages are copied directly without re-compressing text or graphics.'],
      ['Are my PDFs uploaded to a server?', 'No. Thumbnail rendering and page reorganization run locally in your browser.'],
      ['Is Organize PDF free?', 'Yes, completely free with no watermarks or registration.']
    ]
  },
  {
    slug: 'rotate-pdf',
    source: 'pdf',
    stageId: 'stage-rotate',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-organize',
    name: 'Rotate PDF',
    h1: 'Rotate PDF Pages Online for Free',
    title: 'Rotate PDF Online Free — Fix Sideways Pages Fast | PIXNIVO',
    description: 'Turn upside-down or sideways PDF pages 90°, 180°, or 270° and save permanently in one click. Fast, private browser rotation with zero uploads or sign-up.',
    subtitle: 'Fix sideways or upside-down PDF documents permanently by rotating all pages 90°, 180°, or 270° directly in your browser.',
    badge: 'Processed On-Device · Permanent Rotation',
    steps: [
      'Drop your PDF file into the Rotate PDF workspace.',
      'Choose the rotation angle: 90° clockwise, 180° flip, or 270° (90° counter-clockwise).',
      'Click Rotate PDF to apply the rotation permanently to the PDF metadata.',
      'Download your upright PDF immediately.'
    ],
    features: [
      'Saves permanent PDF rotation so the document opens upright in every viewer and printer.',
      'Lossless rotation preserves 100% of vector text sharpness and original file size.',
      'Processes entirely inside your browser with zero server uploads.',
      'Need to rotate only specific pages? Use Organize PDF for per-page rotation.'
    ],
    related: ['organize-pdf', 'crop-pdf', 'split-pdf', 'merge-pdf'],
    faqs: [
      ['Is the rotation permanent when I send the PDF to someone else?', 'Yes. Unlike temporary viewer rotation, Pixnivo writes the updated page rotation into the PDF file itself.'],
      ['Does rotating a PDF lower its quality?', 'No. Rotation updates the page geometry without re-encoding images or fonts.'],
      ['Can I rotate only one page instead of all pages?', 'Yes—open Organize PDF to rotate individual pages selectively.'],
      ['Are my files uploaded to a server?', 'No. PDF rotation runs 100% locally in your browser.'],
      ['Is Rotate PDF free?', 'Yes, free and watermark-free.']
    ]
  },
  {
    slug: 'crop-pdf',
    source: 'pdf',
    stageId: 'stage-crop',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-organize',
    name: 'Crop PDF',
    h1: 'Crop PDF Margins Online for Free',
    title: 'Crop PDF Online Free — Trim Margins & White Space | PIXNIVO',
    description: 'Remove extra margins, headers, or footers from PDF pages with exact millimeter precision. Clean, private in-browser PDF cropping — 100% free, no watermarks.',
    subtitle: 'Trim uniform white borders and excess margins across all pages of your PDF document locally in your browser.',
    badge: 'Processed On-Device · Lossless Crop Box',
    steps: [
      'Upload your PDF document into the Crop PDF dropzone.',
      'Enter the margin trim amount in points (e.g., 20 pt to 72 pt).',
      'Click Crop PDF to update the PDF crop box cleanly across all pages.',
      'Download your trimmed PDF immediately.'
    ],
    features: [
      'Adjusts the PDF CropBox directly without rasterizing text or degrading print clarity.',
      'Ideal for trimming wide borders on scanned articles, slides, and e-reader documents.',
      'Runs 100% locally inside your browser for complete document privacy.',
      'Fast, free, and watermark-free on both desktop and mobile.'
    ],
    related: ['rotate-pdf', 'organize-pdf', 'compress-pdf', 'split-pdf'],
    faqs: [
      ['How much is 1 point when cropping PDF margins?', 'In PDF measurements, 72 points equals 1 inch (about 25.4 mm). A 36 pt crop trims half an inch from each edge.'],
      ['Does cropping a PDF make text blurry?', 'No. Pixnivo adjusts the vector CropBox without converting text to images.'],
      ['Are my PDFs uploaded to a server?', 'No. Cropping runs locally in your browser memory.'],
      ['Will my original PDF be modified?', 'No. A separate cropped PDF copy is generated for download.'],
      ['Is Crop PDF free?', 'Yes, completely free with no sign-up or watermarks.']
    ]
  },
  {
    slug: 'compare-pdf',
    source: 'pdf',
    stageId: 'stage-compare',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-organize',
    name: 'Compare PDF',
    h1: 'Compare Two PDF Files Side by Side',
    title: 'Compare PDF Files Free — Spot Visual Changes Fast | PIXNIVO',
    description: 'Compare two PDF versions side by side and highlight every text or layout change in red instantly. 100% private browser diff — zero server uploads or login.',
    subtitle: 'Load two versions of a contract, report, or design proof and inspect page-by-page differences side by side locally in your browser.',
    badge: 'Processed On-Device · Confidential Diff',
    steps: [
      'Upload the original (Document A) and revised (Document B) PDF files.',
      'Click Compare Documents to render synchronized pages side by side.',
      'Review visual layout and text differences across matching pages.',
      'Everything stays private in your browser memory.'
    ],
    features: [
      'Zero-upload comparison keeps confidential legal contracts and drafts completely private.',
      'Side-by-side canvas rendering makes layout shifts, missing clauses, and edits easy to spot.',
      'Works on modern desktop and tablet browsers without installing desktop software.',
      'Free to use with no file count limits.'
    ],
    related: ['merge-pdf', 'redact-pdf', 'sign-pdf', 'edit-pdf'],
    faqs: [
      ['Are my contracts uploaded when comparing two PDFs?', 'No. Both PDFs are rendered and compared locally inside your browser using PDF.js.'],
      ['Can I compare PDFs with different page counts?', 'Yes. Pixnivo compares matching page numbers and alerts you to extra pages.'],
      ['Does Compare PDF work on scanned documents?', 'Yes. Because pages are rendered visually side by side, you can compare scanned PDFs as well as digital ones.'],
      ['Do I need an account to compare files?', 'No registration or subscription is required.'],
      ['Which browsers are supported?', 'Chrome, Edge, Safari, and Firefox on Windows, macOS, and tablets.']
    ]
  },
  {
    slug: 'compress-pdf',
    source: 'pdf',
    stageId: 'stage-compress',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-compress',
    name: 'Compress PDF',
    h1: 'Compress PDF Files Online for Free',
    title: 'Compress PDF Online Free — Reduce Size, Keep Clarity | PIXNIVO',
    description: 'Shrink heavy PDFs for email, portals & uploads with Light, Balanced, or Strong compression while keeping text crisp. Free, private, zero watermarks.',
    subtitle: 'Make oversized PDFs smaller for email attachments, job portals, and government forms—processed privately on your device.',
    badge: 'Processed On-Device · Size Comparison',
    steps: [
      'Drop your large PDF file into the Compress PDF upload box.',
      'Select your preferred compression preset (Balanced or Strong compression).',
      'Click Compress PDF and watch the live page-by-page optimization progress.',
      'Review the exact before/after size reduction and download your smaller PDF.'
    ],
    features: [
      'Runs locally in your browser so sensitive bank statements, resumes, and scans stay private.',
      'Reports exact percentage saved and before/after byte sizes.',
      'Ideal for meeting strict 1 MB, 2 MB, or 5 MB upload limits on forms and email.',
      'Free with zero watermarks and instant mobile compatibility.'
    ],
    related: ['merge-pdf', 'split-pdf', 'images-to-pdf', 'pdf-to-jpg'],
    faqs: [
      ['How much smaller can Compress PDF make my file?', 'Scanned and photo-heavy PDFs often shrink by 50–85%. Already-compact text-only PDFs see smaller reductions because there is little redundant image data left.'],
      ['Are my PDFs uploaded to a server?', 'No. PDF compression runs directly in your browser on your own device.'],
      ['Does compressing a PDF work on mobile phones?', 'Yes. You can compress PDFs on Android and iPhone browsers directly.'],
      ['Will my original PDF be overwritten?', 'No. Your source file stays untouched and a new compressed copy is downloaded.'],
      ['Is Compress PDF free without watermarks?', 'Yes, completely free with no watermarks or daily limits.']
    ]
  },
  {
    slug: 'protect-pdf',
    source: 'pdf',
    stageId: 'stage-protect',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-protect-unlock',
    name: 'Protect PDF',
    h1: 'Protect PDF with Password Online Free',
    title: 'Protect PDF with Password Free — Encrypt Files Fast | PIXNIVO',
    description: 'Lock confidential PDFs with strong password encryption right in your browser before sharing. Zero server uploads, 100% free, instant encrypted download.',
    subtitle: 'Add strong AES password encryption to confidential PDF documents before emailing, archiving, or sharing online.',
    badge: 'AES Encryption · Zero Storage',
    steps: [
      'Upload the PDF document you want to lock.',
      'Enter a strong password that recipients will need to open the document.',
      'Click Protect PDF to apply AES password encryption.',
      'Download your encrypted PDF and share the password separately.'
    ],
    features: [
      'Applies industry-standard AES PDF encryption compatible with Adobe Acrobat, Preview, Chrome, and Edge.',
      'Files are encrypted transiently in memory with zero permanent storage.',
      'Preserves all original pages, formatting, bookmarks, and text.',
      'Free to use with no watermarks or account required.'
    ],
    related: ['unlock-pdf', 'redact-pdf', 'sign-pdf', 'watermark-pdf'],
    faqs: [
      ['What encryption is used to protect my PDF?', 'Pixnivo encrypts PDFs using standard AES password protection supported by all major PDF readers.'],
      ['What if I forget the password I set?', 'Because Pixnivo does not store your file or password, forgotten passwords cannot be recovered. Keep a copy in a password manager.'],
      ['Does password-protecting a PDF alter its layout?', 'No. All pages, fonts, and images remain visually identical.'],
      ['Are my files stored on your server?', 'No. Files are processed transiently in memory and deleted immediately after returning the encrypted PDF.'],
      ['Is Protect PDF free?', 'Yes, completely free with no watermarks.']
    ]
  },
  {
    slug: 'unlock-pdf',
    source: 'pdf',
    stageId: 'stage-unlock',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-protect-unlock',
    name: 'Unlock PDF',
    h1: 'Unlock PDF Online for Free',
    title: 'Unlock PDF Online Free — Remove PDF Password Fast | PIXNIVO',
    description: 'Remove password protection from your authorized PDF files in seconds so you can print, copy & share freely. Private browser unlocking with zero uploads.',
    subtitle: 'Remove repetitive open passwords and printing/copying restrictions from PDF documents you own or are authorized to access.',
    badge: 'Transient Processing · Zero Storage',
    steps: [
      'Select the password-protected PDF from your device.',
      'Enter the authorized document password (if required to open).',
      'Click Unlock PDF to generate a decrypted, unrestricted copy.',
      'Download your unlocked PDF immediately.'
    ],
    features: [
      'Eliminates tedious password prompts on bank statements and archived documents you own.',
      'Preserves 100% of original text, tables, and vector graphics.',
      'Processed transiently with zero file retention.',
      'Works on desktop and mobile browsers for free.'
    ],
    related: ['protect-pdf', 'merge-pdf', 'split-pdf', 'compress-pdf'],
    faqs: [
      ['Can Unlock PDF crack an unknown password?', 'No. Strong AES-encrypted PDFs require the authorized password to decrypt. Owner-only print/copy restrictions can be removed cleanly.'],
      ['Are my unlocked documents saved on your servers?', 'No. Documents are processed transiently in memory and discarded immediately.'],
      ['Does unlocking change the visual layout?', 'No. All pages and fonts stay identical.'],
      ['Can I merge an unlocked PDF with other files?', 'Yes—once unlocked, you can open it directly in Merge PDF or Split PDF.'],
      ['Is Unlock PDF free?', 'Yes, free and watermark-free.']
    ]
  },
  {
    slug: 'redact-pdf',
    source: 'pdf',
    stageId: 'stage-redact',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-redact',
    name: 'Redact PDF',
    h1: 'Permanently Redact PDF Online Free',
    title: 'Redact PDF Online Free — Permanently Black Out Info | PIXNIVO',
    description: 'Permanently erase sensitive names, numbers & clauses from PDFs—not just visual boxes. True content removal so hidden data can never be copied or recovered.',
    subtitle: 'Permanently remove confidential keywords, SSNs, emails, or client names from the underlying PDF content stream before sharing.',
    badge: 'True Stream Redaction · Zero Retention',
    steps: [
      'Upload the PDF document containing sensitive text.',
      'Enter the exact words or phrases to permanently redact.',
      'Click Redact PDF to expunge matching text from the PDF stream.',
      'Download the sanitized PDF and verify that hidden text cannot be copied.'
    ],
    features: [
      'Performs true PDF stream redaction rather than superficial black rectangles that can be copy-pasted.',
      'Reports the exact number of redacted occurrences found in the document.',
      'Processes files transiently with zero server retention.',
      'Free to use with no watermarks or registration.'
    ],
    related: ['protect-pdf', 'compare-pdf', 'sign-pdf', 'watermark-pdf'],
    faqs: [
      ['Why is drawing a black rectangle not real PDF redaction?', 'A simple black box only hides text visually—anyone can still select, copy, or search the underlying text. True redaction removes the text from the PDF stream permanently.'],
      ['Can redacted text be recovered afterward?', 'No. Expunged text is physically removed from the downloaded copy. Keep your original file archived separately if needed.'],
      ['Does Redact PDF work on scanned image PDFs?', 'Stream text redaction targets searchable text inside PDFs. For scanned image PDFs, run OCR first or mask areas in Photo Studio Pro.'],
      ['Are my confidential files stored?', 'No. Files are processed transiently in memory and deleted immediately.'],
      ['Is Redact PDF free?', 'Yes, completely free with zero watermarks.']
    ]
  },
  {
    slug: 'pdf-to-pdfa',
    source: 'pdf',
    stageId: 'stage-pdfa',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-pdfa',
    name: 'PDF to PDF/A',
    h1: 'Convert PDF to PDF/A Online Free',
    title: 'Convert PDF to PDF/A Free — ISO Archival Compliance | PIXNIVO',
    description: 'Convert standard PDFs into ISO-compliant PDF/A files built for legal, government & long-term archiving. Fast, free online conversion with no sign-up.',
    subtitle: 'Convert PDFs into self-contained ISO 19005-1 (PDF/A-1b) archival documents required by courts, tax portals, and record archives.',
    badge: 'ISO 19005-1 Archival · Zero Storage',
    steps: [
      'Upload the PDF file you need to archive.',
      'Click Convert to PDF/A to embed required archival metadata and conformance structures.',
      'Wait a few seconds for conversion to complete.',
      'Download your PDF/A-compliant document immediately.'
    ],
    features: [
      'Targets ISO 19005-1 (PDF/A-1b) compliance for government, legal, and corporate archiving.',
      'Preserves readable text, tables, and page geometry.',
      'Processed transiently with zero document retention.',
      'Free to use without expensive desktop Acrobat licenses.'
    ],
    related: ['protect-pdf', 'compress-pdf', 'merge-pdf', 'repair-pdf'],
    faqs: [
      ['What is the difference between PDF and PDF/A?', 'PDF/A is an ISO-standardized archival subset of PDF designed so documents render identically decades from now without external font or script dependencies.'],
      ['Who requires PDF/A format?', 'Courts, government e-filing portals, university thesis repositories, and tax/accounting archives frequently require PDF/A.'],
      ['Are my legal or tax files stored on your server?', 'No. Conversions run transiently in memory and files are deleted right after download.'],
      ['Does PDF/A conversion add watermarks?', 'Never. Every converted file is completely clean.'],
      ['Is PDF to PDF/A free?', 'Yes, 100% free with no account required.']
    ]
  },

  // =========================================================================
  // PDF CONVERTERS (11 PDF Tools)
  // =========================================================================
  {
    slug: 'pdf-to-word',
    source: 'pdf',
    stageId: 'stage-pdf2word',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-to-office',
    name: 'PDF to Word',
    h1: 'Convert PDF to Word (DOCX) Online Free',
    title: 'PDF to Word Converter Free — Editable DOCX in Seconds | PIXNIVO',
    description: 'Turn locked PDFs into clean, editable Word (.docx) documents while keeping paragraphs, headings & tables intact. Fast, free conversion with no sign-up.',
    subtitle: 'Turn static PDF reports, resumes, and contracts into cleanly editable Microsoft Word (.docx) documents in seconds.',
    badge: 'Editable DOCX · Zero Watermarks',
    steps: [
      'Drop your PDF file into the PDF to Word upload box.',
      'Click Convert to Word to extract text, headings, and layout into DOCX format.',
      'Wait briefly while the document structure is reconstructed.',
      'Download your editable .docx file and open it in Word, Google Docs, or LibreOffice.'
    ],
    features: [
      'Produces standard .docx files compatible with Microsoft Word, Google Docs, and Apple Pages.',
      'Retains paragraphs, lists, and document flow so you can edit immediately.',
      'Processes documents transiently with zero permanent file storage.',
      'Free to use with no email registration or watermarks.'
    ],
    related: ['word-to-pdf', 'pdf-to-excel', 'pdf-to-powerpoint', 'edit-pdf'],
    faqs: [
      ['Can I edit the converted Word document in Google Docs or Microsoft Word?', 'Yes. The output is a standard .docx file that opens cleanly in Microsoft Word, Google Docs, and LibreOffice Writer.'],
      ['What if my PDF is a scanned image?', 'Scanned PDFs contain pictures of text rather than selectable text. Run OCR PDF or AI OCR first to extract editable text.'],
      ['Are my resumes or contracts stored after conversion?', 'No. Files are converted transiently and discarded immediately.'],
      ['Is there any watermark added to the DOCX?', 'Never. Your exported Word file is completely clean.'],
      ['Is PDF to Word free?', 'Yes, completely free with no sign-up required.']
    ]
  },
  {
    slug: 'pdf-to-powerpoint',
    source: 'pdf',
    stageId: 'stage-pdf2pptx',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-to-office',
    name: 'PDF to PowerPoint',
    h1: 'Convert PDF to PowerPoint (PPTX) Online Free',
    title: 'PDF to PowerPoint Free — Convert PDF to PPTX Slides | PIXNIVO',
    description: 'Convert PDF decks and reports into editable PowerPoint (.pptx) slides in seconds. Preserve slide visuals and layout cleanly — 100% free, no watermarks.',
    subtitle: 'Transform PDF presentation handouts back into editable PowerPoint (.pptx) slides ready for Microsoft PowerPoint or Google Slides.',
    badge: 'Editable PPTX · Zero Watermarks',
    steps: [
      'Upload your PDF presentation into the workspace.',
      'Click Convert to PowerPoint to map each PDF page onto a presentation slide.',
      'Wait briefly for slide generation to finish.',
      'Download your .pptx deck and edit it in PowerPoint or Google Slides.'
    ],
    features: [
      'Exports standard .pptx files compatible with PowerPoint, Keynote, and Google Slides.',
      'Converts each PDF page into an organized slide.',
      'Processes files transiently without storing your decks.',
      'Free, fast, and watermark-free.'
    ],
    related: ['powerpoint-to-pdf', 'pdf-to-word', 'pdf-to-jpg', 'compress-pdf'],
    faqs: [
      ['Will each PDF page become one PowerPoint slide?', 'Yes. Each page of your PDF is converted into its own slide in the resulting .pptx file.'],
      ['Can I open the result in Google Slides?', 'Yes. Standard .pptx files import directly into Google Slides, PowerPoint, and Apple Keynote.'],
      ['Are my pitch decks stored on your servers?', 'No. Presentations are processed transiently and deleted immediately.'],
      ['Does conversion add watermarks?', 'No watermarks are ever added.'],
      ['Is PDF to PowerPoint free?', 'Yes, completely free with no account required.']
    ]
  },
  {
    slug: 'pdf-to-excel',
    source: 'pdf',
    stageId: 'stage-pdf2xlsx',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-to-office',
    name: 'PDF to Excel',
    h1: 'Convert PDF to Excel (XLSX) Online Free',
    title: 'PDF to Excel Converter Free — Extract Tables to XLSX | PIXNIVO',
    description: 'Extract financial tables, invoices and structured data from PDFs straight into editable Excel (.xlsx) spreadsheets. Fast, accurate and free — no login.',
    subtitle: 'Turn locked PDF tables, invoices, and financial reports into clean, editable Microsoft Excel (.xlsx) spreadsheets.',
    badge: 'Editable XLSX · Zero Watermarks',
    steps: [
      'Upload the PDF containing tables or structured data.',
      'Click Convert to Excel to extract rows and columns into .xlsx sheets.',
      'Wait briefly while table data is structured.',
      'Download your .xlsx workbook and open it in Excel or Google Sheets.'
    ],
    features: [
      'Outputs native .xlsx workbooks compatible with Excel, Google Sheets, and LibreOffice Calc.',
      'Saves hours of manual copy-pasting from invoices and financial statements.',
      'Transient processing keeps sensitive financial figures private.',
      'Free to use with zero watermarks.'
    ],
    related: ['excel-to-pdf', 'pdf-to-word', 'ocr-pdf', 'compress-pdf'],
    faqs: [
      ['Can I open the output in Google Sheets as well as Microsoft Excel?', 'Yes. Standard .xlsx files open cleanly in Excel, Google Sheets, and Apple Numbers.'],
      ['Does PDF to Excel work on scanned receipts?', 'PDF to Excel works best on digital PDFs with selectable text. For photographed receipts, extract text first with AI OCR.'],
      ['Are my bank statements stored on your servers?', 'No. Files are processed transiently in memory and deleted right after conversion.'],
      ['Is there a sign-up or paywall?', 'No sign-up, no subscription, and no watermarks.'],
      ['Can I convert Excel back to PDF?', 'Yes—use our dedicated Excel to PDF tool anytime.']
    ]
  },
  {
    slug: 'word-to-pdf',
    source: 'pdf',
    stageId: 'stage-word2pdf',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'office-to-pdf',
    name: 'Word to PDF',
    h1: 'Convert Word (DOCX) to PDF Online Free',
    title: 'Word to PDF Converter Free — Clean DOCX to PDF Fast | PIXNIVO',
    description: 'Convert Word (.docx) resumes, contracts & reports into print-ready PDFs that look identical on every device. Instant, free conversion — no watermarks.',
    subtitle: 'Lock in your Word document layout by converting .docx and .doc files into crisp, print-ready PDF documents.',
    badge: 'Clean Vector PDF · Zero Watermarks',
    steps: [
      'Drop your Microsoft Word (.docx or .doc) file into the upload area.',
      'Click Convert to PDF to render your document with clean typography and page breaks.',
      'Wait a few seconds for conversion to complete.',
      'Download your ready-to-share PDF immediately.'
    ],
    features: [
      'Prevents formatting shifts when sending resumes or proposals across different devices.',
      'Preserves headings, tables, lists, and images cleanly.',
      'Zero watermarks, zero sign-up, and zero permanent file storage.',
      'Works on Windows, Mac, Android, and iPhone browsers.'
    ],
    related: ['pdf-to-word', 'merge-pdf', 'compress-pdf', 'sign-pdf'],
    faqs: [
      ['Why convert a Word document to PDF before sending it?', 'PDF preserves your exact page breaks, margins, and layout across every phone, Mac, and Windows computer.'],
      ['Which Word formats are supported?', 'Both modern .docx and legacy .doc documents are supported.'],
      ['Are my resumes or contracts stored after conversion?', 'No. Files are converted transiently and discarded immediately.'],
      ['Can I password-protect the resulting PDF?', 'Yes—open your converted PDF in Protect PDF to add AES encryption.'],
      ['Is Word to PDF completely free?', 'Yes, free and watermark-free.']
    ]
  },
  {
    slug: 'powerpoint-to-pdf',
    source: 'pdf',
    stageId: 'stage-pptx2pdf',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'office-to-pdf',
    name: 'PowerPoint to PDF',
    h1: 'Convert PowerPoint (PPTX) to PDF Online Free',
    title: 'PowerPoint to PDF Free — Convert PPTX Decks Cleanly | PIXNIVO',
    description: 'Save PowerPoint (.pptx) presentations as sharp, portable PDF files for effortless sharing and printing. Preserves slide layout — 100% free, no sign-up.',
    subtitle: 'Turn PowerPoint slide decks into crisp, portable PDF handouts that open identically on any phone, tablet, or projector.',
    badge: 'Clean Slide PDF · Zero Watermarks',
    steps: [
      'Drop your .pptx or .ppt presentation into the upload box.',
      'Click Convert to PDF to export every slide cleanly.',
      'Wait a few seconds for slide rendering to finish.',
      'Download your PDF deck ready for email or printing.'
    ],
    features: [
      'Keeps every slide crisp and prevents missing-font surprises on client laptops.',
      'Produces lightweight PDFs easy to email or upload to portals.',
      'Transient processing ensures confidential decks are never stored.',
      'Free with no watermarks or registration.'
    ],
    related: ['pdf-to-powerpoint', 'compress-pdf', 'merge-pdf', 'watermark-pdf'],
    faqs: [
      ['Will my slides stay in widescreen order?', 'Yes. Each PowerPoint slide converts cleanly in order into its corresponding PDF page.'],
      ['Can I shrink the PDF afterward if my deck has heavy photos?', 'Yes—drop the exported PDF into Compress PDF to reduce attachment size.'],
      ['Are my presentations stored on your server?', 'No. Files are processed transiently and removed immediately.'],
      ['Does it work on mobile devices?', 'Yes, works directly in mobile and desktop browsers.'],
      ['Is PowerPoint to PDF free?', 'Yes, completely free and watermark-free.']
    ]
  },
  {
    slug: 'excel-to-pdf',
    source: 'pdf',
    stageId: 'stage-xlsx2pdf',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'office-to-pdf',
    name: 'Excel to PDF',
    h1: 'Convert Excel (XLSX) to PDF Online Free',
    title: 'Excel to PDF Converter Free — Spreadsheets to PDF | PIXNIVO',
    description: 'Turn Excel (.xlsx) sheets, budgets & invoices into neat, shareable PDFs with clean table formatting. Fast online conversion — 100% free, zero watermarks.',
    subtitle: 'Export Excel workbooks and invoices into locked, print-ready PDF reports that recipients cannot accidentally alter.',
    badge: 'Print-Ready PDF · Zero Watermarks',
    steps: [
      'Upload your .xlsx or .xls spreadsheet file.',
      'Click Convert to PDF to format your sheets cleanly onto PDF pages.',
      'Wait briefly while the workbook converts.',
      'Download your PDF report immediately.'
    ],
    features: [
      'Locks spreadsheet formulas and totals into a clean, tamper-resistant visual report.',
      'Ideal for client invoices, budgets, and monthly statements.',
      'Zero permanent file storage and zero watermarks.',
      'Works on any browser without installing Excel.'
    ],
    related: ['pdf-to-excel', 'protect-pdf', 'merge-pdf', 'compress-pdf'],
    faqs: [
      ['Why export Excel invoices to PDF before emailing?', 'PDF prevents recipients from accidentally breaking formulas or viewing shifted columns on different spreadsheet apps.'],
      ['Which Excel formats are supported?', 'Both .xlsx and .xls spreadsheet files are supported.'],
      ['Are my financial spreadsheets saved on your server?', 'No. Conversion runs transiently with zero data retention.'],
      ['Can I combine multiple PDF reports afterward?', 'Yes—use Merge PDF to bundle several PDFs into one report.'],
      ['Is Excel to PDF free?', 'Yes, free with no sign-up or watermarks.']
    ]
  },
  {
    slug: 'pdf-to-jpg',
    source: 'pdf',
    stageId: 'stage-pdf2jpg',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-to-jpg',
    name: 'PDF to JPG',
    h1: 'Convert PDF to JPG Images Online Free',
    title: 'PDF to JPG Converter Free — High-Res Page Images | PIXNIVO',
    description: 'Convert every PDF page into crisp, high-resolution JPG images right in your browser. Download single pages or a ZIP bundle — 100% private & free.',
    subtitle: 'Render every PDF page into crisp, high-resolution JPG images directly inside your browser and download them as a clean ZIP archive.',
    badge: '100% Browser-Based · High-Res JPGs',
    steps: [
      'Drop your PDF file into the PDF to JPG upload box.',
      'Choose your desired rendering quality/resolution.',
      'Click Convert to JPG to render each page locally in your browser.',
      'Download the ZIP archive containing every page as a clean JPG image.'
    ],
    features: [
      'Runs 100% locally in your browser using PDF.js—your documents never leave your device.',
      'Exports crisp, high-resolution JPGs suitable for presentations, websites, and social media.',
      'Bundles multi-page PDFs neatly into a single ZIP download.',
      'Completely free with zero watermarks.'
    ],
    related: ['jpg-to-pdf', 'images-to-pdf', 'compress-image', 'split-pdf'],
    faqs: [
      ['Are my PDFs uploaded when converting to JPG?', 'No. PDF-to-JPG rendering runs 100% inside your browser using PDF.js and HTML5 Canvas.'],
      ['How are multi-page PDFs downloaded?', 'All rendered pages are packaged cleanly into a single ZIP file (page-1.jpg, page-2.jpg, etc.).'],
      ['Can I compress the exported JPGs afterward?', 'Yes—drop any exported image into Compress Image to optimize file weight for the web.'],
      ['Does PDF to JPG work on mobile?', 'Yes, works on both iPhone/Android and desktop browsers.'],
      ['Is PDF to JPG free?', 'Yes, completely free with no watermarks.']
    ]
  },
  {
    slug: 'jpg-to-pdf',
    source: 'pdf',
    stageId: 'stage-jpg2pdf',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'images-to-pdf',
    name: 'JPG to PDF',
    h1: 'Convert JPG to PDF Online for Free',
    title: 'JPG to PDF Converter Free — Combine Photos to PDF | PIXNIVO',
    description: 'Turn JPG, PNG & WebP photos into a clean, ordered PDF in seconds. Pick A4, US Letter, or borderless fit — 100% private in your browser, no watermarks.',
    subtitle: 'Turn JPG photos, receipts, and ID scans into a single clean PDF document locally in your browser in seconds.',
    badge: '100% Browser-Based · Zero Uploads',
    steps: [
      'Select or drop one or more JPG/PNG photos into the upload box.',
      'Click Convert to PDF to compile every image onto a clean PDF page.',
      'Wait a moment while the PDF is assembled locally in your browser.',
      'Download your PDF file immediately.'
    ],
    features: [
      'Builds PDFs directly in your browser using pdf-lib with zero server uploads.',
      'Preserves sharp photo quality and natural aspect ratios without distortion.',
      'Need custom page sizes (A4 / US Letter) and reordering? Try Images to PDF too.',
      'Works on phones, tablets, and desktops with zero watermarks.'
    ],
    related: ['images-to-pdf', 'pdf-to-jpg', 'compress-pdf', 'merge-pdf'],
    faqs: [
      ['Are my photos uploaded to a server when converting JPG to PDF?', 'No. All image embedding happens locally inside your browser.'],
      ['Can I combine multiple JPG photos into one PDF?', 'Yes. Select multiple JPG files at once to combine them into a single multi-page PDF.'],
      ['Does it support PNG images too?', 'Yes, both JPG and PNG images are supported. For WebP/HEIC and custom A4/Letter sizing, you can also use Images to PDF.'],
      ['Does JPG to PDF work on iPhone and Android?', 'Yes. Pick photos directly from your phone camera roll and save the PDF.'],
      ['Is JPG to PDF free?', 'Yes, completely free with no watermarks.']
    ]
  },
  {
    slug: 'html-to-pdf',
    source: 'pdf',
    stageId: 'stage-html2pdf',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'html-scan-md-pdf',
    name: 'HTML to PDF',
    h1: 'Convert HTML to PDF Online for Free',
    title: 'HTML to PDF Converter Free — Web Code to Clean PDF | PIXNIVO',
    description: 'Convert HTML & CSS templates, invoices, or receipts into crisp, print-ready PDF documents in seconds. Fast online rendering — 100% free, no sign-up.',
    subtitle: 'Paste HTML and inline CSS code to generate clean, print-ready vector PDF invoices, certificates, and reports.',
    badge: 'Vector HTML Rendering · Zero Watermarks',
    steps: [
      'Paste your HTML markup (with optional inline CSS styles) into the code box.',
      'Click Generate PDF to render your HTML into a crisp vector PDF.',
      'Wait briefly while the layout renders cleanly.',
      'Download your finished PDF immediately.'
    ],
    features: [
      'Ideal for developers and businesses generating quick HTML invoices, quotes, and formatted reports.',
      'Preserves selectable vector text and clean CSS styling.',
      'Zero watermarks, zero registration, and zero permanent data retention.',
      'Fast conversion directly from your browser.'
    ],
    related: ['pdf-to-markdown', 'word-to-pdf', 'compress-pdf', 'merge-pdf'],
    faqs: [
      ['Can I include inline CSS styles in my HTML?', 'Yes. Standard inline CSS and <style> blocks for fonts, colors, tables, and margins are supported.'],
      ['Is the text in the generated PDF selectable?', 'Yes. HTML renders as real vector text, not a blurry screenshot.'],
      ['Are my HTML templates stored on your server?', 'No. HTML is rendered transiently and never saved.'],
      ['Does HTML to PDF add any branding or watermarks?', 'Never. Your exported PDF is completely clean.'],
      ['Is HTML to PDF free?', 'Yes, 100% free with no account required.']
    ]
  },
  {
    slug: 'scan-to-pdf',
    source: 'pdf',
    stageId: 'stage-scan2pdf',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'html-scan-md-pdf',
    name: 'Scan to PDF',
    h1: 'Scan Documents to PDF Using Your Camera',
    title: 'Scan to PDF Free — Turn Camera Photos into Crisp PDF | PIXNIVO',
    description: 'Convert phone photos of receipts, notes & documents into clean, high-contrast PDFs right in your browser. 100% private on-device processing — free.',
    subtitle: 'Capture paper receipts, notes, and forms directly with your device camera and save them as a single multi-page PDF—no mobile app required.',
    badge: '100% Browser-Based · Camera Scanner',
    steps: [
      'Click Start Camera and allow camera permission in your browser.',
      'Frame your paper document in good light and tap Capture Page for each sheet.',
      'Review your captured pages and add as many sheets as needed.',
      'Click Compile PDF to download your multi-page scanned PDF locally.'
    ],
    features: [
      'Captures and compiles multi-page PDFs directly in your browser without installing scanner apps.',
      'Your camera stream and captured pages stay 100% on your own device.',
      'Ideal for receipts, signed forms, homework, and ID copies.',
      'Pair with AI OCR afterward to turn scanned pages into editable text.'
    ],
    related: ['ai-ocr', 'images-to-pdf', 'compress-pdf', 'sign-pdf'],
    faqs: [
      ['Are my scanned camera photos uploaded to a server?', 'No. Camera capture and PDF compilation run 100% locally inside your browser.'],
      ['Can I scan multiple pages into one PDF?', 'Yes. Capture as many pages as you need before clicking Compile PDF.'],
      ['Does Scan to PDF work on iPhone and Android?', 'Yes. Open this page in Safari or Chrome, grant camera access, and scan pages directly.'],
      ['How do I make scanned paper text sharper?', 'Shoot in bright, even daylight from directly above the page against a contrasting desk surface.'],
      ['Is Scan to PDF free with no watermarks?', 'Yes, completely free and watermark-free.']
    ]
  },
  {
    slug: 'pdf-to-markdown',
    source: 'pdf',
    stageId: 'stage-pdf2md',
    category: 'PDF Converters',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'html-scan-md-pdf',
    name: 'PDF to Markdown',
    h1: 'Convert PDF to Markdown (.md) Online Free',
    title: 'PDF to Markdown Free — Clean MD for Docs & AI | PIXNIVO',
    description: 'Convert PDFs into structured Markdown (.md) text ready for Notion, GitHub, wikis & AI prompts. Fast, clean extraction — 100% free with no account needed.',
    subtitle: 'Convert PDF manuals, technical docs, and papers into structured Markdown (.md) ready for GitHub, Notion, Obsidian, or AI prompts.',
    badge: 'Clean Markdown · AI & Docs Ready',
    steps: [
      'Upload the PDF document you want to convert into Markdown.',
      'Click Convert to Markdown to extract structured text and headings.',
      'Wait briefly while the Markdown output is generated.',
      'Download your .md file ready for Notion, Obsidian, GitHub, or LLM pipelines.'
    ],
    features: [
      'Produces lightweight, clean .md text ideal for knowledge bases, wikis, and RAG/LLM pipelines.',
      'Strips clunky PDF formatting noise while keeping readable structure.',
      'Zero permanent file retention and zero watermarks.',
      'Free to use with no API key or sign-up.'
    ],
    related: ['ai-pdf-summarizer', 'pdf-to-word', 'ocr-pdf', 'html-to-pdf'],
    faqs: [
      ['Why convert PDFs to Markdown for AI and note-taking apps?', 'Markdown is compact, clean, and natively supported by Obsidian, Notion, GitHub, and AI assistants without binary PDF overhead.'],
      ['Does PDF to Markdown work on scanned PDFs?', 'It works best on digital PDFs with embedded text. For scanned PDFs, use AI OCR first.'],
      ['Are my documents stored on your server?', 'No. Files are processed transiently and deleted immediately.'],
      ['Can I edit the resulting .md file in any text editor?', 'Yes. Markdown is plain UTF-8 text that opens in VS Code, Notepad, Obsidian, or Notion.'],
      ['Is PDF to Markdown free?', 'Yes, completely free with no sign-up.']
    ]
  },

  // =========================================================================
  // PDF EDIT, SIGN & AI (10 PDF Tools)
  // =========================================================================
  {
    slug: 'edit-pdf',
    source: 'pdf',
    stageId: 'stage-edit',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-edit-annotate',
    name: 'Edit PDF',
    h1: 'Edit PDF Text & Annotations Online Free',
    title: 'Edit PDF Online Free — Add Text, Notes & Shapes | PIXNIVO',
    description: 'Type new text, highlight key lines, draw callouts & annotate any PDF right in your browser. Instant download with zero watermarks, uploads, or login.',
    subtitle: 'Place custom text, dates, notes, and labels onto any page of a PDF document right in your browser without installing software.',
    badge: 'Processed On-Device · No Watermarks',
    steps: [
      'Drop your PDF file into the Edit PDF workspace.',
      'Choose the target page, text content, font size, color, and position.',
      'Click Apply Edits to embed your text cleanly onto the PDF.',
      'Download your updated PDF immediately.'
    ],
    features: [
      'Runs locally in your browser using pdf-lib so sensitive forms stay private.',
      'Embeds crisp vector text directly into the PDF page.',
      'Great for filling non-interactive forms, adding dates, or stamping reference numbers.',
      'Free to use with zero watermarks.'
    ],
    related: ['sign-pdf', 'fill-pdf-forms', 'watermark-pdf', 'add-page-numbers-pdf'],
    faqs: [
      ['Are my PDFs uploaded when I edit them?', 'No. Adding text annotations runs 100% locally in your browser memory.'],
      ['Can I also sign the PDF or fill interactive form fields?', 'Yes—use Sign PDF for handwritten signatures and Fill PDF Forms for interactive AcroForm fields.'],
      ['Does Edit PDF add a Pixnivo watermark?', 'Never. Your exported PDF is completely clean.'],
      ['Does Edit PDF work on mobile?', 'Yes, works directly in mobile and desktop browsers.'],
      ['Is Edit PDF free?', 'Yes, 100% free without registration.']
    ]
  },
  {
    slug: 'sign-pdf',
    source: 'pdf',
    stageId: 'stage-sign',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-sign',
    name: 'Sign PDF',
    h1: 'Sign PDF Documents Online for Free',
    title: 'Sign PDF Online Free — Add Your Signature in Seconds | PIXNIVO',
    description: 'Draw, type, or upload your signature and place it anywhere on contracts and forms. 100% private browser signing — free, instant download, no account.',
    subtitle: 'Draw your signature with mouse, trackpad, or touch and stamp it cleanly onto contracts and forms—processed locally in your browser.',
    badge: '100% Browser-Based · Private Signing',
    steps: [
      'Upload the PDF contract or form you need to sign.',
      'Draw your signature smoothly on the signature pad (works with mouse, stylus, or finger).',
      'Click Sign PDF to embed your crisp transparent signature onto the document.',
      'Download your signed PDF immediately ready to send back.'
    ],
    features: [
      '100% browser-based signing keeps confidential contracts and HR forms off third-party servers.',
      'Smooth touch and stylus drawing pad works effortlessly on phones, tablets, and laptops.',
      'Embeds a crisp transparent signature PNG directly into the PDF.',
      'No account creation, no subscription, and no watermarks.'
    ],
    related: ['edit-pdf', 'fill-pdf-forms', 'protect-pdf', 'merge-pdf'],
    faqs: [
      ['Are my signed contracts uploaded to a server?', 'No. Signature drawing and PDF stamping run 100% locally inside your browser.'],
      ['Can I sign a PDF on my iPhone or Android phone?', 'Yes. Draw your signature directly with your finger on the touch pad and download the signed PDF.'],
      ['Can I clear and redraw my signature if I make a mistake?', 'Yes. Click Clear on the signature pad as many times as needed before stamping the PDF.'],
      ['Does Sign PDF add any third-party watermark?', 'Never. Your signed document stays completely clean and professional.'],
      ['Is Sign PDF free?', 'Yes, completely free with no limits.']
    ]
  },
  {
    slug: 'watermark-pdf',
    source: 'pdf',
    stageId: 'stage-watermark',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-watermark-numbers',
    name: 'Watermark PDF',
    h1: 'Add Watermark to PDF Online Free',
    title: 'Watermark PDF Free — Stamp Text on Every Page Fast | PIXNIVO',
    description: 'Add custom Draft, Confidential, or brand watermarks across all PDF pages with font, opacity & angle controls. 100% private in-browser tool — free.',
    subtitle: 'Stamp clean diagonal or centered text watermarks (such as DRAFT, CONFIDENTIAL, or copyright notices) across all PDF pages locally.',
    badge: '100% Browser-Based · Custom Opacity',
    steps: [
      'Drop your PDF file into the Watermark PDF workspace.',
      'Type your watermark text and adjust opacity or styling.',
      'Click Apply Watermark to stamp every page cleanly in your browser.',
      'Download your watermarked PDF immediately.'
    ],
    features: [
      'Runs 100% locally in your browser so unreleased drafts stay private.',
      'Stamps crisp vector watermark text across every page without blurring underlying content.',
      'Ideal for marking proposals, sample invoices, and confidential documents.',
      'Free to use with no limits.'
    ],
    related: ['add-page-numbers-pdf', 'protect-pdf', 'sign-pdf', 'edit-pdf'],
    faqs: [
      ['Are my PDFs uploaded when adding a watermark?', 'No. Watermarking runs 100% locally inside your browser using pdf-lib.'],
      ['Does the watermark cover up my document text?', 'No. Semi-transparent opacity keeps your underlying text and tables clearly readable.'],
      ['Is the watermark applied to every page automatically?', 'Yes. All pages in the PDF receive the consistent watermark in one click.'],
      ['Will my original PDF stay untouched?', 'Yes. A new watermarked copy is created for download.'],
      ['Is Watermark PDF free?', 'Yes, completely free without registration.']
    ]
  },
  {
    slug: 'add-page-numbers-pdf',
    source: 'pdf',
    stageId: 'stage-pagenumbers',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-watermark-numbers',
    name: 'Add Page Numbers to PDF',
    h1: 'Add Page Numbers to PDF Online Free',
    title: 'Add Page Numbers to PDF Free — Custom Header/Footer | PIXNIVO',
    description: 'Insert clean, automatic page numbers onto every PDF page with custom position, format & starting number. Runs privately in your browser — 100% free.',
    subtitle: 'Number every page of merged reports, theses, and legal packets cleanly in your browser with customizable placement.',
    badge: '100% Browser-Based · Clean Pagination',
    steps: [
      'Upload your PDF document into the Page Numbers workspace.',
      'Select your preferred page number position (bottom center, bottom right, etc.).',
      'Click Add Page Numbers to stamp sequential numbers onto every page.',
      'Download your numbered PDF immediately.'
    ],
    features: [
      'Automatically numbers every page sequentially after merging multiple documents.',
      'Runs 100% locally inside your browser—zero server uploads.',
      'Embeds crisp vector typography that prints sharply at any size.',
      'Completely free with no watermarks.'
    ],
    related: ['merge-pdf', 'watermark-pdf', 'organize-pdf', 'compress-pdf'],
    faqs: [
      ['Are my documents uploaded when adding page numbers?', 'No. Page numbering runs 100% locally inside your browser memory.'],
      ['Can I add page numbers right after merging several PDFs?', 'Yes—merge your documents first in Merge PDF, then drop the combined file here for continuous numbering.'],
      ['Does adding page numbers affect existing text or images?', 'No. Clean vector numbers are placed neatly in the page margin without disturbing body content.'],
      ['Does it work on mobile phones?', 'Yes, works in both mobile and desktop browsers.'],
      ['Is Add Page Numbers free?', 'Yes, completely free with zero watermarks.']
    ]
  },
  {
    slug: 'fill-pdf-forms',
    source: 'pdf',
    stageId: 'stage-forms',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-edit-annotate',
    name: 'Fill PDF Forms',
    h1: 'Fill PDF Forms Online for Free',
    title: 'Fill PDF Forms Online Free — Complete & Save Fast | PIXNIVO',
    description: 'Fill interactive PDF text fields, checkboxes & dropdowns right in your browser and download a clean completed copy. 100% private, free, no sign-up.',
    subtitle: 'Open interactive PDF applications and government forms, fill every field cleanly in your browser, and save the completed PDF locally.',
    badge: '100% Browser-Based · Private Forms',
    steps: [
      'Upload your interactive PDF form into the workspace.',
      'Pixnivo automatically detects every editable text box, checkbox, and dropdown field.',
      'Type your answers directly into the detected fields.',
      'Click Save Filled Form to download your completed PDF locally.'
    ],
    features: [
      'Keeps tax forms, HR onboarding packets, and applications 100% on your own device.',
      'Automatically lists all AcroForm fields in a clean, mobile-friendly form layout.',
      'Embeds your entered values directly into the PDF so they print and submit cleanly.',
      'No account or paid PDF software required.'
    ],
    related: ['sign-pdf', 'edit-pdf', 'protect-pdf', 'compress-pdf'],
    faqs: [
      ['Are my personal form answers uploaded to a server?', 'No. Form detection and saving run 100% locally inside your browser.'],
      ['What if my PDF form has no interactive fields?', 'Some scanned or flat PDFs do not include interactive AcroForm fields. Use Edit PDF to place text directly onto flat forms.'],
      ['Can I sign the form after filling it?', 'Yes—save the filled PDF, then open it in Sign PDF to add your signature.'],
      ['Does Fill PDF Forms work on phones?', 'Yes, filling detected fields is much easier on mobile than pinching and zooming a raw PDF.'],
      ['Is Fill PDF Forms free?', 'Yes, completely free and watermark-free.']
    ]
  },
  {
    slug: 'repair-pdf',
    source: 'pdf',
    stageId: 'stage-repair',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-repair-ocr',
    name: 'Repair PDF',
    h1: 'Repair Corrupted PDF Files Online Free',
    title: 'Repair PDF Online Free — Fix Corrupted PDF Files Fast | PIXNIVO',
    description: 'Recover pages and rebuild damaged, broken, or unreadable PDF structures in seconds. Fast online PDF repair — 100% free with no software installation.',
    subtitle: 'Recover damaged PDFs that fail to open or show xref errors by rebuilding internal document tables and streams.',
    badge: 'Structure Rebuild · Zero Storage',
    steps: [
      'Upload the damaged or unreadable PDF file.',
      'Click Repair PDF to rebuild corrupted cross-reference tables and object streams.',
      'Wait briefly while the document structure is reconstructed.',
      'Download your repaired PDF and open it in your viewer.'
    ],
    features: [
      'Fixes common download truncation, broken xref tables, and malformed header errors.',
      'Recovers readable pages whenever underlying stream data is still intact.',
      'Processes files transiently with zero permanent storage.',
      'Free to use with no watermarks.'
    ],
    related: ['pdf-to-pdfa', 'compress-pdf', 'merge-pdf', 'unlock-pdf'],
    faqs: [
      ['What kinds of PDF corruption can Repair PDF fix?', 'It repairs broken xref tables, missing EOF markers, and malformed PDF object syntax so standard viewers can open the file again.'],
      ['Can it recover a completely blank or encrypted 0-byte file?', 'No tool can recreate data that was never written to disk, or decrypt a file without its password.'],
      ['Are my repaired files stored on your server?', 'No. Files are repaired transiently and deleted immediately.'],
      ['Will my original damaged file be overwritten?', 'No. A separate repaired copy is downloaded.'],
      ['Is Repair PDF free?', 'Yes, completely free with no account required.']
    ]
  },
  {
    slug: 'ocr-pdf',
    source: 'pdf',
    stageId: 'stage-ocr',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-repair-ocr',
    name: 'OCR PDF',
    h1: 'OCR PDF – Extract Text from Scanned PDFs Free',
    title: 'OCR PDF Online Free — Make Scanned PDFs Searchable | PIXNIVO',
    description: 'Turn image-only scanned PDFs into selectable, searchable text in seconds. Copy or download extracted text right in your browser — 100% free, no login.',
    subtitle: 'Convert scanned, image-only PDF pages into clean, searchable text—or open our 13-language AI OCR studio for multilingual scans and translation.',
    badge: 'Scanned PDF OCR · Copy & Download',
    steps: [
      'Drop your scanned PDF into the OCR PDF workspace.',
      'Click Run OCR to recognize text across your scanned pages.',
      'Review the extracted text output directly on screen.',
      'Copy the text or save it cleanly—need 13 languages + translation? Open AI OCR.'
    ],
    features: [
      'Extracts text from scanned contracts, receipts, books, and image-only PDFs.',
      'Handles multi-page PDFs automatically with clear page separation.',
      'For Arabic, Urdu, Hindi, Chinese, Japanese, Korean, or instant translation, jump directly to AI OCR.',
      'Free to use with zero watermarks.'
    ],
    related: ['ai-ocr', 'pdf-to-word', 'scan-to-pdf', 'compress-pdf'],
    faqs: [
      ['When do I need OCR on a PDF?', 'Use OCR when a PDF was created by a scanner or camera so you cannot highlight or copy the text.'],
      ['Can I scan PDFs in Arabic, Urdu, Hindi, Chinese, or Spanish?', 'Yes—our dedicated AI OCR page supports all 13 languages plus one-click translation.'],
      ['Does OCR change my original PDF?', 'No. Your original PDF stays untouched while the recognized text is extracted for you.'],
      ['How do I get the highest OCR accuracy?', 'Use sharp, straight scans at 200–300 DPI with good contrast between text and paper.'],
      ['Is OCR PDF free?', 'Yes, completely free with no page-credit paywalls.']
    ]
  },
  {
    slug: 'images-to-pdf',
    source: 'pdf',
    stageId: 'stage-img2pdf',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'images-to-pdf',
    name: 'Images to PDF',
    h1: 'Convert Images to PDF Online for Free',
    title: 'Images to PDF Free — Merge JPG, PNG & HEIC to PDF | PIXNIVO',
    description: 'Combine JPG, PNG, WebP and iPhone HEIC photos into one crisp multi-page PDF with drag-to-reorder and custom page sizes. 100% private, free, no watermarks.',
    subtitle: 'Combine photos, screenshots, and scans (JPG, PNG, WebP, HEIC) into a single ordered PDF with custom page sizes—100% on your device.',
    badge: '100% Browser-Based · A4 / Letter / Fit',
    steps: [
      'Select or drop multiple JPG, PNG, WebP, or HEIC images into the upload box.',
      'Reorder or remove any image using the up/down buttons in the list.',
      'Choose your page size: Fit to Image (no borders), A4, or US Letter.',
      'Click Create PDF and download your multi-page PDF immediately.'
    ],
    features: [
      'Supports JPG, PNG, WebP, GIF, and HEIC images with full local browser processing.',
      'Lets you reorder photos before compiling and pick A4, US Letter, or borderless Fit-to-Image pages.',
      'Preserves sharp image clarity and aspect ratio without stretching.',
      'Works cleanly on iPhone, Android, Windows, and Mac with zero watermarks.'
    ],
    related: ['jpg-to-pdf', 'pdf-to-jpg', 'merge-pdf', 'compress-pdf'],
    faqs: [
      ['Which image formats can I combine into one PDF?', 'You can combine JPG, PNG, WebP, GIF, and HEIC images into a single PDF document.'],
      ['Can I choose A4 or US Letter page size?', 'Yes. Choose Fit to Image (no white borders), A4 (210 × 297 mm), or US Letter (8.5 × 11 in) before creating the PDF.'],
      ['Are my photos uploaded to a server?', 'No. Images to PDF builds the PDF 100% locally inside your web browser.'],
      ['Can I change the order of images before creating the PDF?', 'Yes. Use the Up and Down buttons beside each image to arrange pages in exact order.'],
      ['Is Images to PDF free with no watermarks?', 'Yes, completely free and watermark-free.']
    ]
  },
  {
    slug: 'ai-pdf-summarizer',
    source: 'pdf',
    stageId: 'stage-summarize',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-ai-tools',
    name: 'AI PDF Summarizer',
    h1: 'Summarize PDF Documents Online Free',
    title: 'Free AI PDF Summarizer — Key Takeaways in Seconds | PIXNIVO',
    description: 'Read long reports, research papers & contracts 10x faster. Generate clear bullet-point summaries from any PDF online — 100% free, no sign-up required.',
    subtitle: 'Distill long PDF reports, whitepapers, and study notes into clear executive summaries and bullet points in seconds.',
    badge: 'Fast PDF Summary · Zero Storage',
    steps: [
      'Upload the PDF report, paper, or article you want summarized.',
      'Select your preferred summary length or style.',
      'Click Summarize PDF to extract the key points and overview.',
      'Copy the summary for your notes, emails, or meetings.'
    ],
    features: [
      'Highlights main findings and key sections from multi-page PDFs rapidly.',
      'Saves reading time on research papers, manuals, and meeting decks.',
      'Processes documents transiently with zero permanent storage.',
      'Free to use with no subscription or account required.'
    ],
    related: ['ai-pdf-translator', 'pdf-to-markdown', 'ocr-pdf', 'pdf-to-word'],
    faqs: [
      ['What types of PDFs work best with AI PDF Summarizer?', 'Digital PDFs with selectable text—such as reports, research papers, articles, and contracts—produce the cleanest summaries.'],
      ['What if my PDF is a scanned image?', 'Run AI OCR first to extract text from scanned pages.'],
      ['Are my uploaded reports saved or used for training?', 'No. Documents are processed transiently and deleted immediately.'],
      ['Should I verify key figures from the summary?', 'Yes—always double-check critical legal clauses, dates, and financial numbers against the original PDF.'],
      ['Is AI PDF Summarizer free?', 'Yes, completely free with no account required.']
    ]
  },
  {
    slug: 'ai-pdf-translator',
    source: 'pdf',
    stageId: 'stage-translate',
    category: 'PDF Tools',
    categoryHref: '/pdf-tools',
    navActive: 'pdf-tools',
    guideToolId: 'pdf-ai-tools',
    name: 'AI PDF Translator',
    h1: 'Translate PDF Documents Online Free',
    title: 'Free AI PDF Translator — Translate PDFs in 1 Click | PIXNIVO',
    description: 'Translate PDF documents into English, Spanish, French, German, Arabic, Urdu, Hindi, Chinese & more in seconds. Fast, free online PDF translation — no login.',
    subtitle: 'Upload a PDF, pick your target language, and generate translated text plus a downloadable translated PDF in seconds.',
    badge: 'Multilingual PDF · Zero Storage',
    steps: [
      'Upload your PDF document into the AI PDF Translator workspace.',
      'Select your target translation language from the dropdown.',
      'Click Translate PDF to convert the document text.',
      'Review the translated output or download the translated PDF copy.'
    ],
    features: [
      'Translates PDF text and generates a clean downloadable PDF output.',
      'For scanned paper documents in 13 languages (including Urdu, Arabic, Hindi, Chinese, Japanese, Korean), also try our AI OCR + Translator tool.',
      'Processes files transiently without storing your documents.',
      'Free to use with no watermarks.'
    ],
    related: ['ai-ocr', 'ai-pdf-summarizer', 'pdf-to-word', 'pdf-to-markdown'],
    faqs: [
      ['Can I translate a scanned paper PDF?', 'For scanned/photographed papers, use our AI OCR page—it recognizes 13 languages and translates into all 13 languages in one click.'],
      ['Are my PDFs stored on your server?', 'No. Files are processed transiently and deleted right after returning the translation.'],
      ['Does AI PDF Translator add watermarks?', 'No watermarks are added.'],
      ['Can I copy the translated text as well as download the PDF?', 'Yes. You can both read/copy the translated output and download the generated PDF.'],
      ['Is AI PDF Translator free?', 'Yes, completely free with no registration.']
    ]
  }
];
