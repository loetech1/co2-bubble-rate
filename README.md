<p align="center">
  <img src="docs/images/header.svg" width="100%" alt="CO₂ Bubble Rate • Android aquarium bubble counter">
</p>

<p align="center">
  <strong><a href="https://github.com/loetech1/co2-bubble-rate/raw/refs/heads/main/downloads/co2-bubble-rate-0.6.0-debug.apk">Download v0.6.0 debug APK</a></strong> &nbsp; · &nbsp;
  <a href="docs/apk-verification-v0.6.0.md">Verify the APK</a> &nbsp; · &nbsp;
  <a href="#first-reading">First reading</a> &nbsp; · &nbsp;
  <a href="docs/measurement.md">Calibration &amp; tests</a> &nbsp; · &nbsp;
  <a href="#build-from-source">Build from source</a>
</p>

Point your Android phone at the CO₂ bubble counter on a planted aquarium. Draw a small box above the outlet and watch each release appear on the graph. The app estimates **bubbles per second and per minute** over the last five seconds.

<p align="center">
  <img src="docs/images/ready.png" width="31%" alt="Start screen with a bubble stream in the viewfinder">
  &nbsp;
  <img src="docs/images/video.png" width="31%" alt="Video replay with a small box above the outlet, peak markers and an amber optical estimate">
  &nbsp;
  <img src="docs/images/settings.png" width="31%" alt="Detection box, repeat suppression and visual cue settings">
</p>

<p align="center"><sub>Start screen · Local video replay · Detection settings<br>Captured from the v0.6.0 interface in desktop Chrome at a phone-sized viewport.</sub></p>

## Before installing

This is a **debug build for testing**. The [verification report](docs/apk-verification-v0.6.0.md) links the exact source commit, lists file hashes and explains how to repeat the comparison. On the original build machine, a clean build with the original key matched the APK byte for byte. With a fresh key, only the signing block changed.

[Reviewing with AI? Start with this prompt.](docs/apk-verification-v0.6.0.md#prompt-for-an-ai-reviewer) A source review alone cannot confirm what is in a downloaded APK.

## First reading

1. Install the [debug APK](downloads/co2-bubble-rate-0.6.0-debug.apk) on Android 8.0 or newer. Use a recent Android System WebView. [Verify the SHA-256 checksum](downloads/co2-bubble-rate-0.6.0-debug.apk.sha256).
2. Choose **Start camera** and allow camera access, or open a local clip with **Video**.
3. Rest the phone on a support. Tap to move the box or drag to resize it. Frame a single stream just above the outlet, away from glare and the water surface.
4. Let **Auto** settle. Look for one mint dot per release. Choose **Lock** to hold the trigger and graph scale while you check the count.

**Tap check** lets you count alongside the camera. Tap once per bubble for at least five seconds. A result of **+3** means three more camera peaks than taps in the same window. Your taps never change the detector.

## Reading the graph

| Indicator | Meaning |
| --- | --- |
| Mint dot | A peak counted when the light level fell after a rise |
| Amber dashed line | Current trigger level |
| Hollow amber circle | A close peak skipped by repeat filtering |
| Blue tick | Your tap during a manual check |
| Amber ≈ | An optical peak rate with a warning about timing or resolution |
| Dashes | Collecting data, no recent peaks or a rate outside the display range |

The app targets **50–400 drops/min**. One drop means one visible gas release. The camera can miss short flashes or count reflections twice. At 400/min a 30 fps camera sees only 4.5 frames per cycle. [See measured results and known limitations](docs/measurement.md) before relying on a reading.

## Privacy

Frames are analysed on the phone. The app requests only camera permission, has no Internet permission and does not save camera recordings. The Android picker grants access to the video you choose.

## Build from source

Use JDK 17, Gradle 8.9, Android SDK Platform 35 and Build Tools 35.0.0. The project uses Android Gradle Plugin 8.7.3. Set `ANDROID_HOME` for your SDK or point `sdk.dir` in a local `local.properties` file to it. Use an installed Gradle executable.

```sh
gradle :app:assembleDebug :app:lintDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. For an already populated dependency cache, add `--offline`. With an authorised device and ADB available, install your build using `adb install -r app/build/outputs/apk/debug/app-debug.apk`. A local debug key may differ from the one used for the downloadable build.

The [Android activity](app/src/main/java/au/local/bubblerate/MainActivity.java) handles permissions and the local WebView. The [detector](app/src/main/assets/detector.js) is shared by the app and the tests. Run all detector checks with Node.js 22 or newer, with no npm packages required.

```sh
node tools/test.cjs
```

If you report a problem, include the phone model, analysed fps, selected cue and what you saw on the graph. Avoid posting personal recordings or location metadata.
