#!/bin/bash
set -e
cd /var/www/html

PREV_REV=$(git rev-parse HEAD 2>/dev/null || echo "")
sudo git fetch
sudo git reset --hard origin/main
CURR_REV=$(git rev-parse HEAD 2>/dev/null || echo "")

# Locate active nginx vhost for pixnivo.app (search sites-available & sites-enabled & conf.d)
VHOST=$(sudo grep -rl "pixnivo.app" /etc/nginx/sites-enabled/ /etc/nginx/sites-available/ /etc/nginx/conf.d/ 2>/dev/null | head -n 1 || true)
echo "Detected Nginx vhost: $VHOST"

if [ -n "$VHOST" ] && ! sudo grep -q "location = /video-compressor" "$VHOST"; then
  sudo python3 - "$VHOST" <<'PY'
import sys
path = sys.argv[1]
txt = open(path, 'r', encoding='utf-8').read()
block = """
    # Enable SharedArrayBuffer / Multi-Core FFmpeg.wasm ONLY on /video-compressor
    location = /video-compressor {
        add_header Cross-Origin-Opener-Policy "same-origin" always;
        add_header Cross-Origin-Embedder-Policy "credentialless" always;
        try_files /video-compressor.html =404;
    }

    location ^~ /assets/vendor/ffmpeg {
        add_header Cross-Origin-Resource-Policy "same-origin" always;
        add_header Cross-Origin-Embedder-Policy "credentialless" always;
        expires 30d;
        add_header Cache-Control "public, max-age=2592000" always;
    }
"""
if "location / {" in txt:
    txt = txt.replace("location / {", block + "\n    location / {", 1)
    open(path, 'w', encoding='utf-8').write(txt)
    print("Added scoped COOP/COEP headers for /video-compressor in", path)
else:
    print("WARNING: Could not find 'location / {' in", path)
PY
fi

sudo nginx -t
sudo systemctl reload nginx
echo "Nginx reloaded cleanly!"

if [ -n "$PREV_REV" ] && [ -n "$CURR_REV" ] && [ "$PREV_REV" != "$CURR_REV" ]; then
  python3 scripts/submit_indexnow.py --diff "$PREV_REV" "$CURR_REV" || true
fi
