#!/bin/sh
# Bundle one film's 3D shots from the site's own game code. Run from social/: sh build.sh pick-a-color
[ -e models ] || ln -s ../public/models models
npx esbuild "$1/shots.ts" --bundle --format=esm --outfile="$1/lib/stage.js" --log-level=error
