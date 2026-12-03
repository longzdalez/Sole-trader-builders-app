#!/usr/bin/env bash
# Builds the builders app at dist/ and every trade app into its own folder, dist/<trade>/.
# Each trade app is the same code with its own trade pack (src/trades.js).
set -e
npx vite build
for t in electrician plumber roofer bricklayer plasterer carpenter decorator tiler landscaper; do
  VITE_TRADE=$t npx vite build --outDir dist/$t --emptyOutDir
done
