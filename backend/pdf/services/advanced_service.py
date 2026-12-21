import io
import os
import re
import html
import json
import math
import shutil
import tempfile
import subprocess
import urllib.parse
import urllib.request
from collections import Counter
from typing import List, Dict, Any, Optional

try:
    from pypdf import PdfReader, PdfWriter
except ImportError:
    PdfReader = None
    PdfWriter = None

try:
    from reportlab.lib.pagesizes import letter
    from reportlab.lib import colors
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.enums import TA_RIGHT, TA_LEFT
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable
except ImportError:
    SimpleDocTemplate = None


class AdvancedService:
    @staticmethod
    def repair_pdf(pdf_bytes: bytes) -> Dict[str, Any]:
        """
        Repairs corrupted or damaged PDF files:
        - Lenient header/trailer parsing
        - Re-indexes corrupted xref tables
        - Rebuilds broken page trees
        - Discards corrupt streams while rescuing readable pages
        """
        if not PdfReader or not PdfWriter:
            raise RuntimeError("pypdf is required")

        # 1. Attempt sanitization of header if bytes are truncated
        sanitized_bytes = pdf_bytes
        if not sanitized_bytes.startswith(b"%PDF-"):
            # Look for %PDF marker anywhere in first 1024 bytes
            idx = sanitized_bytes.find(b"%PDF-")
            if idx != -1:
                sanitized_bytes = sanitized_bytes[idx:]
            else:
                sanitized_bytes = b"%PDF-1.4\n" + sanitized_bytes

        # 2. Re-anchor damaged or missing startxref table
        if b"startxref" not in sanitized_bytes[-2048:]:
            xref_pos = sanitized_bytes.rfind(b"xref")
            if xref_pos != -1:
                sanitized_bytes = sanitized_bytes + f"\nstartxref\n{xref_pos}\n%%EOF\n".encode('ascii')
            else:
                if b"%%EOF" not in sanitized_bytes[-1024:]:
                    sanitized_bytes = sanitized_bytes + b"\n%%EOF\n"
        elif b"%%EOF" not in sanitized_bytes[-1024:]:
            sanitized_bytes = sanitized_bytes + b"\n%%EOF\n"

        recovered_pages = 0
        writer = PdfWriter()

        try:
            reader = PdfReader(io.BytesIO(sanitized_bytes), strict=False)
            for page in reader.pages:
                try:
                    writer.add_page(page)
                    recovered_pages += 1
                except Exception:
                    continue
        except Exception as e:
            # Fallback stream recovery
            raise RuntimeError(f"Unable to salvage document pages: {e}")

        if recovered_pages == 0:
            raise ValueError("No readable pages could be recovered from this damaged file")

        writer.add_metadata({
            "/Producer": "Pixnivo PDF Repair Engine v2.0",
            "/Title": "Repaired Document",
            "/Subject": f"Successfully recovered {recovered_pages} pages"
        })

        out_buf = io.BytesIO()
        writer.write(out_buf)
        return {
            "repaired_bytes": out_buf.getvalue(),
            "recovered_pages": recovered_pages,
            "status": "success",
            "message": f"Successfully repaired and recovered {recovered_pages} page{'s' if recovered_pages > 1 else ''}."
        }

    @staticmethod
    def summarize_pdf(pdf_bytes: bytes, max_sentences: int = 5) -> Dict[str, Any]:
        """
        Free, local extractive NLP summarizer.
        Computes sentence salience via Term Frequency - Inverse Sentence Frequency (TF-ISF).
        Outputs executive summary, key takeaways, and document metrics.
        """
        if not PdfReader:
            raise RuntimeError("pypdf is required")

        reader = PdfReader(io.BytesIO(pdf_bytes))
        full_text = ""
        for page in reader.pages:
            t = page.extract_text() or ""
            full_text += t + "\n"

        words = re.findall(r'\b[A-Za-z0-9\'-]+\b', full_text)
        word_count = len(words)
        if word_count == 0:
            return {
                "pages": len(reader.pages),
                "word_count": 0,
                "reading_time_minutes": 0,
                "summary": "Document contains no extractable text (it may be a scanned image).",
                "key_takeaways": [],
                "topics": []
            }

        reading_time = max(1, math.ceil(word_count / 200))

        # Sentence segmentation
        raw_sentences = re.split(r'(?<=[.!?])\s+(?=[A-Z0-9])', full_text)
        sentences = [s.strip().replace('\n', ' ') for s in raw_sentences if len(s.strip().split()) >= 6]

        if not sentences:
            sentences = [full_text[:300]]

        # Stop words list
        stopwords = {
            'the', 'and', 'to', 'of', 'a', 'in', 'that', 'is', 'for', 'it', 'with', 'as', 'was',
            'on', 'at', 'by', 'this', 'an', 'be', 'are', 'from', 'or', 'which', 'have', 'has',
            'had', 'not', 'but', 'what', 'all', 'were', 'when', 'we', 'there', 'can', 'your'
        }

        # Calculate word frequencies
        word_freq = Counter()
        for s in sentences:
            s_words = [w.lower() for w in re.findall(r'\b[a-zA-Z]{3,}\b', s)]
            for w in s_words:
                if w not in stopwords:
                    word_freq[w] += 1

        top_topics = [w for w, _ in word_freq.most_common(6)]

        # Score sentences by term frequency and position
        scored_sentences = []
        for idx, s in enumerate(sentences):
            s_words = [w.lower() for w in re.findall(r'\b[a-zA-Z]{3,}\b', s)]
            score = sum(word_freq[w] for w in s_words if w in word_freq)
            # Position bonus for first 20% of text
            if idx < len(sentences) * 0.25:
                score *= 1.3
            # Length penalty for runaway sentences
            if len(s_words) > 40:
                score *= 0.85
            scored_sentences.append((score, idx, s))

        scored_sentences.sort(key=lambda x: x[0], reverse=True)
        top_k = sorted(scored_sentences[:max_sentences], key=lambda x: x[1])

        summary_text = " ".join([item[2] for item in top_k])
        takeaways = [item[2] for item in top_k[:4]]

        return {
            "pages": len(reader.pages),
            "word_count": word_count,
            "reading_time_minutes": reading_time,
            "summary": summary_text,
            "key_takeaways": takeaways,
            "topics": top_topics
        }

    # Supported target/source languages for real PDF translation
    TRANSLATE_LANG_NAMES = {
        'en': 'English',
        'es': 'Spanish (Español)',
        'fr': 'French (Français)',
        'de': 'German (Deutsch)',
        'it': 'Italian (Italiano)',
        'pt': 'Portuguese (Português)',
        'ru': 'Russian (Русский)',
        'tr': 'Turkish (Türkçe)',
        'ar': 'Arabic (العربية)',
        'ur': 'Urdu (اردو)',
        'hi': 'Hindi (हिन्दी)',
        'zh-CN': 'Chinese (中文)',
        'ja': 'Japanese (日本語)',
        'ko': 'Korean (한국어)'
    }

    TRANSLATE_LANG_ALIASES = {
        'auto': 'auto',
        'en': 'en', 'eng': 'en', 'english': 'en',
        'es': 'es', 'spa': 'es', 'spanish': 'es',
        'fr': 'fr', 'fra': 'fr', 'french': 'fr',
        'de': 'de', 'deu': 'de', 'german': 'de',
        'it': 'it', 'ita': 'it', 'italian': 'it',
        'pt': 'pt', 'por': 'pt', 'portuguese': 'pt',
        'ru': 'ru', 'rus': 'ru', 'russian': 'ru',
        'tr': 'tr', 'tur': 'tr', 'turkish': 'tr',
        'ar': 'ar', 'ara': 'ar', 'arabic': 'ar',
        'ur': 'ur', 'urd': 'ur', 'urdu': 'ur',
        'hi': 'hi', 'hin': 'hi', 'hindi': 'hi',
        'zh': 'zh-CN', 'zh-cn': 'zh-CN', 'chi_sim': 'zh-CN', 'chinese': 'zh-CN',
        'ja': 'ja', 'jpn': 'ja', 'japanese': 'ja',
        'ko': 'ko', 'kor': 'ko', 'korean': 'ko'
    }

    @staticmethod
    def _chunk_text(text: str, max_len: int = 3000) -> List[str]:
        if len(text) <= max_len:
            return [text]
        chunks: List[str] = []
        buf: List[str] = []
        cur_len = 0
        for line in text.split('\n'):
            if len(line) > max_len:
                if buf:
                    chunks.append('\n'.join(buf))
                    buf, cur_len = [], 0
                for i in range(0, len(line), max_len):
                    chunks.append(line[i:i + max_len])
                continue
            if cur_len + len(line) + 1 > max_len and buf:
                chunks.append('\n'.join(buf))
                buf, cur_len = [], 0
            buf.append(line)
            cur_len += len(line) + 1
        if buf:
            chunks.append('\n'.join(buf))
        return chunks

    @staticmethod
    def _translate_chunk_gtx(text: str, src_code: str, tgt_code: str) -> str:
        params = urllib.parse.urlencode({
            'client': 'gtx',
            'sl': src_code,
            'tl': tgt_code,
            'dt': 't',
            'q': text
        })
        url = f'https://translate.googleapis.com/translate_a/single?{params}'
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=18) as resp:
            data = json.loads(resp.read().decode('utf-8'))
        if not isinstance(data, list) or not data or not isinstance(data[0], list):
            raise RuntimeError('Unexpected gtx translation response')
        parts = [seg[0] for seg in data[0] if isinstance(seg, list) and seg and seg[0]]
        result = ''.join(parts).strip()
        if not result:
            raise RuntimeError('Empty gtx translation response')
        return result

    @staticmethod
    def _translate_chunk_mymemory(text: str, src_code: str, tgt_code: str) -> str:
        mm_src = 'en' if src_code == 'auto' else src_code
        mm_tgt = tgt_code
        if mm_src.lower() == mm_tgt.lower():
            return text
        out_parts: List[str] = []
        for sub in AdvancedService._chunk_text(text, max_len=450):
            if not sub.strip():
                out_parts.append(sub)
                continue
            params = urllib.parse.urlencode({'q': sub, 'langpair': f'{mm_src}|{mm_tgt}'})
            url = f'https://api.mymemory.translated.net/get?{params}'
            req = urllib.request.Request(url, headers={'User-Agent': 'PIXNIVO/1.0'})
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode('utf-8'))
            translated = ((data.get('responseData') or {}).get('translatedText') or '').strip()
            if not translated or 'MYMEMORY WARNING' in translated.upper() or 'PLEASE SELECT TWO DISTINCT LANGUAGES' in translated.upper():
                raise RuntimeError('MyMemory rate-limited or invalid response')
            out_parts.append(translated)
        return '\n'.join(out_parts)

    @staticmethod
    def _translate_text_real(text: str, src_code: str, tgt_code: str) -> str:
        if not text.strip():
            return ''
        if src_code != 'auto' and src_code.lower() == tgt_code.lower():
            return text
        chunks = AdvancedService._chunk_text(text, max_len=3000)
        translated_chunks: List[str] = []
        for ch in chunks:
            if not ch.strip():
                translated_chunks.append(ch)
                continue
            translated = None
            last_err = None
            for provider in (AdvancedService._translate_chunk_gtx, AdvancedService._translate_chunk_mymemory):
                try:
                    translated = provider(ch, src_code, tgt_code)
                    if translated:
                        break
                except Exception as e:
                    last_err = e
            if not translated:
                try:
                    from deep_translator import GoogleTranslator
                    translated = GoogleTranslator(source=src_code, target=tgt_code).translate(ch)
                except Exception as e:
                    last_err = e
            if not translated:
                raise RuntimeError(f"Translation provider error: {last_err}")
            translated_chunks.append(translated)
        return '\n'.join(translated_chunks)

    @staticmethod
    def _ocr_pdf_page(pdf_bytes: bytes, page_num_1based: int) -> str:
        """Fallback OCR for scanned PDF pages using pdf2image + system tesseract."""
        try:
            from pdf2image import convert_from_bytes
            images = convert_from_bytes(pdf_bytes, dpi=200, first_page=page_num_1based, last_page=page_num_1based)
            if not images:
                return ''
            tesseract_bin = shutil.which('tesseract')
            if not tesseract_bin:
                return ''
            with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tf:
                tmp_png = tf.name
            try:
                images[0].save(tmp_png, format='PNG')
                proc = subprocess.run(
                    [tesseract_bin, tmp_png, 'stdout', '-l', 'eng', '--psm', '3'],
                    capture_output=True, text=True, timeout=30
                )
                return (proc.stdout or '').strip()
            finally:
                try:
                    os.remove(tmp_png)
                except Exception:
                    pass
        except Exception:
            return ''

    @staticmethod
    def _find_unicode_font(tgt_code: str) -> Optional[str]:
        """Locate a genuine Unicode TTF font on Linux or Windows for ReportLab."""
        candidates_by_script = {
            'ar': [
                '/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf',
                '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf',
                '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
                'C:/Windows/Fonts/arial.ttf',
                'C:/Windows/Fonts/tahoma.ttf'
            ],
            'ur': [
                '/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf',
                '/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf',
                '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
                'C:/Windows/Fonts/arial.ttf'
            ],
            'hi': [
                '/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf',
                '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
                'C:/Windows/Fonts/Nirmala.ttf',
                'C:/Windows/Fonts/mangal.ttf'
            ],
            'cjk': [
                '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
                '/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf',
                '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
                'C:/Windows/Fonts/msyh.ttc',
                'C:/Windows/Fonts/simsun.ttc'
            ],
            'default': [
                '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
                '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
                '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
                '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
                'C:/Windows/Fonts/arial.ttf',
                'C:/Windows/Fonts/segoeui.ttf'
            ]
        }
        key = tgt_code if tgt_code in ('ar', 'ur', 'hi') else ('cjk' if tgt_code in ('zh-CN', 'ja', 'ko') else 'default')
        for path in candidates_by_script[key] + candidates_by_script['default']:
            if os.path.isfile(path) and path.lower().endswith('.ttf'):
                return path
        return None

    @staticmethod
    def _render_translated_pdf_via_libreoffice(translated_pages: List[str], tgt_code: str, lang_label: str) -> Optional[bytes]:
        """Render UTF-8 HTML to PDF via headless LibreOffice for flawless Arabic/Urdu RTL, Hindi & CJK shaping."""
        soffice = shutil.which('libreoffice') or shutil.which('soffice')
        if not soffice:
            return None
        is_rtl = tgt_code in ('ar', 'ur')
        dir_attr = 'rtl' if is_rtl else 'ltr'
        align = 'right' if is_rtl else 'left'

        page_blocks = []
        for idx, text in enumerate(translated_pages, start=1):
            paras = ''.join(
                f'<p>{html.escape(line.strip())}</p>'
                for line in text.splitlines()
                if line.strip()
            ) or '<p><em>(No text on this page)</em></p>'
            page_blocks.append(f'<section class="page"><h2>Page {idx}</h2>{paras}</section>')

        html_doc = f"""<!DOCTYPE html>
<html lang="{html.escape(tgt_code)}" dir="{dir_attr}">
<head>
<meta charset="UTF-8" />
<style>
  body {{ font-family: 'Noto Sans', 'Noto Naskh Arabic', 'Noto Sans Devanagari', 'Noto Sans CJK SC', 'DejaVu Sans', Arial, sans-serif; color: #0f172a; margin: 28px; line-height: 1.6; text-align: {align}; }}
  h1 {{ color: #cf4a0c; font-size: 18pt; margin: 0 0 4px; }}
  .sub {{ color: #64748b; font-size: 9pt; margin: 0 0 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; }}
  h2 {{ color: #1e293b; font-size: 11.5pt; margin: 16px 0 6px; }}
  p {{ font-size: 10.5pt; margin: 0 0 7px; white-space: pre-wrap; word-wrap: break-word; }}
</style>
</head>
<body>
  <h1>Translated Document — {html.escape(lang_label)}</h1>
  <p class="sub">Translated by PIXNIVO AI PDF Translator</p>
  {''.join(page_blocks)}
</body>
</html>"""

        tmpdir = tempfile.mkdtemp(prefix='pixnivo_tr_')
        try:
            html_path = os.path.join(tmpdir, 'translated.html')
            with open(html_path, 'w', encoding='utf-8') as f:
                f.write(html_doc)
            proc = subprocess.run(
                [soffice, '--headless', '--convert-to', 'pdf', '--outdir', tmpdir, html_path],
                capture_output=True, text=True, timeout=45
            )
            pdf_path = os.path.join(tmpdir, 'translated.pdf')
            if proc.returncode == 0 and os.path.isfile(pdf_path):
                with open(pdf_path, 'rb') as pf:
                    return pf.read()
            return None
        except Exception:
            return None
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)

    @staticmethod
    def translate_pdf(pdf_bytes: bytes, target_lang: str, source_lang: str = "auto") -> Dict[str, Any]:
        """
        Extracts text from every PDF page (with automatic Tesseract OCR fallback for scanned pages),
        translates via free multi-provider translation (Google gtx -> MyMemory -> deep-translator),
        and builds a clean UTF-8 translated PDF.
        """
        if not PdfReader:
            raise RuntimeError("pypdf is required")

        tgt_code = AdvancedService.TRANSLATE_LANG_ALIASES.get((target_lang or 'es').strip().lower())
        if not tgt_code or tgt_code == 'auto':
            raise ValueError(f"Unsupported target language: {target_lang}")
        src_code = AdvancedService.TRANSLATE_LANG_ALIASES.get((source_lang or 'auto').strip().lower(), 'auto')
        lang_label = AdvancedService.TRANSLATE_LANG_NAMES.get(tgt_code, tgt_code.upper())

        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                raise ValueError("This PDF is password-protected. Please unlock it first using Unlock PDF.")

        if len(reader.pages) == 0:
            raise ValueError("The uploaded PDF has no readable pages.")

        extracted_pages: List[str] = []
        ocr_pages = 0
        for idx, page in enumerate(reader.pages, start=1):
            txt = (page.extract_text() or "").strip()
            # Fallback to OCR if page appears to be a scanned image
            if len(txt) < 15:
                ocr_txt = AdvancedService._ocr_pdf_page(pdf_bytes, idx)
                if len(ocr_txt) > len(txt):
                    txt = ocr_txt
                    ocr_pages += 1
            extracted_pages.append(txt)

        total_chars = sum(len(t) for t in extracted_pages)
        if total_chars == 0:
            raise ValueError("No readable text was found in this PDF (even after OCR). Please check that the document contains clear text.")

        translated_pages: List[str] = []
        for page_text in extracted_pages:
            if not page_text.strip():
                translated_pages.append("")
                continue
            translated_pages.append(AdvancedService._translate_text_real(page_text, src_code, tgt_code))

        translated_text = "\n\n--- PAGE BREAK ---\n\n".join(translated_pages)

        # Prefer LibreOffice HTML->PDF for complex scripts (Arabic/Urdu RTL, Hindi, CJK) so shaping is perfect
        pdf_bytes_out: Optional[bytes] = None
        if tgt_code in ('ar', 'ur', 'hi', 'zh-CN', 'ja', 'ko'):
            pdf_bytes_out = AdvancedService._render_translated_pdf_via_libreoffice(translated_pages, tgt_code, lang_label)

        if not pdf_bytes_out and SimpleDocTemplate:
            out_buf = io.BytesIO()
            pdf = SimpleDocTemplate(out_buf, pagesize=letter, leftMargin=54, rightMargin=54, topMargin=54, bottomMargin=54)

            font_name = 'Helvetica'
            font_path = AdvancedService._find_unicode_font(tgt_code)
            if font_path:
                reg_name = f"PixnivoUni_{tgt_code.replace('-', '_')}"
                try:
                    if reg_name not in pdfmetrics.getRegisteredFontNames():
                        pdfmetrics.registerFont(TTFont(reg_name, font_path))
                    font_name = reg_name
                except Exception:
                    font_name = 'Helvetica'

            is_rtl = tgt_code in ('ar', 'ur')
            align = TA_RIGHT if is_rtl else TA_LEFT

            h_style = ParagraphStyle('TransH', fontName=font_name, fontSize=17, leading=22, textColor=colors.HexColor('#cf4a0c'), spaceAfter=8)
            sub_style = ParagraphStyle('TransSub', fontName=font_name, fontSize=9, textColor=colors.HexColor('#64748B'), spaceAfter=12)
            pnum_style = ParagraphStyle('TransPNum', fontName=font_name, fontSize=11, textColor=colors.HexColor('#1E293B'), spaceBefore=10, spaceAfter=4)
            b_style = ParagraphStyle('TransB', fontName=font_name, fontSize=10.5, leading=15, spaceAfter=6, alignment=align)

            elements = [
                Paragraph(html.escape(f"Translated Document — {lang_label}"), h_style),
                Paragraph(html.escape("Translated via PIXNIVO AI PDF Translator"), sub_style),
                HRFlowable(width="100%", thickness=1, color=colors.HexColor('#CBD5E1'), spaceAfter=12)
            ]

            for p_idx, p_text in enumerate(translated_pages, start=1):
                elements.append(Paragraph(html.escape(f"Page {p_idx}"), pnum_style))
                lines = [ln.strip() for ln in p_text.splitlines() if ln.strip()]
                if not lines:
                    elements.append(Paragraph("<i>(No text on this page)</i>", b_style))
                    continue
                for sline in lines:
                    # Escape XML special chars (&, <, >) so ReportLab NEVER crashes
                    elements.append(Paragraph(html.escape(sline), b_style))

            pdf.build(elements)
            pdf_bytes_out = out_buf.getvalue()

        return {
            "target_language": tgt_code,
            "target_language_name": lang_label,
            "source_language": src_code,
            "translated_text": translated_text,
            "pages_translated": len(extracted_pages),
            "ocr_pages": ocr_pages,
            "pdf_bytes": pdf_bytes_out or b""
        }

    @staticmethod
    def merge_pdfs(pdf_bytes_list: List[bytes]) -> bytes:
        """Merges multiple PDF byte arrays into a single combined document."""
        if not PdfReader or not PdfWriter:
            raise RuntimeError("pypdf is required")
        if not pdf_bytes_list:
            raise ValueError("No PDF files provided for merge.")

        writer = PdfWriter()
        total_pages = 0
        for b in pdf_bytes_list:
            reader = PdfReader(io.BytesIO(b))
            if reader.is_encrypted:
                try:
                    reader.decrypt("")
                except Exception:
                    pass
            for page in reader.pages:
                writer.add_page(page)
                total_pages += 1

        if total_pages == 0:
            raise ValueError("All uploaded documents were empty or unreadable.")

        writer.add_metadata({
            "/Producer": "Pixnivo PDF Merge Core",
            "/Title": "Merged Document"
        })
        out = io.BytesIO()
        writer.write(out)
        return out.getvalue()

    @staticmethod
    def split_pdf(pdf_bytes: bytes, page_indices: List[int]) -> bytes:
        """Extracts specified page indices (0-based) into a new single PDF."""
        if not PdfReader or not PdfWriter:
            raise RuntimeError("pypdf is required")
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                pass

        writer = PdfWriter()
        num_pages = len(reader.pages)
        added = 0
        for idx in page_indices:
            if 0 <= idx < num_pages:
                writer.add_page(reader.pages[idx])
                added += 1

        if added == 0:
            raise ValueError("No valid pages selected for extraction.")

        writer.add_metadata({
            "/Producer": "Pixnivo PDF Split Core",
            "/Title": "Split Document"
        })
        out = io.BytesIO()
        writer.write(out)
        return out.getvalue()

    @staticmethod
    def split_pdf_to_zip(pdf_bytes: bytes, page_indices: Optional[List[int]] = None) -> bytes:
        """Splits PDF pages into separate individual PDF files packaged inside a ZIP archive."""
        import zipfile
        if not PdfReader or not PdfWriter:
            raise RuntimeError("pypdf is required")
        reader = PdfReader(io.BytesIO(pdf_bytes))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                pass

        num_pages = len(reader.pages)
        indices = page_indices if page_indices is not None else list(range(num_pages))

        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for idx in indices:
                if 0 <= idx < num_pages:
                    w = PdfWriter()
                    w.add_page(reader.pages[idx])
                    p_buf = io.BytesIO()
                    w.write(p_buf)
                    zf.writestr(f"page-{idx + 1}.pdf", p_buf.getvalue())

        return zip_buf.getvalue()

