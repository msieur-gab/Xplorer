#!/bin/sh
# Builds the Android app with the Android tools alone, no Gradle.
#   sh android/build.sh         out/xplorer.apk: opens the published app
#   sh android/build.sh test    out/xplorer-test.apk: a second app beside it, which opens this computer's copy (adb reverse tcp:8124 tcp:8124)
set -e
cd "$(dirname "$0")"; SDK="${ANDROID_HOME:-$HOME/android-sdk}"; T="$SDK/build-tools/34.0.0"; JAR="$SDK/platforms/android-34/android.jar"; KEY="$HOME/.android/debug.keystore"
[ -f "$KEY" ] || { echo "No key at $KEY"; exit 1; }
N=$(sed -n 's/.*RELEASE = \([0-9]*\).*/\1/p' ../js/release.js); ID=io.github.msieurgab.xplorer; NAME=xplorer; HOME_PAGE=https://msieur-gab.github.io/Xplorer/
TEST=false
rm -rf out/work; mkdir -p out/work/gen/xplorer/app out/work/classes out/work/dex; cp AndroidManifest.xml out/work/
if [ "$1" = test ]; then
  TEST=true; ID=$ID.test; NAME=xplorer-test; HOME_PAGE=http://localhost:8124/
  sed -i 's/android:label="Xplorer"/android:label="Xplorer test"/;s/usesCleartextTraffic="false"/usesCleartextTraffic="true"/' out/work/AndroidManifest.xml
fi
echo "package xplorer.app; class Home { static final String PAGE = \"$HOME_PAGE\"; static final boolean TEST = $TEST; }" > out/work/gen/xplorer/app/Home.java
"$T/aapt2" compile --dir res -o out/work/res.zip
"$T/aapt2" link -o out/work/raw.apk -I "$JAR" --manifest out/work/AndroidManifest.xml --rename-manifest-package "$ID" --custom-package xplorer.app --version-code "$N" --version-name "$N" --java out/work/gen out/work/res.zip
javac -Xlint:-options -Xlint:-deprecation -nowarn -source 11 -target 11 -classpath "$JAR" -d out/work/classes $(find src out/work/gen -name '*.java')
"$T/d8" --release --min-api 29 --lib "$JAR" --output out/work/dex $(find out/work/classes -name '*.class')
(cd out/work/dex && zip -q ../raw.apk classes.dex)
"$T/zipalign" -f 4 out/work/raw.apk out/work/aligned.apk
"$T/apksigner" sign --ks "$KEY" --ks-pass pass:android --key-pass pass:android --v4-signing-enabled false --out "out/$NAME.apk" out/work/aligned.apk
"$T/apksigner" verify "out/$NAME.apk"; rm -rf out/work; ls -l "out/$NAME.apk"
