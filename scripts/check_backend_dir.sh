#!/bin/bash
set -e
systemctl cat ocr-app.service || true
echo "---"
systemctl cat pixnivo-ocr.service || true
