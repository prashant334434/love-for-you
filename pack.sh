#!/bin/sh
# Builds ~/love-photo-netlify and its .zip, ready to drop on app.netlify.com/drop
set -e
cd "$(dirname "$0")"; out=../love-photo-netlify
mkdir -p "$out/until-you"
cp index.html legal.html style.css *.js "$out/"
cp ../until-you/index.html ../until-you/style.css ../until-you/*.js "$out/until-you/"
sed -i '' 's#\.\./until-you/index\.html#until-you/#' "$out/index.html"
sed -i '' 's#href="\./" id="brand"#href="../" id="brand"#' "$out/until-you/index.html"
rm -f "$out.zip"; cd "$out"; zip -qr -X "$out.zip" . -x '.*'
