import os
import shutil
import asyncio
import tempfile
import subprocess
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

router = APIRouter()

ALLOWED_EXTS = {".mp4", ".mov", ".webm", ".avi", ".mkv", ".m4v"}
MAX_UPLOAD_BYTES = 250 * 1024 * 1024  # 250 MB transient limit


def _cleanup_dir(path: str) -> None:
    try:
        shutil.rmtree(path, ignore_errors=True)
    except Exception:
        pass


def _run_native_ffmpeg(
    in_path: str,
    out_path: str,
    preset_key: str,
    crf: int,
    resolution: str,
    fps: str,
    out_format: str,
    audio_mode: str,
    force_reencode_audio: bool = False
) -> tuple[int, str]:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise RuntimeError("Native ffmpeg binary is not installed on server")

    crf_clamped = max(18, min(42, int(crf)))
    speed = "ultrafast" if preset_key == "small" else "veryfast"

    cmd = [ffmpeg_bin, "-y", "-i", in_path, "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn"]

    # Resolution cap (NEVER upscale, always even dimensions)
    if resolution and resolution != "original" and resolution.isdigit():
        target_h = int(resolution)
        cmd += ["-vf", f"scale=-2:'min({target_h},ih)':flags=fast_bilinear"]
    else:
        cmd += ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]

    if fps and fps != "original" and fps.isdigit():
        cmd += ["-r", fps]
    else:
        cmd += ["-fps_mode", "vfr"]

    is_webm = out_format in ("webm", "webm-vp9")
    if out_format == "webm":
        cmd += ["-c:v", "libvpx", "-crf", str(crf_clamped), "-b:v", "0", "-deadline", "realtime", "-cpu-used", "8"]
    elif out_format == "webm-vp9":
        cmd += ["-c:v", "libvpx-vp9", "-crf", str(crf_clamped), "-b:v", "0", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1"]
    else:
        cmd += ["-c:v", "libx264", "-preset", speed, "-crf", str(crf_clamped), "-pix_fmt", "yuv420p", "-movflags", "+faststart"]

    # Audio handling
    if audio_mode == "none":
        cmd += ["-an"]
    elif is_webm:
        br = "64k" if audio_mode == "aac-64" else ("96k" if audio_mode == "aac-96" else "128k")
        cmd += ["-c:a", "libopus", "-b:a", br]
    elif audio_mode == "keep" and not force_reencode_audio:
        cmd += ["-c:a", "copy"]
    else:
        br = "64k" if audio_mode == "aac-64" else ("96k" if audio_mode == "aac-96" else "128k")
        cmd += ["-c:a", "aac", "-b:a", br]

    cmd.append(out_path)
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    return proc.returncode, (proc.stderr or "")[-600:]


@router.post("/compress")
async def compress_video_native(
    file: UploadFile = File(...),
    preset: str = Form("recommended"),
    crf: int = Form(28),
    resolution: str = Form("original"),
    fps: str = Form("original"),
    format: str = Form("mp4"),
    audio: str = Form("keep")
):
    """
    Native C/AVX2 FFmpeg transient video compression endpoint for mobile/Safari fallback.
    Streams uploaded video to a temporary directory, compresses in seconds, streams the
    result back, and immediately deletes all temporary files (zero permanent storage).
    """
    ext = os.path.splitext(file.filename or "video.mp4")[1].lower()
    if ext not in ALLOWED_EXTS:
        ext = ".mp4"

    out_ext = ".webm" if format in ("webm", "webm-vp9") else ".mp4"
    out_mime = "video/webm" if out_ext == ".webm" else "video/mp4"
    base_name = os.path.splitext(os.path.basename(file.filename or "video"))[0]
    out_filename = f"{base_name}-compressed{out_ext}"

    tmpdir = tempfile.mkdtemp(prefix="pixnivo_vid_")
    in_path = os.path.join(tmpdir, f"input{ext}")
    out_path = os.path.join(tmpdir, f"output{out_ext}")

    try:
        # Stream upload to disk in 1 MB chunks to keep RAM flat
        total_written = 0
        with open(in_path, "wb") as f_out:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_written += len(chunk)
                if total_written > MAX_UPLOAD_BYTES:
                    _cleanup_dir(tmpdir)
                    raise HTTPException(status_code=413, detail="Video exceeds the 250 MB fast server limit.")
                f_out.write(chunk)

        if total_written == 0:
            _cleanup_dir(tmpdir)
            raise HTTPException(status_code=400, detail="Uploaded video file is empty.")

        rc, err_tail = await asyncio.to_thread(
            _run_native_ffmpeg, in_path, out_path, preset, crf, resolution, fps, format, audio, False
        )
        # Retry with AAC re-encode if stream-copy audio failed
        if rc != 0 and audio == "keep" and out_ext == ".mp4":
            rc, err_tail = await asyncio.to_thread(
                _run_native_ffmpeg, in_path, out_path, preset, crf, resolution, fps, format, audio, True
            )

        if rc != 0 or not os.path.isfile(out_path) or os.path.getsize(out_path) == 0:
            _cleanup_dir(tmpdir)
            raise HTTPException(status_code=400, detail=f"Native video compression failed: {err_tail}")

        # Remove input immediately before streaming output
        try:
            os.remove(in_path)
        except Exception:
            pass

        return FileResponse(
            path=out_path,
            media_type=out_mime,
            filename=out_filename,
            background=BackgroundTask(_cleanup_dir, tmpdir)
        )
    except HTTPException:
        raise
    except Exception as e:
        _cleanup_dir(tmpdir)
        raise HTTPException(status_code=500, detail=f"Video compression error: {e}")
