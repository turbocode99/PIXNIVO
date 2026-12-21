#!/bin/bash
set -e
cd /var/www/html
sudo git fetch
sudo git reset --hard origin/main

# Sync updated PDF router & services into live /opt/pixnivo-backend
sudo cp -r /var/www/html/backend/pdf/* /opt/pixnivo-backend/pdf/
sudo systemctl restart pixnivo-ocr.service
sleep 2
systemctl is-active pixnivo-ocr.service
echo "Synced /opt/pixnivo-backend/pdf/ successfully!"
