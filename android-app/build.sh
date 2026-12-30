#!/bin/bash
set -e
cd "$(dirname "$0")"
TOOLS=$HOME/workspace/tools/android
export JAVA_HOME=$TOOLS/jdk-17.0.21.1+2
export PATH=$JAVA_HOME/bin:$PATH
BT=$TOOLS/android-14
JAR=$TOOLS/android-34/android.jar
rm -rf build && mkdir -p build/classes build/dex
$BT/aapt2 compile --dir res -o build/res.zip
$BT/aapt2 link -o build/unsigned.apk -I $JAR --manifest AndroidManifest.xml -A assets build/res.zip --min-sdk-version 24 --target-sdk-version 34 --version-code 1 --version-name 0.1
javac -source 17 -target 17 -cp $JAR -d build/classes src/com/mars/survival/MainActivity.java
$BT/d8 --lib $JAR --output build/dex build/classes/com/mars/survival/MainActivity.class
cd build && (cd dex && zip -q ../unsigned.apk classes.dex) && cd ..
$BT/zipalign -f 4 build/unsigned.apk build/aligned.apk
if [ ! -f debug.keystore ]; then keytool -genkeypair -keystore debug.keystore -storepass android -keypass android -alias mars -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Mars Survival,O=Global Tech Talent,C=PK" >/dev/null 2>&1; fi
$BT/apksigner sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android --out Mars-Survival-v0.1.apk build/aligned.apk
$BT/apksigner verify --print-certs Mars-Survival-v0.1.apk | head -3
$BT/aapt2 dump badging Mars-Survival-v0.1.apk | head -5
ls -lh Mars-Survival-v0.1.apk
