#!/bin/bash
# Runs ON the server: syncs /var/www/html to origin/main, restarts nginx,
# and automatically notifies IndexNow of newly added, updated, or deleted public URLs.
set -e
cd /var/www/html

PREV_REV=$(git rev-parse HEAD 2>/dev/null || echo "")

sudo git fetch
sudo git reset --hard origin/main

CURR_REV=$(git rev-parse HEAD 2>/dev/null || echo "")

sudo bash -c 'if ! grep -q "client_max_body_size 50M;" /etc/nginx/nginx.conf; then sed -i "/http {/a \\    client_max_body_size 50M;" /etc/nginx/nginx.conf; fi'
sudo systemctl restart nginx

# Automatically notify IndexNow for changed/new/deleted canonical URLs only (non-fatal)
if [ -n "$PREV_REV" ] && [ -n "$CURR_REV" ] && [ "$PREV_REV" != "$CURR_REV" ]; then
  if command -v node >/dev/null 2>&1; then
    node scripts/submit_indexnow.js --diff "$PREV_REV" "$CURR_REV" || echo "[IndexNow] Non-fatal submission notice"
  elif command -v python3 >/dev/null 2>&1; then
    python3 scripts/submit_indexnow.py --diff "$PREV_REV" "$CURR_REV" || echo "[IndexNow] Non-fatal submission notice"
  fi
fi
