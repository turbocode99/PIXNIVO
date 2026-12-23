#!/bin/bash
set -e
cd /var/www/html

PREV_REV=$(git rev-parse HEAD 2>/dev/null || echo "")
sudo git fetch
sudo git reset --hard origin/main
CURR_REV=$(git rev-parse HEAD 2>/dev/null || echo "")

VHOST="/etc/nginx/sites-available/default"
if [ -f "$VHOST" ] && ! sudo grep -q "location = /video-trimmer" "$VHOST"; then
  sudo python3 - "$VHOST" <<'PY'
import sys
path = sys.argv[1]
txt = open(path, 'r', encoding='utf-8').read()
block = """
    # Enable SharedArrayBuffer / Multi-Core FFmpeg.wasm on /video-trimmer
    location = /video-trimmer {
        add_header Cross-Origin-Opener-Policy "same-origin" always;
        add_header Cross-Origin-Embedder-Policy "credentialless" always;
        try_files /video-trimmer.html =404;
    }
"""
if "location = /video-compressor" in txt:
    txt = txt.replace("location = /video-compressor", block.strip() + "\n\n    location = /video-compressor", 1)
    open(path, 'w', encoding='utf-8').write(txt)
    print("Added scoped COOP/COEP headers for /video-trimmer in", path)
elif "location / {" in txt:
    txt = txt.replace("location / {", block + "\n    location / {", 1)
    open(path, 'w', encoding='utf-8').write(txt)
    print("Added scoped COOP/COEP headers for /video-trimmer in", path)
PY
fi

sudo nginx -t
sudo systemctl reload nginx
echo "Nginx reloaded cleanly for /video-trimmer!"

if [ -n "$PREV_REV" ] && [ -n "$CURR_REV" ] && [ "$PREV_REV" != "$CURR_REV" ]; then
  python3 scripts/submit_indexnow.py --diff "$PREV_REV" "$CURR_REV" || true
fi
