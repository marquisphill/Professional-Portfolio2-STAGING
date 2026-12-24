#!/bin/sh
# Run after changing anything in this folder. It does two things:
# 1. Stamps every script and style link with a version made from their contents, so a browser never mixes old and new files.
# 2. Rebuilds the zip visitors can download.
set -e
cd "$(dirname "$0")"
FILES="index.html app.js player.js render.js engine/geometry.mjs engine/object-format.mjs engine/plan.mjs"
sed -i -E "s/\?v=[0-9a-f]{8}//g" $FILES
V=$(cat $FILES style.css | sha256sum | cut -c1-8)
sed -i -E "s/(href=\"style\.css|src=\"app\.js)\"/\1?v=$V\"/" index.html
sed -i -E "s/^(import .* from '\.[^']*\.m?js)'/\1?v=$V'/" app.js player.js render.js engine/*.mjs
rm -f moon-scale-app.zip && zip -q -X -r moon-scale-app.zip . -x '.*' moon-scale-app.zip
