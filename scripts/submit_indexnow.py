#!/usr/bin/env python3
"""
PIXNIVO Production IndexNow Delta & Bulk Submission Engine (Python 3 Stdlib)
Zero external dependencies — runs natively on Azure Linux VM (Python 3.12)
during scripts/deploy_ui.sh so every deploy automatically notifies IndexNow
for added, updated, or deleted canonical public URLs.
"""

import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = os.environ.get("INDEXNOW_HOST", "pixnivo.app").strip()
KEY = os.environ.get("INDEXNOW_KEY", "33d9aefc84cb4604ad787344bb51a396").strip()
ENDPOINT = os.environ.get("INDEXNOW_ENDPOINT", "https://api.indexnow.org/indexnow").strip()
KEY_LOCATION = f"https://{HOST}/{KEY}.txt"
MAX_BATCH_SIZE = 10000

DISALLOWED_PREFIXES = (
    "/admin", "/api/", "/post", "/scripts/", "/tests/",
    "/backend/", "/content/", "/assets/", "/draft", "/preview", "/tmp/", "/404"
)
DISALLOWED_EXACT = {
    "/admin", "/admin.html", "/post", "/post.html",
    "/404.html", "/barcode-tools.html", "/index.html"
}


def repo_path_to_canonical_url(rel_path: str):
    if not rel_path:
        return None
    norm = rel_path.replace("\\", "/").lstrip("./")
    if not norm.endswith(".html"):
        return None
    if "/" in norm:
        if norm == "guides/index.html":
            return f"https://{HOST}/guides/"
        m = re.match(r"^guides/([a-z0-9-]+)/index\.html$", norm)
        if m:
            return f"https://{HOST}/guides/{m.group(1)}/"
        return None
    if norm == "index.html":
        return f"https://{HOST}/"
    route = "/" + norm[:-5]
    if route in DISALLOWED_EXACT or ("/" + norm) in DISALLOWED_EXACT:
        return None
    return f"https://{HOST}{route}"


def has_noindex(canonical_url: str) -> bool:
    p = urllib.parse.urlparse(canonical_url).path
    if p == "/":
        fp = ROOT / "index.html"
    elif p.endswith("/"):
        fp = ROOT / p.lstrip("/") / "index.html"
    else:
        fp = ROOT / (p.lstrip("/") + ".html")
    if not fp.is_file():
        return False
    try:
        head = fp.read_text(encoding="utf-8", errors="ignore")[:6000]
        return bool(
            re.search(r'<meta\s+[^>]*name=["\']robots["\'][^>]*content=["\'][^"\']*noindex', head, re.I)
            or re.search(r'<meta\s+[^>]*content=["\'][^"\']*noindex[^"\']*["\'][^>]*name=["\']robots["\']', head, re.I)
        )
    except Exception:
        return False


def filter_eligible(raw_urls, deleted_set=None):
    deleted_set = deleted_set or set()
    accepted, seen = [], set()
    for raw in raw_urls:
        u = (raw or "").strip()
        if not u:
            continue
        parsed = urllib.parse.urlparse(u)
        if parsed.scheme != "https" or parsed.netloc.lower() != HOST.lower():
            continue
        if parsed.query or parsed.fragment:
            continue
        pathname = parsed.path or "/"
        if pathname.endswith(".html"):
            continue
        if pathname in DISALLOWED_EXACT or any(pathname == pref or pathname.startswith(pref) for pref in DISALLOWED_PREFIXES):
            continue
        canon = f"https://{HOST}{pathname}"
        if canon in seen:
            continue
        if canon not in deleted_set and has_noindex(canon):
            continue
        seen.add(canon)
        accepted.append(canon)
    return accepted


def detect_git_delta(prev_ref: str, curr_ref: str = "HEAD"):
    out = subprocess.check_output(
        ["git", "diff", "--name-status", prev_ref, curr_ref],
        cwd=str(ROOT),
        text=True,
    )
    added, modified, deleted = [], [], []
    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = re.split(r"\t+", line)
        status = parts[0]
        if status.startswith("R") and len(parts) >= 3:
            old_u = repo_path_to_canonical_url(parts[1])
            new_u = repo_path_to_canonical_url(parts[2])
            if old_u:
                deleted.append(old_u)
            if new_u:
                added.append(new_u)
            continue
        if len(parts) < 2:
            continue
        u = repo_path_to_canonical_url(parts[1])
        if not u:
            continue
        if status == "A":
            added.append(u)
        elif status == "M":
            modified.append(u)
        elif status == "D":
            deleted.append(u)
    del_set = set(deleted)
    eligible = filter_eligible(added + modified + deleted, del_set)
    return added, modified, deleted, eligible


def verify_key_file() -> bool:
    req = urllib.request.Request(KEY_LOCATION, method="GET")
    with urllib.request.urlopen(req, timeout=15) as resp:
        body = resp.read().decode("utf-8", errors="ignore").strip()
        return resp.status == 200 and body == KEY


def submit_urls(urls, dry_run=False) -> bool:
    if not urls:
        print("[IndexNow] No eligible canonical URLs to submit. Skipping API call.")
        return True
    if not dry_run:
        try:
            if not verify_key_file():
                print(f"[IndexNow] ERROR: Key file verification failed at {KEY_LOCATION}", file=sys.stderr)
                return False
        except Exception as exc:
            print(f"[IndexNow] ERROR: Could not verify key file: {exc}", file=sys.stderr)
            return False

    all_ok = True
    for i in range(0, len(urls), MAX_BATCH_SIZE):
        chunk = urls[i : i + MAX_BATCH_SIZE]
        payload = {
            "host": HOST,
            "key": KEY,
            "keyLocation": KEY_LOCATION,
            "urlList": chunk,
        }
        if dry_run:
            print(f"[IndexNow] DRY RUN — would submit {len(chunk)} URL(s) to {ENDPOINT}")
            continue

        data = json.dumps(payload).encode("utf-8")
        batch_ok = False
        for attempt in range(1, 4):
            req = urllib.request.Request(
                ENDPOINT,
                data=data,
                headers={"Content-Type": "application/json; charset=utf-8"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=20) as resp:
                    status = resp.status
                    body = resp.read().decode("utf-8", errors="ignore").strip()
                    if status in (200, 202):
                        print(f"[IndexNow] Batch {i // MAX_BATCH_SIZE + 1}: HTTP {status} ({len(chunk)} URLs accepted on attempt {attempt})")
                        batch_ok = True
                        break
                    print(f"[IndexNow] Batch error HTTP {status}: {body}", file=sys.stderr)
            except urllib.error.HTTPError as he:
                body = he.read().decode("utf-8", errors="ignore").strip()
                if he.code in (400, 403, 422):
                    print(f"[IndexNow] Non-retryable HTTP {he.code}: {body}", file=sys.stderr)
                    break
                print(f"[IndexNow] Retryable HTTP {he.code} (attempt {attempt}/3): {body}", file=sys.stderr)
            except Exception as exc:
                print(f"[IndexNow] Network error (attempt {attempt}/3): {exc}", file=sys.stderr)
            if attempt < 3:
                time.sleep(1.2 * attempt)
        if not batch_ok:
            all_ok = False
    return all_ok


def main():
    args = sys.argv[1:]
    dry_run = "--dry-run" in args
    args = [a for a in args if a != "--dry-run"]

    if not args:
        print("Usage: submit_indexnow.py --diff <prevRef> [currRef] | --urls <u1...> | --bulk-sitemap | --verify-key")
        return

    if args[0] == "--verify-key":
        ok = verify_key_file()
        print(f"[IndexNow] Key Verification ({KEY_LOCATION}): ok={ok}")
        sys.exit(0 if ok else 1)

    if args[0] == "--diff" and len(args) >= 2:
        prev_ref = args[1]
        curr_ref = args[2] if len(args) >= 3 else "HEAD"
        added, modified, deleted, eligible = detect_git_delta(prev_ref, curr_ref)
        print(f"[IndexNow] Git delta ({prev_ref}..{curr_ref}): +{len(added)} new, ~{len(modified)} updated, -{len(deleted)} deleted -> {len(eligible)} eligible URL(s).")
        ok = submit_urls(eligible, dry_run=dry_run)
        sys.exit(0 if ok else 1)

    if args[0] == "--urls" and len(args) >= 2:
        eligible = filter_eligible(args[1:])
        ok = submit_urls(eligible, dry_run=dry_run)
        sys.exit(0 if ok else 1)

    if args[0] == "--bulk-sitemap":
        xml = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
        raw = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml, re.I)
        eligible = filter_eligible(raw)
        print(f"[IndexNow] Bulk sitemap: {len(eligible)} eligible URL(s).")
        ok = submit_urls(eligible, dry_run=dry_run)
        sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
