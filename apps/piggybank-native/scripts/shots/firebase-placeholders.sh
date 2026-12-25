#!/bin/bash
# Stand-ins for the two Firebase files, for a build that is never signed or sent to a store. No real key is in them: Firebase only checks their shape when the app starts.
cd "$(dirname "$0")/../.."
cat > google-services.json <<'JSON'
{"project_info":{"project_number":"000000000000","project_id":"dummy","storage_bucket":"dummy.appspot.com"},"client":[{"client_info":{"mobilesdk_app_id":"1:000000000000:android:0000000000000000","android_client_info":{"package_name":"cards.piggybank.app"}},"api_key":[{"current_key":"A00000000000000000000000000000000000000"}]}],"configuration_version":"1"}
JSON
cat > GoogleService-Info.plist <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>API_KEY</key><string>A00000000000000000000000000000000000000</string>
<key>GCM_SENDER_ID</key><string>000000000000</string>
<key>BUNDLE_ID</key><string>cards.piggybank.app</string>
<key>PROJECT_ID</key><string>dummy</string>
<key>GOOGLE_APP_ID</key><string>1:000000000000:ios:0000000000000000</string>
</dict></plist>
PLIST
