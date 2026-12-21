#!/bin/bash
set -e
cd /var/www/html

PREV_REV=$(git rev-parse HEAD 2>/dev/null || echo "")
sudo git fetch
sudo git reset --hard origin/main
CURR_REV=$(git rev-parse HEAD 2>/dev/null || echo "")

# 1. Enable high-efficiency gzip compression for CSS, JS, JSON, SVG, XML, fonts
sudo tee /etc/nginx/conf.d/pixnivo-perf.conf > /dev/null <<'EOF'
gzip on;
gzip_vary on;
gzip_proxied any;
gzip_comp_level 6;
gzip_min_length 256;
gzip_types
    text/plain
    text/css
    text/xml
    text/javascript
    application/javascript
    application/x-javascript
    application/json
    application/xml
    application/rss+xml
    image/svg+xml
    font/ttf
    font/otf
    application/vnd.ms-fontobject;
EOF

# 2. Add 301 redirect /exif-viewer-remover -> /exif-metadata-viewer-remover in site vhost if not present
VHOST=$(grep -rl "pixnivo.app" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null | head -n 1 || true)
echo "Detected Nginx vhost: $VHOST"
if [ -n "$VHOST" ] && ! grep -q "location = /exif-viewer-remover" "$VHOST"; then
  sudo python3 - "$VHOST" <<'PY'
import sys
path = sys.argv[1]
txt = open(path, 'r', encoding='utf-8').read()
rule = "\n    location = /exif-viewer-remover {\n        return 301 https://pixnivo.app/exif-metadata-viewer-remover;\n    }\n"
if "location / {" in txt:
    txt = txt.replace("location / {", rule + "\n    location / {", 1)
    open(path, 'w', encoding='utf-8').write(txt)
    print("Added /exif-viewer-remover 301 redirect to", path)
PY
fi

# 3. Validate Nginx syntax before reloading
sudo nginx -t
sudo systemctl reload nginx
echo "Nginx reloaded cleanly!"

if [ -n "$PREV_REV" ] && [ -n "$CURR_REV" ] && [ "$PREV_REV" != "$CURR_REV" ]; then
  python3 scripts/submit_indexnow.py --diff "$PREV_REV" "$CURR_REV" || true
fi
