# YUFA Finance Android APK

The Android app is a Capacitor shell around the canonical YUFA Finance production web application.

## Update behavior

- The APK opens `https://yufa-finance.yufaofficial01.workers.dev` over HTTPS instead of using a permanently bundled copy of the app.
- Application feature releases deployed to the production Worker become available to the Android wrapper on launch/resume and through periodic service-worker update checks.
- A one-time replacement APK is required to move an already-installed older bundled APK to this remote-update model. Later web feature releases do not require APK reinstallations.
- The first transition APK remains debug-signed for direct testing. A stable signing key is required before publishing install-over-install updates as a production Android release.

## Android capabilities

- Supabase remains the shared cloud backend; authentication and cloud synchronization require internet access.
- The service worker can cache the latest application shell after a successful online load.
- Backup exports use Android's system Save As picker through the native bridge.
- The native bridge only accepts calls from the trusted production Worker origin (or Capacitor localhost during local development).
- Backup imports use the standard file picker.
- Signup verification and password-recovery links return to the production web URL.

## Build

Push a change to `main` affecting the app, Capacitor configuration, or Android wrapper, or manually run **Build YUFA Finance Android APK** from GitHub Actions.

The workflow builds an installable debug APK and uploads:
- `YUFA_Finance_Android.apk`
- `SHA256SUMS.txt`

The artifact is available from the successful workflow run for 30 days.
