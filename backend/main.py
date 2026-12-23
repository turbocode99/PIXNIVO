import os
os.environ['FLAGS_enable_pir_api'] = '0'
os.environ['FLAGS_enable_pir_in_executor'] = '0'
import asyncio
import importlib.util
import shutil
import tempfile
from contextlib import asynccontextmanager

import ocr_worker
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from typing import List, Optional, Dict, Any
from pydantic import BaseModel
import base64
from io import BytesIO
from fastapi.responses import Response, JSONResponse
import hashlib
import hmac
import secrets
import time
import json
import re
try:
    from docx import Document
    from docx.shared import Inches
except ImportError:
    Document = None
    Inches = None

try:
    import openpyxl
    from openpyxl.drawing.image import Image as OpenpyxlImage
except ImportError:
    openpyxl = None
    OpenpyxlImage = None

try:
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import letter
except ImportError:
    canvas = None
    letter = None

class BarcodeImage(BaseModel):
    text: str
    base64_data: str

class ExportRequest(BaseModel):
    format: str
    images: List[BarcodeImage]

from PIL import Image

# PaddleOCR runs in a separate, recyclable process (see ocr_worker.py)
OCR_AVAILABLE = importlib.util.find_spec('paddleocr') is not None
if not OCR_AVAILABLE:
    print('Note: PaddleOCR is not installed. The OCR endpoint will report it as unavailable.')


@asynccontextmanager
async def lifespan(app):
    if OCR_AVAILABLE:
        ocr_worker.worker.start()  # load PaddleOCR now so the first request isn't slow
    yield
    ocr_worker.worker.stop()


app = FastAPI(title="PIXNIVO API & Admin Backend", lifespan=lifespan)

ALLOWED_ORIGINS = [
    "https://pixnivo.app",
    "https://www.pixnivo.app",
    "https://admin.pixnivo.app",
    "http://localhost:3000",
    "http://localhost:8000",
    "http://localhost:8089",
    "http://127.0.0.1:8000",
    "http://127.0.0.1:8089"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=r"^https:\/\/([a-zA-Z0-9-]+\.)?pixnivo\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ------------------------------------------------------------------------------
# PIXNIVO AIDC STUDIO ROUTER MOUNT
# ------------------------------------------------------------------------------
try:
    from aidc.router import router as aidc_router
    app.include_router(aidc_router, prefix="/api/v1/aidc", tags=["AIDC Studio"])
    print("[PIXNIVO Backend] Successfully mounted AIDC Studio API at /api/v1/aidc")
except Exception as e:
    print(f"[PIXNIVO Backend] Warning: AIDC Studio router failed to mount: {e}")

# ------------------------------------------------------------------------------
# PIXNIVO PDF TOOLS SUITE ROUTER MOUNT
# ------------------------------------------------------------------------------
try:
    from pdf.router import router as pdf_router
    app.include_router(pdf_router, prefix="/api/v1/pdf", tags=["PDF Tools Suite"])
    print("[PIXNIVO Backend] Successfully mounted PDF Tools Suite API at /api/v1/pdf")
except Exception as e:
    print(f"[PIXNIVO Backend] Warning: PDF router failed to mount: {e}")

# ------------------------------------------------------------------------------
# PIXNIVO NATIVE FAST VIDEO COMPRESSOR ROUTER MOUNT
# ------------------------------------------------------------------------------
try:
    from video.router import router as video_router
    app.include_router(video_router, prefix="/api/v1/video", tags=["Video Tools"])
    print("[PIXNIVO Backend] Successfully mounted Native Video API at /api/v1/video")
except Exception as e:
    print(f"[PIXNIVO Backend] Warning: Video router failed to mount: {e}")


@app.get('/api/health')
def health_check():
    return {'status': 'ok'}

@app.get('/api/ocr/languages')
def ocr_languages():
    return {
        'supported': sorted(ocr_worker.SUPPORTED_LANGS),
        'installed_tesseract': ocr_worker.list_tesseract_langs(),
        'paddle_available': OCR_AVAILABLE
    }


@app.post('/api/ocr')
async def process_ocr(file: UploadFile = File(...), enhance: str = Form('none'), lang: str = Form('eng')):
    if not file:
        raise HTTPException(status_code=400, detail='No file provided')
    lang = (lang or 'eng').strip().lower()
    if lang not in ocr_worker.SUPPORTED_LANGS:
        raise HTTPException(status_code=400, detail=f'Unsupported language: {lang}')

    with tempfile.TemporaryDirectory() as temp_dir:
        # Fixed name: the client-supplied filename could contain ../ and escape temp_dir
        file_path = os.path.join(temp_dir, 'upload')
        with open(file_path, 'wb') as buffer:
            shutil.copyfileobj(file.file, buffer)
        try:
            if lang == 'eng' and OCR_AVAILABLE:
                try:
                    full_text = await asyncio.to_thread(ocr_worker.worker.run, file_path, enhance, temp_dir)
                except ocr_worker.OcrFailed:
                    full_text = await asyncio.to_thread(ocr_worker.run_tesseract_ocr, file_path, enhance, temp_dir, 'eng')
            else:
                full_text = await asyncio.to_thread(ocr_worker.run_tesseract_ocr, file_path, enhance, temp_dir, lang)
        except ocr_worker.OcrBusy:
            raise HTTPException(status_code=503, detail='The text recognizer is busy with other files. Please try again in a minute.')
        except ocr_worker.OcrBadInput as e:
            raise HTTPException(status_code=400, detail=str(e))
        except ocr_worker.OcrFailed as e:
            raise HTTPException(status_code=500, detail=str(e))

    return {'text': full_text.strip(), 'lang': lang}


class TranslateRequest(BaseModel):
    text: str
    source_lang: str = 'auto'
    target_lang: str = 'eng'


TRANSLATE_LANG_MAP = {
    'auto': 'auto',
    'eng': 'en', 'en': 'en',
    'spa': 'es', 'es': 'es',
    'fra': 'fr', 'fr': 'fr',
    'deu': 'de', 'de': 'de',
    'por': 'pt', 'pt': 'pt',
    'ita': 'it', 'it': 'it',
    'rus': 'ru', 'ru': 'ru',
    'ara': 'ar', 'ar': 'ar',
    'hin': 'hi', 'hi': 'hi',
    'urd': 'ur', 'ur': 'ur',
    'chi_sim': 'zh-CN', 'zh-cn': 'zh-CN', 'zh': 'zh-CN',
    'jpn': 'ja', 'ja': 'ja',
    'kor': 'ko', 'ko': 'ko'
}


def _chunk_text_for_translation(text: str, max_len: int = 4200):
    paragraphs = text.split('\n')
    chunks, buf = [], []
    cur_len = 0
    for p in paragraphs:
        if len(p) > max_len:
            if buf:
                chunks.append('\n'.join(buf))
                buf, cur_len = [], 0
            for i in range(0, len(p), max_len):
                chunks.append(p[i:i + max_len])
            continue
        if cur_len + len(p) + 1 > max_len and buf:
            chunks.append('\n'.join(buf))
            buf, cur_len = [], 0
        buf.append(p)
        cur_len += len(p) + 1
    if buf:
        chunks.append('\n'.join(buf))
    return chunks


def _translate_chunk_gtx(text: str, src_code: str, tgt_code: str) -> str:
    import urllib.parse
    import urllib.request
    params = urllib.parse.urlencode({
        'client': 'gtx',
        'sl': src_code,
        'tl': tgt_code,
        'dt': 't',
        'q': text
    })
    url = f'https://translate.googleapis.com/translate_a/single?{params}'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode('utf-8'))
    if not isinstance(data, list) or not data or not isinstance(data[0], list):
        raise RuntimeError('Unexpected gtx translation response')
    parts = [seg[0] for seg in data[0] if isinstance(seg, list) and seg and seg[0]]
    result = ''.join(parts).strip()
    if not result:
        raise RuntimeError('Empty gtx translation response')
    return result


def _translate_chunk_mymemory(text: str, src_code: str, tgt_code: str) -> str:
    import urllib.parse
    import urllib.request
    mm_src = 'autodetect' if src_code == 'auto' else src_code
    mm_tgt = 'zh-CN' if tgt_code == 'zh-CN' else tgt_code
    if mm_src.lower() == mm_tgt.lower():
        return text
    params = urllib.parse.urlencode({'q': text[:490], 'langpair': f'{mm_src}|{mm_tgt}'})
    url = f'https://api.mymemory.translated.net/get?{params}'
    req = urllib.request.Request(url, headers={'User-Agent': 'PIXNIVO/1.0'})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode('utf-8'))
    translated = ((data.get('responseData') or {}).get('translatedText') or '').strip()
    if not translated or 'MYMEMORY WARNING' in translated.upper() or 'PLEASE SELECT TWO DISTINCT LANGUAGES' in translated.upper():
        raise RuntimeError('MyMemory rate-limited or invalid response')
    return translated


def _run_translation(text: str, src_code: str, tgt_code: str) -> str:
    chunks = _chunk_text_for_translation(text, max_len=3500)
    out = []
    for ch in chunks:
        if not ch.strip():
            out.append(ch)
            continue
        last_err = None
        translated = None
        for provider in (_translate_chunk_gtx, _translate_chunk_mymemory):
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
            raise RuntimeError(str(last_err or 'All free translation providers failed'))
        out.append(translated)
    return '\n'.join(out)


@app.post('/api/translate')
async def translate_text(req: TranslateRequest):
    raw = (req.text or '').strip()
    if not raw:
        raise HTTPException(status_code=400, detail='No text provided to translate')
    if len(raw) > 80000:
        raise HTTPException(status_code=400, detail='Text is too long (max 80,000 characters per translation).')
    src = TRANSLATE_LANG_MAP.get((req.source_lang or 'auto').strip().lower(), 'auto')
    tgt = TRANSLATE_LANG_MAP.get((req.target_lang or 'eng').strip().lower())
    if not tgt or tgt == 'auto':
        raise HTTPException(status_code=400, detail=f'Unsupported target language: {req.target_lang}')
    if src == tgt:
        return {'translated_text': raw, 'source_lang': src, 'target_lang': tgt}
    try:
        translated = await asyncio.to_thread(_run_translation, raw, src, tgt)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f'Translation failed: {e}')
    return {'translated_text': translated, 'source_lang': src, 'target_lang': tgt}





@app.post('/api/export-barcodes')
async def export_barcodes(req: ExportRequest):
    if req.format not in ['pdf', 'docx', 'xlsx']:
        raise HTTPException(status_code=400, detail='Invalid format')
        
    if not req.images:
        raise HTTPException(status_code=400, detail='No images provided')
        
    if req.format == 'docx':
        doc = Document()
        doc.add_heading('Generated Barcodes', 0)
        table = doc.add_table(rows=1, cols=2)
        table.autofit = True
        hdr_cells = table.rows[0].cells
        hdr_cells[0].text = 'Data'
        hdr_cells[1].text = 'Barcode'
        
        for item in req.images:
            row_cells = table.add_row().cells
            row_cells[0].text = item.text
            
            # Decode base64 (strip data:image/png;base64, if present)
            b64_str = item.base64_data.split(',')[-1]
            img_data = base64.b64decode(b64_str)
            img_stream = BytesIO(img_data)
            
            p = row_cells[1].paragraphs[0]
            r = p.add_run()
            try:
                r.add_picture(img_stream, width=Inches(2.0))
            except:
                pass
                
        output = BytesIO()
        doc.save(output)
        return Response(content=output.getvalue(), media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        
    elif req.format == 'xlsx':
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Barcodes"
        ws.cell(row=1, column=1, value="Data")
        ws.cell(row=1, column=2, value="Barcode")
        
        ws.column_dimensions['A'].width = 25
        ws.column_dimensions['B'].width = 40
        
        for idx, item in enumerate(req.images, start=2):
            ws.cell(row=idx, column=1, value=item.text)
            
            b64_str = item.base64_data.split(',')[-1]
            img_data = base64.b64decode(b64_str)
            img_stream = BytesIO(img_data)
            
            try:
                img = OpenpyxlImage(img_stream)
                # Resize slightly if too big
                img.width = 150
                img.height = int(img.height * (150 / img.width))
                ws.add_image(img, f"B{idx}")
                ws.row_dimensions[idx].height = img.height * 0.75 # Adjust row height
            except:
                pass
                
        output = BytesIO()
        wb.save(output)
        return Response(content=output.getvalue(), media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        
    elif req.format == 'pdf':
        output = BytesIO()
        c = canvas.Canvas(output, pagesize=letter)
        width, height = letter
        
        y_pos = height - 50
        c.setFont("Helvetica-Bold", 16)
        c.drawString(50, y_pos, "Generated Barcodes")
        y_pos -= 50
        
        for item in req.images:
            b64_str = item.base64_data.split(',')[-1]
            img_data = base64.b64decode(b64_str)
            img_stream = BytesIO(img_data)
            
            # Using PIL to get dimensions safely
            pil_img = Image.open(img_stream)
            img_w, img_h = pil_img.size
            
            # Scale to max 250 width
            draw_w = min(250, img_w)
            draw_h = img_h * (draw_w / img_w)
            
            if y_pos - draw_h - 20 < 50:
                c.showPage()
                y_pos = height - 50
                
            c.setFont("Helvetica", 12)
            c.drawString(50, y_pos - 15, item.text)
            
            # Need to rewind stream for reportlab
            img_stream.seek(0)
            from reportlab.lib.utils import ImageReader
            rl_img = ImageReader(img_stream)
            c.drawImage(rl_img, 50, y_pos - draw_h - 20, width=draw_w, height=draw_h)
            
            y_pos -= (draw_h + 50)
            
        c.save()
        return Response(content=output.getvalue(), media_type='application/pdf')


# ==============================================================================
# PIXNIVO ADMIN AUTHENTICATION & BLOG MANAGEMENT SYSTEM
# ==============================================================================

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
DATA_DIR = os.path.join(BACKEND_DIR, "data")
# Admin credentials (PBKDF2 hash + salt). Never commit this file; see backend/README.md.
AUTH_FILE = os.environ.get("ADMIN_AUTH_FILE") or os.path.join(DATA_DIR, "auth.json")
BLOGS_FILE = os.path.join(DATA_DIR, "blogs.json")
UPLOADS_DIR = os.path.join(PROJECT_ROOT, "assets", "uploads")

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)

# Mount /assets/uploads for direct browser access
if os.path.exists(UPLOADS_DIR):
    app.mount("/assets/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

# Security settings. No credentials live in the source code: the session signing key
# must come from ADMIN_SECRET_KEY (/etc/pixnivo/backend.env on the server), and the
# admin account is created from ADMIN_PASSWORD the first time the server starts.
# There is deliberately no fallback key: if ADMIN_SECRET_KEY is missing or too short,
# every /api/auth/* and /api/admin/* endpoint answers 503, while the public OCR,
# barcode and blog endpoints keep working.
MIN_SECRET_KEY_LENGTH = 32
SECRET_KEY = os.environ.get("ADMIN_SECRET_KEY", "").strip()
if len(SECRET_KEY) < MIN_SECRET_KEY_LENGTH:
    _reason = "is not set" if not SECRET_KEY else f"is shorter than {MIN_SECRET_KEY_LENGTH} characters"
    print(f"[SECURITY] ADMIN_SECRET_KEY {_reason}: admin login and all /api/auth/* and /api/admin/* "
          "endpoints are DISABLED. Set it in /etc/pixnivo/backend.env and restart pixnivo-ocr.", flush=True)
    SECRET_KEY = ""
ADMIN_AUTH_ENABLED = bool(SECRET_KEY)
DEFAULT_USERNAME = os.environ.get("ADMIN_USERNAME", "admin@pixnivo.app")

def write_private_file(path: str, text: str):
    """Write a file readable only by the server's own user."""
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
    os.chmod(path, 0o600)

# Brute force protection tracker: key -> {"count": int, "locked_until": float}
FAILED_ATTEMPTS: Dict[str, Dict[str, Any]] = {}
MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_SECONDS = 300  # 5 minutes

def password_policy_error(password: str) -> Optional[str]:
    """Return why a password is too weak for the admin account, or None if it is acceptable."""
    if len(password) < 10:
        return "Password must be at least 10 characters long"
    if not (re.search(r"[A-Z]", password) and re.search(r"[a-z]", password) and re.search(r"[0-9]", password)):
        return "Password must contain uppercase, lowercase, and numeric characters"
    return None

def get_auth_credentials() -> Optional[Dict[str, str]]:
    """Stored admin credentials, created from ADMIN_PASSWORD on first start.
    Returns None (admin login disabled) when no usable account exists."""
    if os.path.exists(AUTH_FILE):
        try:
            with open(AUTH_FILE, "r", encoding="utf-8") as f:
                creds = json.load(f)
            if creds.get("username") and creds.get("salt") and creds.get("hash"):
                return creds
        except Exception:
            pass
        print(f"[SECURITY] Admin credentials file {AUTH_FILE} is unreadable or incomplete: admin login is disabled.", flush=True)
        return None

    password = os.environ.get("ADMIN_PASSWORD", "")
    if not password:
        print(f"[SECURITY] No admin credentials at {AUTH_FILE} and ADMIN_PASSWORD is not set: "
              "admin login is disabled. See backend/README.md for first-run setup.", flush=True)
        return None
    policy_error = password_policy_error(password)
    if policy_error:
        print(f"[SECURITY] ADMIN_PASSWORD rejected ({policy_error}): admin login is disabled.", flush=True)
        return None

    salt, pwd_hash = hash_password_pbkdf2(password)
    creds = {
        "username": DEFAULT_USERNAME,
        "salt": salt,
        "hash": pwd_hash,
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    }
    try:
        save_auth_credentials(creds)
    except Exception as e:
        print(f"[SECURITY] Could not write admin credentials to {AUTH_FILE} ({e}): admin login is disabled.", flush=True)
        return None
    print(f"[SECURITY] Created admin account {DEFAULT_USERNAME} in {AUTH_FILE} from ADMIN_PASSWORD. "
          "Remove ADMIN_PASSWORD from /etc/pixnivo/backend.env now.", flush=True)
    return creds

def require_auth_credentials() -> Dict[str, str]:
    creds = get_auth_credentials()
    if not creds:
        raise HTTPException(status_code=503, detail="Admin account is not set up on this server.")
    return creds

def save_auth_credentials(creds: Dict[str, str]):
    write_private_file(AUTH_FILE, json.dumps(creds, indent=2))

def hash_password_pbkdf2(password: str, salt: bytes = None) -> (str, str):
    if salt is None:
        salt = secrets.token_bytes(16)
    pwd_hash = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200000)
    return salt.hex(), pwd_hash.hex()

def verify_password_pbkdf2(password: str, salt_hex: str, hash_hex: str) -> bool:
    try:
        salt = bytes.fromhex(salt_hex)
        expected_hash = bytes.fromhex(hash_hex)
        actual_hash = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200000)
        return hmac.compare_digest(actual_hash, expected_hash)
    except Exception:
        return False

def generate_session_token(username: str, role: str = "super_admin", expires_in_seconds: int = 86400) -> str:
    """Generate tamper-proof HMAC-SHA256 session token."""
    if not SECRET_KEY:
        raise RuntimeError("ADMIN_SECRET_KEY is not configured; refusing to issue admin session tokens")
    header = base64.urlsafe_b64encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode()).decode().rstrip("=")
    now = int(time.time())
    payload_data = {
        "sub": username,
        "role": role,
        "iat": now,
        "exp": now + expires_in_seconds
    }
    payload = base64.urlsafe_b64encode(json.dumps(payload_data).encode()).decode().rstrip("=")
    sig_input = f"{header}.{payload}".encode("utf-8")
    sig = hmac.new(SECRET_KEY.encode("utf-8"), sig_input, hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode().rstrip("=")
    return f"{header}.{payload}.{sig_b64}"

def verify_session_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify session token and check expiration."""
    if not SECRET_KEY:
        return None
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        sig_input = f"{header_b64}.{payload_b64}".encode("utf-8")
        expected_sig = hmac.new(SECRET_KEY.encode("utf-8"), sig_input, hashlib.sha256).digest()

        rem_s = len(sig_b64) % 4
        padded_sig = sig_b64 + ("=" * (4 - rem_s) if rem_s else "")
        actual_sig = base64.urlsafe_b64decode(padded_sig)
        if not hmac.compare_digest(actual_sig, expected_sig):
            return None

        rem_p = len(payload_b64) % 4
        padded_payload = payload_b64 + ("=" * (4 - rem_p) if rem_p else "")
        payload = json.loads(base64.urlsafe_b64decode(padded_payload).decode("utf-8"))
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except Exception:
        return None

def check_rate_limit(key: str) -> Optional[int]:
    """Check if key is locked out. Returns seconds remaining if locked, None otherwise."""
    record = FAILED_ATTEMPTS.get(key)
    if not record:
        return None
    locked_until = record.get("locked_until", 0)
    now = time.time()
    if locked_until > now:
        return int(locked_until - now)
    if locked_until != 0 and locked_until <= now:
        FAILED_ATTEMPTS.pop(key, None)
    return None

def record_failed_attempt(key: str) -> (int, Optional[int]):
    """Record a failed login attempt. Returns (attempts_so_far, lockout_seconds_if_locked)."""
    now = time.time()
    record = FAILED_ATTEMPTS.setdefault(key, {"count": 0, "locked_until": 0})
    record["count"] += 1
    if record["count"] >= MAX_LOGIN_ATTEMPTS:
        record["locked_until"] = now + LOCKOUT_SECONDS
        return record["count"], LOCKOUT_SECONDS
    return record["count"], None

def reset_failed_attempts(key: str):
    FAILED_ATTEMPTS.pop(key, None)

def require_admin_auth_enabled():
    """Reject admin/auth requests while ADMIN_SECRET_KEY is not configured."""
    if not ADMIN_AUTH_ENABLED:
        raise HTTPException(status_code=503, detail="Admin authentication is not configured on this server")

def get_current_admin(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """Dependency to validate admin token from Authorization header."""
    require_admin_auth_enabled()
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required: Bearer token missing")
    token = authorization.split(" ", 1)[1].strip()
    payload = verify_session_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired session token")
    return payload

# Create the admin account on first run (or log why admin login is unavailable) at startup.
if ADMIN_AUTH_ENABLED:
    get_auth_credentials()

# Pydantic Schemas
class AdminLoginRequest(BaseModel):
    username: str
    password: str

class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str

class BlogPostModel(BaseModel):
    id: Optional[str] = None
    slug: str
    title: str
    category: Optional[str] = "Guides"
    date: Optional[str] = None
    displayDate: Optional[str] = None
    readTime: Optional[str] = "5 min read"
    author: Optional[str] = "PIXNIVO Team"
    coverImage: Optional[str] = ""
    excerpt: Optional[str] = ""
    content: Optional[str] = ""
    status: Optional[str] = "published"
    tags: Optional[List[str]] = []
    url: Optional[str] = None
    isStatic: Optional[bool] = False
    createdAt: Optional[str] = None
    updatedAt: Optional[str] = None

# Blog Storage Helpers
def read_blogs() -> List[Dict[str, Any]]:
    if not os.path.exists(BLOGS_FILE):
        return []
    try:
        with open(BLOGS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"Error reading blogs: {e}")
        return []

def write_blogs(blogs: List[Dict[str, Any]]) -> bool:
    try:
        temp_file = BLOGS_FILE + ".tmp"
        with open(temp_file, "w", encoding="utf-8") as f:
            json.dump(blogs, f, indent=2, ensure_ascii=False)
        if os.path.exists(BLOGS_FILE):
            backup_file = BLOGS_FILE + ".bak"
            shutil.copyfile(BLOGS_FILE, backup_file)
        os.replace(temp_file, BLOGS_FILE)
        return True
    except Exception as e:
        print(f"Error writing blogs: {e}")
        return False

# ----------------- Auth Endpoints -----------------

@app.post("/api/auth/login")
async def admin_login(req: AdminLoginRequest, request: Request):
    require_admin_auth_enabled()
    forwarded = request.headers.get("X-Forwarded-For")
    client_ip = forwarded.split(",")[0].strip() if forwarded else (request.headers.get("X-Real-IP") or (request.client.host if request.client else "unknown"))
    lockout_key = f"{client_ip}:{req.username.strip().lower()}"
    
    remaining_lockout = check_rate_limit(lockout_key)
    if remaining_lockout:
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed login attempts. Account temporarily locked. Try again in {remaining_lockout} seconds."
        )

    creds = require_auth_credentials()
    clean_user = req.username.strip().lower()
    expected_user = creds.get("username", "").strip().lower()
    
    # Also accept "admin" alias for admin@pixnivo.app
    user_match = (clean_user == expected_user) or (clean_user == "admin" and "admin" in expected_user)

    if not user_match or not verify_password_pbkdf2(req.password, creds["salt"], creds["hash"]):
        attempts, lockout = record_failed_attempt(lockout_key)
        if lockout:
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed attempts. Security lockout initiated for {lockout} seconds."
            )
        left = MAX_LOGIN_ATTEMPTS - attempts
        raise HTTPException(
            status_code=401,
            detail=f"Invalid admin credentials. {left} attempt{'s' if left != 1 else ''} remaining before temporary lockout."
        )

    # Success: reset rate limit counter
    reset_failed_attempts(lockout_key)
    token = generate_session_token(creds.get("username", req.username))
    return {
        "status": "success",
        "token": token,
        "tokenType": "Bearer",
        "expiresIn": 86400,
        "user": {
            "username": creds.get("username", req.username),
            "role": "Super Admin"
        }
    }

@app.get("/api/auth/verify")
async def admin_verify_session(admin: Dict[str, Any] = Depends(get_current_admin)):
    return {
        "status": "authenticated",
        "user": admin.get("sub"),
        "role": admin.get("role"),
        "expiresAt": admin.get("exp")
    }

@app.post("/api/auth/logout")
async def admin_logout():
    return {"status": "ok", "message": "Successfully logged out"}

@app.post("/api/auth/change-password")
async def admin_change_password(req: PasswordChangeRequest, admin: Dict[str, Any] = Depends(get_current_admin)):
    creds = require_auth_credentials()
    if not verify_password_pbkdf2(req.current_password, creds["salt"], creds["hash"]):
        raise HTTPException(status_code=400, detail="Current password incorrect")

    # Enforce strong password complexity
    policy_error = password_policy_error(req.new_password)
    if policy_error:
        raise HTTPException(status_code=400, detail=policy_error)

    new_salt, new_hash = hash_password_pbkdf2(req.new_password)
    creds["salt"] = new_salt
    creds["hash"] = new_hash
    creds["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    save_auth_credentials(creds)

    return {"status": "success", "message": "Admin password successfully updated"}

# ----------------- Public Blog Endpoints -----------------

@app.get("/api/blogs")
async def list_published_blogs(category: Optional[str] = None, search: Optional[str] = None):
    blogs = read_blogs()
    published = [b for b in blogs if b.get("status", "published") == "published"]
    
    if category and category.lower() != "all":
        published = [b for b in published if b.get("category", "").lower() == category.lower()]
        
    if search:
        s = search.lower()
        published = [
            b for b in published
            if s in b.get("title", "").lower() or s in b.get("excerpt", "").lower() or s in b.get("category", "").lower()
        ]
        
    # Sort newest first
    published.sort(key=lambda x: x.get("date", "") or x.get("createdAt", ""), reverse=True)
    return published

@app.get("/api/blogs/{slug}")
async def get_single_blog(slug: str):
    blogs = read_blogs()
    for b in blogs:
        if b.get("slug") == slug:
            return b
    raise HTTPException(status_code=404, detail=f"Blog article '{slug}' not found")

# ----------------- Admin Blog Endpoints -----------------

@app.get("/api/admin/blogs")
async def admin_list_all_blogs(admin: Dict[str, Any] = Depends(get_current_admin)):
    blogs = read_blogs()
    blogs.sort(key=lambda x: x.get("date", "") or x.get("createdAt", ""), reverse=True)
    return blogs

@app.post("/api/admin/blogs")
async def admin_create_blog(post: BlogPostModel, admin: Dict[str, Any] = Depends(get_current_admin)):
    blogs = read_blogs()
    
    # Ensure slug format
    clean_slug = re.sub(r"[^a-z0-9\-]+", "-", post.slug.strip().lower()).strip("-")
    if not clean_slug:
        clean_slug = re.sub(r"[^a-z0-9\-]+", "-", post.title.strip().lower()).strip("-")
        
    # Check uniqueness
    for b in blogs:
        if b.get("slug") == clean_slug:
            raise HTTPException(status_code=400, detail=f"A blog article with slug '{clean_slug}' already exists")

    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    now_date = time.strftime("%Y-%m-%d", time.gmtime())
    
    # Calculate read time based on word count if default or empty
    words = len(re.findall(r"\w+", post.content or ""))
    calculated_mins = max(1, round(words / 200)) if words > 0 else 3
    read_time = post.readTime or f"{calculated_mins} min read"

    blog_dict = post.dict()
    blog_dict["id"] = f"post-{int(time.time() * 1000)}"
    blog_dict["slug"] = clean_slug
    blog_dict["date"] = post.date or now_date
    blog_dict["displayDate"] = post.displayDate or time.strftime("%d %B %Y", time.gmtime())
    blog_dict["readTime"] = read_time
    blog_dict["url"] = f"/post/{clean_slug}"
    blog_dict["isStatic"] = False
    blog_dict["createdAt"] = now_iso
    blog_dict["updatedAt"] = now_iso

    blogs.insert(0, blog_dict)
    if not write_blogs(blogs):
        raise HTTPException(status_code=500, detail="Failed to save blog post to storage")

    return blog_dict

@app.put("/api/admin/blogs/{slug}")
async def admin_update_blog(slug: str, post: BlogPostModel, admin: Dict[str, Any] = Depends(get_current_admin)):
    blogs = read_blogs()
    found_idx = -1
    for idx, b in enumerate(blogs):
        if b.get("slug") == slug:
            found_idx = idx
            break
            
    if found_idx == -1:
        raise HTTPException(status_code=404, detail=f"Blog article '{slug}' not found")

    existing = blogs[found_idx]
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    # If slug changed, verify new slug uniqueness
    new_slug = re.sub(r"[^a-z0-9\-]+", "-", post.slug.strip().lower()).strip("-")
    if new_slug != slug:
        for b in blogs:
            if b.get("slug") == new_slug:
                raise HTTPException(status_code=400, detail=f"Slug '{new_slug}' is already in use by another article")

    words = len(re.findall(r"\w+", post.content or ""))
    calculated_mins = max(1, round(words / 200)) if words > 0 else 3
    read_time = post.readTime or f"{calculated_mins} min read"

    updated = post.dict()
    updated["id"] = existing.get("id") or f"post-{int(time.time() * 1000)}"
    updated["slug"] = new_slug
    updated["url"] = existing.get("url") if existing.get("isStatic") else f"/post/{new_slug}"
    updated["isStatic"] = existing.get("isStatic", False)
    updated["createdAt"] = existing.get("createdAt", now_iso)
    updated["updatedAt"] = now_iso
    updated["readTime"] = read_time

    blogs[found_idx] = updated
    if not write_blogs(blogs):
        raise HTTPException(status_code=500, detail="Failed to save updated blog to storage")

    return updated

@app.delete("/api/admin/blogs/{slug}")
async def admin_delete_blog(slug: str, admin: Dict[str, Any] = Depends(get_current_admin)):
    blogs = read_blogs()
    new_blogs = [b for b in blogs if b.get("slug") != slug]
    if len(new_blogs) == len(blogs):
        raise HTTPException(status_code=404, detail=f"Blog article '{slug}' not found")
        
    if not write_blogs(new_blogs):
        raise HTTPException(status_code=500, detail="Failed to delete blog from storage")
        
    return {"status": "success", "message": f"Article '{slug}' deleted successfully", "deletedSlug": slug}

@app.post("/api/admin/upload")
async def admin_upload_media(file: UploadFile = File(...), admin: Dict[str, Any] = Depends(get_current_admin)):
    if not file:
        raise HTTPException(status_code=400, detail="No file uploaded")
        
    filename = file.filename or "upload"
    ext = filename.split(".")[-1].lower() if "." in filename else ""
    allowed_exts = ["jpg", "jpeg", "png", "webp", "gif", "svg", "pdf", "txt", "md"]
    if ext not in allowed_exts:
        raise HTTPException(status_code=400, detail=f"File extension '.{ext}' is not supported. Allowed: {', '.join(allowed_exts)}")

    safe_name = re.sub(r"[^a-zA-Z0-9_\-\.]", "_", filename)
    timestamp = int(time.time() * 1000)
    final_filename = f"{timestamp}_{safe_name}"
    save_path = os.path.join(UPLOADS_DIR, final_filename)

    contents = await file.read()
    with open(save_path, "wb") as f:
        f.write(contents)

    return {
        "status": "success",
        "url": f"/assets/uploads/{final_filename}",
        "filename": final_filename,
        "sizeBytes": len(contents),
        "mimeType": file.content_type
    }


# ------------------------------------------------------------------------------
# LOCAL DEV STATIC ASSETS MOUNT
# ------------------------------------------------------------------------------
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if os.path.exists(os.path.join(REPO_ROOT, "pdf-tools.html")):
    app.mount("/", StaticFiles(directory=REPO_ROOT, html=True), name="site_root")



