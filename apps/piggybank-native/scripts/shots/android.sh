#!/bin/bash
# Pictures of the sample build on a running Android emulator: android.sh <app.apk> <folder>. The window is resized to a phone, a
# folding phone open and a tablet, so one emulator shows all three. Fails when the app stops.
set -euo pipefail
APK=$1; OUT=$2; HERE=$(cd "$(dirname "$0")" && pwd); PKG=cards.piggybank.app; mkdir -p "$OUT"; BAD=0
adb install -r "$APK"
adb shell settings put global window_animation_scale 0
shape() { adb shell wm size "$2"; adb shell wm density "$3"; sleep 3
  while read -r NAME LINK; do
    adb shell am start -W -a android.intent.action.VIEW -d "piggybank://$LINK" "$PKG" < /dev/null > /dev/null; sleep 4
    adb exec-out screencap -p < /dev/null > "$OUT/$1-$NAME.png"
    if ! adb shell pidof "$PKG" < /dev/null > /dev/null; then echo "::error::the app was not running at $1-$NAME"; BAD=1; fi
  done < <(node -e 'for (const s of JSON.parse(require("fs").readFileSync(process.argv[1])).slice(0, 12)) console.log(s.name, s.path)' "$HERE/screens.json"); }
adb shell am start -W -n "$PKG/.MainActivity"; sleep 15
shape phone 1080x2400 420
shape folding-open 2208x1840 420
shape tablet 2560x1600 320
adb shell wm size reset; adb shell wm density reset
adb logcat -d -b crash | tail -40
exit $BAD
