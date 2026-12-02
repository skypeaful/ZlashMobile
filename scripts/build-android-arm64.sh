#!/usr/bin/env bash
set -euo pipefail

npm install
npm run build
if [ ! -d android ]; then
  npx cap add android
fi
node scripts/apply-arm64.mjs
npx cap sync android
cd android
./gradlew assembleDebug
