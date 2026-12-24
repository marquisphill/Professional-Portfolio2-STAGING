#!/bin/sh
# Rebuilds the zip visitors can download. Run after changing anything in this folder.
cd "$(dirname "$0")" && rm -f moon-scale-app.zip && zip -q -X -r moon-scale-app.zip . -x '.*' moon-scale-app.zip
