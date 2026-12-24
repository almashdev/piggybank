#!/bin/bash
# Builds the web render of the app from a copy. The app folder is never changed. Usage: build.sh <work folder>
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); APP=$(cd "$HERE/../.." && pwd); W=${1:?work folder}/web
mkdir -p "$W"; find "$W" -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
tar -C "$APP" --exclude=./node_modules --exclude=./.expo --exclude=./ios --exclude=./android --exclude=./scripts --exclude=./store -cf - . | tar -C "$W" -xf -
cp "$HERE/metro.config.js" "$W/metro.config.js"; cp -r "$HERE/stubs" "$W/render-stubs"
if [ ! -d "$W/node_modules/react-native-web" ]; then
  [ -d "$W/node_modules" ] || cp -al "$APP/node_modules" "$W/node_modules"
  (cd "$W" && npm i --no-save --no-audit --no-fund --legacy-peer-deps react-native-web@0.21.4 react-dom@19.3.0)
fi
cd "$W"
node -e "
const fs=require('fs'),j=JSON.parse(fs.readFileSync('app.json'));
j.expo.extra.apiBase='/api/m/v1';j.expo.web={bundler:'metro',output:'single'};j.expo.plugins=[];delete j.expo.ios.googleServicesFile;delete j.expo.android.googleServicesFile;
if(process.env.RENDER_FLAGS)Object.assign(j.expo.extra.flags,JSON.parse(process.env.RENDER_FLAGS));
fs.writeFileSync('app.json',JSON.stringify(j));
// a phone's own title bar keeps its buttons off the edge; the web one does not
fs.writeFileSync('src/nav.tsx',fs.readFileSync('src/nav.tsx','utf8').replace('headerRight: right','headerRight: () => { const V = require(\'react-native\').View, R = right as any; return <V style={{ paddingRight: 12 }}><R /></V>; }'));
fs.appendFileSync('index.ts','\nimport { navRef as __n, screenNames as __s, openIn as __o } from \'./src/nav\';\nimport { frameOf as __f } from \'./src/ui/frame\';\n(globalThis as any).__app = { nav: __n, names: __s, open: __o, frame: __f };\n');"
CI=1 npx expo export --platform web --clear --output-dir "$W/../dist"
