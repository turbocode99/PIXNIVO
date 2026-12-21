"""PaddleOCR in its own process, one job at a time.

PaddleOCR's CPU inference keeps several GB after a single page (4.2 GB measured on
the server) and grows with each new image size. Running it inside the web server
made every other API request wait during a job and let that memory pile up until
the VM could run out. Here it lives in a child process that:
  - handles one job at a time (each job already uses every CPU core),
  - is kept between jobs (a process's first full page takes ~3.5 s longer, 9.7 s
    vs 6.2 s on the server), but replaced once it holds more than RECYCLE_RSS or
    has run MAX_JOBS_PER_PROCESS jobs, returning its memory to the system,
  - is killed and replaced if a job exceeds JOB_TIMEOUT or the process dies
    (for example killed for using too much memory), without affecting the API.
PDFs are rendered one page at a time, capped at MAX_PDF_PAGES pages and
PDF_TIME_BUDGET seconds. QUEUE_TIMEOUT + JOB_TIMEOUT stays under nginx's 300 s
proxy_read_timeout for /api/, so users get a message rather than a 504.
"""
import multiprocessing
import os
import shutil
import subprocess
import threading
import time

SUPPORTED_LANGS = {
    'eng', 'spa', 'fra', 'deu', 'por', 'ita', 'rus',
    'ara', 'hin', 'urd', 'chi_sim', 'jpn', 'kor'
}

MAX_SIDE = 2400           # longest image edge sent to OCR
MAX_PDF_PAGES = 20
PDF_DPI = 200
PDF_TIME_BUDGET = 150     # seconds: no new PDF page is started after this
RECYCLE_RSS = 6 * 1024 ** 3  # replace the process once it holds more memory than this
MAX_JOBS_PER_PROCESS = 50
JOB_TIMEOUT = 230        # seconds for one file, then the process is killed
QUEUE_TIMEOUT = 60        # seconds a request waits for the previous job to finish


class OcrBusy(Exception):
    pass


class OcrBadInput(Exception):
    pass


class OcrFailed(Exception):
    pass


# ---------------------------------------------------------------- child process

def _otsu_binarize(gray_img):
    hist = gray_img.histogram()
    total = sum(hist)
    if total == 0:
        return gray_img
    sum_all = sum(i * h for i, h in enumerate(hist))
    sum_b = 0
    w_b = 0
    best_var = -1.0
    threshold = 128
    for t in range(256):
        w_b += hist[t]
        if w_b == 0:
            continue
        w_f = total - w_b
        if w_f == 0:
            break
        sum_b += t * hist[t]
        m_b = sum_b / w_b
        m_f = (sum_all - sum_b) / w_f
        between = w_b * w_f * (m_b - m_f) ** 2
        if between > best_var:
            best_var = between
            threshold = t
    return gray_img.point(lambda p: 255 if p > threshold else 0)


def _prepare(img, enhance, work_dir, ext='jpg'):
    from PIL import Image, ImageEnhance, ImageOps
    img = ImageOps.exif_transpose(img)  # phone photos: honour the EXIF rotation
    if max(img.size) < 1000:
        img = img.resize((img.width * 2, img.height * 2), Image.Resampling.LANCZOS)
    elif max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    img = img.convert('RGB')
    if enhance == 'auto':
        img = ImageOps.autocontrast(img, cutoff=1)
        img = ImageEnhance.Contrast(img).enhance(1.35)
    elif enhance == 'binarize':
        img = _otsu_binarize(img.convert('L')).convert('RGB')
    img = ImageOps.expand(img, border=24, fill='white')
    path = os.path.join(work_dir, f'page.{ext}')
    if ext == 'png':
        img.save(path, 'PNG')
    else:
        img.save(path, 'JPEG', quality=95)
    return path


def list_tesseract_langs():
    """Return sorted list of installed Tesseract language packs on this host."""
    if not shutil.which('tesseract'):
        return []
    try:
        out = subprocess.check_output(['tesseract', '--list-langs'], stderr=subprocess.STDOUT, text=True, timeout=10)
        langs = [ln.strip() for ln in out.splitlines() if ln.strip() and not ln.lower().startswith('list of')]
        return sorted(set(langs))
    except Exception:
        return []


def _tesseract_page(img_path, lang):
    cmd = ['tesseract', img_path, 'stdout', '-l', lang, '--oem', '3', '--psm', '3']
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60)
    if proc.returncode != 0:
        err = (proc.stderr or '').strip()
        raise OcrFailed(f'Tesseract failed for language "{lang}": {err or "unknown error"}')
    return (proc.stdout or '').strip()


def run_tesseract_ocr(path, enhance, work_dir, lang='eng'):
    """Fast, accurate native Tesseract 5 OCR supporting all 13 languages & multi-page PDFs."""
    if not shutil.which('tesseract'):
        raise OcrFailed('Tesseract OCR binary is not installed on the server.')
    if lang not in SUPPORTED_LANGS:
        raise OcrBadInput(f'Unsupported OCR language: {lang}')
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except Exception:
        pass
    from PIL import Image
    with open(path, 'rb') as f:
        is_pdf = f.read(5).startswith(b'%PDF-')
    if not is_pdf:
        try:
            img = Image.open(path)
            img.load()
        except Exception:
            raise OcrBadInput('This file isn’t an image or PDF that can be read. Try JPG, PNG, WEBP, TIFF, HEIC or PDF.')
        prep_path = _prepare(img, enhance, work_dir, ext='png')
        return _tesseract_page(prep_path, lang)

    from pdf2image import convert_from_path, pdfinfo_from_path
    try:
        pages = int(pdfinfo_from_path(path)['Pages'])
    except Exception:
        raise OcrBadInput('This PDF couldn’t be opened. It may be damaged or password-protected.')
    start, read, chunks = time.monotonic(), 0, []
    for pno in range(1, min(pages, MAX_PDF_PAGES) + 1):
        if read and time.monotonic() - start > PDF_TIME_BUDGET:
            break
        img = convert_from_path(path, dpi=PDF_DPI, first_page=pno, last_page=pno)[0]
        prep_path = _prepare(img, enhance, work_dir, ext='png')
        page_text = _tesseract_page(prep_path, lang)
        chunks.append(page_text)
        read = pno
    text = '\n--- Page Break ---\n\n'.join(chunks)
    if read < pages:
        text += f'\n--- Only the first {read} of {pages} pages were read. Split the PDF to read the rest. ---\n'
    return text


def _read_lines(engine, path):
    lines = []
    for res in engine.ocr(path, cls=True) or []:
        for line in res or []:
            lines.append(line[1][0])
    return '\n'.join(lines) + ('\n' if lines else '')


def _ocr_file(engine, path, enhance, work_dir):
    from PIL import Image
    with open(path, 'rb') as f:
        is_pdf = f.read(5).startswith(b'%PDF-')
    if not is_pdf:
        try:
            img = Image.open(path)
            img.load()
        except Exception:
            raise OcrBadInput('This file isn’t an image or PDF that can be read. Try JPG, PNG, WEBP, HEIC or PDF.')
        return _read_lines(engine, _prepare(img, enhance, work_dir))

    from pdf2image import convert_from_path, pdfinfo_from_path
    try:
        pages = int(pdfinfo_from_path(path)['Pages'])
    except Exception:
        raise OcrBadInput('This PDF couldn’t be opened. It may be damaged or password-protected.')
    start, read, text = time.monotonic(), 0, ''
    for page in range(1, min(pages, MAX_PDF_PAGES) + 1):  # one page in memory at a time
        if read and time.monotonic() - start > PDF_TIME_BUDGET:
            break
        img = convert_from_path(path, dpi=PDF_DPI, first_page=page, last_page=page)[0]
        text += _read_lines(engine, _prepare(img, enhance, work_dir)) + '\n--- Page Break ---\n\n'
        read = page
    if read < pages:
        text += f'--- Only the first {read} of {pages} pages were read. Split the PDF to read the rest. ---\n'
    return text


def _serve(conn):
    """Child process: load PaddleOCR once, then OCR the files sent over the pipe."""
    os.environ.setdefault('FLAGS_enable_pir_api', '0')
    os.environ.setdefault('FLAGS_enable_pir_in_executor', '0')
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except Exception:
        pass
    from paddleocr import PaddleOCR
    engine = PaddleOCR(use_angle_cls=True, use_gpu=False, lang='en', show_log=False)
    while True:
        job = conn.recv()
        if job is None:
            return
        try:
            conn.send(('ok', _ocr_file(engine, *job)))
        except OcrBadInput as e:
            conn.send(('bad_input', str(e)))
        except Exception as e:
            conn.send(('error', str(e)))


# ---------------------------------------------------------------- parent side

def _rss(pid):
    """Resident memory of a process in bytes (Linux; 0 elsewhere)."""
    try:
        with open(f'/proc/{pid}/status') as f:
            for line in f:
                if line.startswith('VmRSS:'):
                    return int(line.split()[1]) * 1024
    except OSError:
        pass
    return 0


class OcrWorker:
    def __init__(self):
        self._lock = threading.Lock()
        self._proc = None
        self._conn = None
        self._jobs = 0

    def start(self):
        """Start the child process (it loads PaddleOCR in ~3 s) if it isn't running."""
        if self._proc is not None and self._proc.is_alive():
            return
        self._stop()
        ctx = multiprocessing.get_context('spawn')  # never fork the web server
        parent_conn, child_conn = ctx.Pipe()
        self._proc = ctx.Process(target=_serve, args=(child_conn,), daemon=True, name='pixnivo-ocr-worker')
        self._proc.start()
        child_conn.close()
        self._conn = parent_conn
        self._jobs = 0

    def stop(self):
        self._stop()  # shutdown: a job still running just fails

    def _stop(self):
        if self._proc is not None:
            self._proc.kill()
            self._proc.join(5)
        if self._conn is not None:
            self._conn.close()
        self._proc = self._conn = None

    def run(self, path, enhance, work_dir):
        """OCR one file and return its text. Blocking: call from a worker thread."""
        if not self._lock.acquire(timeout=QUEUE_TIMEOUT):
            raise OcrBusy()
        try:
            self.start()
            try:
                self._conn.send((path, enhance, work_dir))
                if not self._conn.poll(JOB_TIMEOUT):
                    self._stop()
                    raise OcrFailed('Text recognition took too long and was stopped. Try a smaller or clearer file.')
                status, value = self._conn.recv()
            except (EOFError, BrokenPipeError, ConnectionResetError, OSError):
                # The child died mid-job, usually killed for using too much memory
                self._stop()
                raise OcrFailed('This file was too large or complex to read. Try fewer pages or a smaller image.')
            self._jobs += 1
            if self._jobs >= MAX_JOBS_PER_PROCESS or _rss(self._proc.pid) > RECYCLE_RSS:
                self._stop()
                self.start()  # load a fresh process now, while the server is idle
            if status == 'bad_input':
                raise OcrBadInput(value)
            if status == 'error':
                raise OcrFailed(value)
            return value
        finally:
            self._lock.release()


worker = OcrWorker()
