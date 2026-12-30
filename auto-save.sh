#!/usr/bin/env bash
# چھوٹی تبدیلی خودکار محفوظ کرو: ./auto-save.sh "تفصیل"
set -e
cd "$(dirname "$0")"
msg="${1:-auto-save small change}"
if [ -z "$(git status --porcelain)" ]; then
  echo "کوئی تبدیلی نہیں، commit نہیں بنا۔"
  exit 0
fi
git add -A
git commit -m "$msg"
echo "محفوظ ہو گیا: $msg"
git log --oneline -3
