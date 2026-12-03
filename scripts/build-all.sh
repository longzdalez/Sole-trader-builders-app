#!/usr/bin/env bash
# Builds the app (all trades are inside the one app now: Settings -> Your trades).
# A single-trade app can still be built with: VITE_TRADE=<trade> npx vite build --outDir dist/<trade>
set -e
npx vite build
