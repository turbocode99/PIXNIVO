#!/bin/bash
set -e
sudo rm -f /etc/nginx/conf.d/pixnivo-perf.conf

# Add gzip_types / gzip_comp_level / gzip_min_length into conf.d WITHOUT duplicating "gzip on;"
sudo tee /etc/nginx/conf.d/pixnivo-perf.conf > /dev/null <<'EOF'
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

# Find active vhost containing server_name or /var/www/html
VHOST=$(grep -rl "/var/www/html" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null | head -n 1 || true)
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

sudo nginx -t
sudo systemctl reload nginx
echo "Nginx reloaded cleanly with full gzip + /exif-viewer-remover 301!"
