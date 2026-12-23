#!/bin/bash
set -e
cd /var/www/html

sudo git fetch
sudo git reset --hard origin/main

# 1. Install native ffmpeg if missing
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Installing native ffmpeg..."
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg
fi
echo "Native ffmpeg: $(ffmpeg -version | head -n 1)"

# 2. Sync backend/video and backend/main.py into live /opt/pixnivo-backend
sudo mkdir -p /opt/pixnivo-backend/video
sudo cp -r /var/www/html/backend/video/* /opt/pixnivo-backend/video/
sudo cp /var/www/html/backend/main.py /opt/pixnivo-backend/main.py

# 3. Allow 260M video uploads + 240s proxy timeout on /api/v1/video in nginx
VHOST="/etc/nginx/sites-available/default"
if [ -f "$VHOST" ] && ! sudo grep -q "location ^~ /api/v1/video" "$VHOST"; then
  sudo python3 - "$VHOST" <<'PY'
import sys
path = sys.argv[1]
txt = open(path, 'r', encoding='utf-8').read()
block = """
    location ^~ /api/v1/video {
        client_max_body_size 260M;
        proxy_pass http://127.0.0.1:8001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 240s;
        proxy_send_timeout 240s;
    }
"""
if "location /api/" in txt:
    txt = txt.replace("location /api/", block + "\n    location /api/", 1)
    open(path, 'w', encoding='utf-8').write(txt)
    print("Added /api/v1/video 260M proxy block to", path)
elif "location / {" in txt:
    txt = txt.replace("location / {", block + "\n    location / {", 1)
    open(path, 'w', encoding='utf-8').write(txt)
    print("Added /api/v1/video 260M proxy block to", path)
PY
fi

sudo nginx -t
sudo systemctl restart pixnivo-ocr.service
sleep 2
systemctl is-active pixnivo-ocr.service
sudo systemctl reload nginx
echo "Native Video Compressor backend + mobile WebCodecs UI deployed cleanly!"
