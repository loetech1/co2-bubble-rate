# CO₂ Bubble Rate v0.6.0 · APK verification

**The published APK was reproduced byte for byte on the original build machine.** A separate clean build with a different debug key matched all 11 packaged files. Every changed byte fell inside the Android signing block.

[Source at commit `247686bc9c57`](https://github.com/loetech1/co2-bubble-rate/tree/247686bc9c57db2563b73c1a7f614d41f6756448) · [APK at the same commit](https://github.com/loetech1/co2-bubble-rate/blob/247686bc9c57db2563b73c1a7f614d41f6756448/downloads/co2-bubble-rate-0.6.0-debug.apk)

| Check | Result |
| --- | --- |
| Published file | `co2-bubble-rate-0.6.0-debug.apk` · 34,932 bytes |
| Published SHA-256 | `3f07d9c63de49b9b4f25f49c4a648fef039f29e87ccd8a16f34c0e88820bdd58` |
| Same-key rebuild SHA-256 | `3f07d9c63de49b9b4f25f49c4a648fef039f29e87ccd8a16f34c0e88820bdd58` |
| Fresh-key rebuild SHA-256 | `01295b6e3ad6e8c6444a822a187f5ada58d617d05c04a18e06f6cc37e824a3b9` |
| Published signing certificate SHA-256 | `8d17b930d9f05fb99cf56a1a0a16efb36ab311f8ef08159230990ceec2e7e236` |
| Android signature verification | APK Signature Scheme v2 passed on all three files |

## What a reviewer can check without Android Studio

- **Source only.** Review the [Android activity](https://github.com/loetech1/co2-bubble-rate/blob/247686bc9c57db2563b73c1a7f614d41f6756448/app/src/main/java/au/local/bubblerate/MainActivity.java), [manifest](https://github.com/loetech1/co2-bubble-rate/blob/247686bc9c57db2563b73c1a7f614d41f6756448/app/src/main/AndroidManifest.xml), [bundled interface and detector](https://github.com/loetech1/co2-bubble-rate/tree/247686bc9c57db2563b73c1a7f614d41f6756448/app/src/main/assets/) and [build configuration](https://github.com/loetech1/co2-bubble-rate/blob/247686bc9c57db2563b73c1a7f614d41f6756448/app/build.gradle) at the pinned commit. Look for camera and file access, network requests, stored data and build steps. Reading source alone cannot verify a downloaded binary.
- **With the APK.** Hash the actual file and compare it with the published SHA-256 above. Open it as a ZIP without installing it. The four files under `assets/` can be compared directly with the repository's `app/src/main/assets/`. The compiled Android code lives in both `classes.dex` and `classes2.dex`. Matching the assets alone leaves that code unchecked.
- **With build tools.** An independent rebuild can test whether the reviewed source produces the packaged code. Android Studio is optional. The steps below use the command line.

### Prompt for an AI reviewer

> Review CO₂ Bubble Rate v0.6.0 at [commit 247686bc9c57](https://github.com/loetech1/co2-bubble-rate/tree/247686bc9c57db2563b73c1a7f614d41f6756448). Treat the publisher's report as a claim to check. Tell me which source, APK and build tools you could access. Check camera, video, storage and network behaviour. If you have the APK, compute its hash and inspect its contents without installing it. Separate what you read in the source, what you checked in the binary and what you independently rebuilt. Flag anything you could not verify.

## How the comparison was made

All 30 files in the local package were compared with the files at the linked GitHub commit. Each rebuild started in an empty directory with only `app/`, `settings.gradle`, `build.gradle` and `gradle.properties`. Neither build directory contained the published APK. Both builds used the same Windows machine and cached dependencies, with the Gradle build cache disabled. Each executed 31 tasks. The fresh debug key came from a separate Android user home. The original debug key stayed private.

The build used Temurin JDK 17.0.21.1+2, Gradle 8.9, Android Gradle Plugin 8.7.3, Android SDK Platform 35 and Build Tools 35.0.0. Android Studio was unnecessary. See [Android command-line builds](https://developer.android.com/build/building-cmdline).

## How to repeat the check

1. Review the source and build scripts at the pinned commit. Use an isolated build environment with the listed tools and cached dependencies. Preserve the exact source bytes, including line endings. Keep the published APK outside the build folder.
2. Run `gradle --offline --no-daemon --no-build-cache --rerun-tasks -Pandroid.builder.sdkDownload=false :app:assembleDebug` in the clean project directory. The result is `app/build/outputs/apk/debug/app-debug.apk`.
3. Run `apksigner verify --verbose --print-certs` on each APK separately. A new debug key should give a different certificate and whole-file hash. Keep private keys private.
4. Compare every ZIP entry name and its uncompressed SHA-256 digest, including both compiled DEX files. Check for missing, extra or duplicate entries. For a stronger comparison, check the complete files and account for the [Android APK signing block](https://source.android.com/docs/security/features/apksigning/v2). Here the block spanned byte offsets 30,072–34,167 inclusive in both files. The only differences were within offsets 30,252–31,476. These offsets apply only to the builds checked here.

## SHA-256 of the 11 packaged files

| Entry | SHA-256 |
| --- | --- |
| `META-INF/com/android/build/gradle/app-metadata.properties` | `7dcf130d4874270e450dec50649304c0f56f8c866e2bd002530aa66413d88c2d` |
| `classes.dex` | `1b5cc55b9c45e745b836330c9274b3777ef81a175be9fa788502ad617bd8ab62` |
| `classes2.dex` | `1fc13529b9982c7d8ebdf41d2aede04e24e06b1e2a90454cc9a59b11529f1ecf` |
| `assets/app.js` | `32a6e313cda054442100274fc21e95a55aeea4d5948df86f1b9ca0c495c8570b` |
| `assets/detector.js` | `a90eb77f17c64b6b8fe717b48f56205e9506e2d324f2ffdad5016de513fbbd40` |
| `assets/index.html` | `d8645639da1a5888ad34250ae983eb285095e9e6799de249fa5148b9cc878f7a` |
| `assets/style.css` | `fd4946fce359f36c50c5b4f8b2071d03f6d8c374c50e8c34caa3e5be6bc7a325` |
| `AndroidManifest.xml` | `cc3874a9decb8d5844a9c48501839acd043c37c4acbb70a985c1d989d7a0111f` |
| `res/drawable/ic_bubble.xml` | `ffdcc09cf5919f6f93bd2731a484f26300b7897d577ecdd1c3c4c53a97b7108f` |
| `res/xml/data_extraction_rules.xml` | `757f2049fb0d70af338a3e505fca6fa81f3f5bf62bf313ca34d75a64b7a3cd1e` |
| `resources.arsc` | `ee2411a6111e1b7c4f3648b6e1de3eec36323f578e79846b9781a3af65ac2179` |

## Limits

This is a local reproducibility check by the project publisher. An independent rebuild provides additional confidence. A checksum alone identifies the downloaded file. It cannot establish what source produced it. Matching the source does not establish safety, camera compatibility or measurement accuracy. This APK is a **debug build for testing**. No installation or phone test was performed for this comparison.
