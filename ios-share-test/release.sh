#!/bin/zsh
# Builds Recipe Box for iPhone and uploads it to TestFlight.
# Usage: ./release.sh <Apple Developer Team ID>
# Needs: the paid Apple Developer account signed in to Xcode (Settings > Accounts),
# and the app created once in App Store Connect with bundle ID com.tsegadinka.recipebox.
# TestFlight builds stop working after 90 days, so run this again before then.
set -euo pipefail
TEAM="${1:?Give the Apple Developer Team ID, e.g. ./release.sh AB12CD34EF}"
cd "$(dirname "$0")"
BUILD_NUMBER="$(date +%Y%m%d%H%M)"   # every upload needs a higher number than the last
ARCHIVE="build/RecipeBox.xcarchive"
OPTIONS="build/ExportOptions.plist"
mkdir -p build
cat > "$OPTIONS" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key><string>app-store-connect</string>
	<key>destination</key><string>upload</string>
	<key>signingStyle</key><string>automatic</string>
	<key>teamID</key><string>$TEAM</string>
</dict>
</plist>
PLIST
xcodebuild -project RecipeShareTest.xcodeproj -scheme RecipeShareTest -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
  DEVELOPMENT_TEAM="$TEAM" CURRENT_PROJECT_VERSION="$BUILD_NUMBER" \
  -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportOptionsPlist "$OPTIONS" \
  -exportPath build/export -allowProvisioningUpdates
echo "Uploaded build $BUILD_NUMBER. It shows in App Store Connect > TestFlight after a few minutes."
