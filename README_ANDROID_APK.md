# YUFA Finance Android APK

The Android app is a Capacitor shell around the existing YUFA Finance web application. The current web application files are bundled into the APK during the GitHub Actions build; the finance features and Supabase integration remain in the existing application source.

## Build

Push a change to `main` affecting the app, Capacitor configuration, or Android wrapper, or manually run **Build YUFA Finance Android APK** from GitHub Actions.

The workflow builds an installable debug APK and uploads:
- `YUFA_Finance_Android.apk`
- `SHA256SUMS.txt`

The artifact is available from the successful workflow run for 30 days.

## Android behavior

- The app shell loads the bundled `www/` assets at the secure Capacitor localhost origin.
- Supabase remains the cloud backend; internet is required for authentication and cloud sync.
- The web app's existing service worker can cache its application shell after the first successful load.
- Backup exports use Android's system Save As picker through the native bridge.
- Backup imports use Capacitor's Android WebChromeClient file picker.
- Signup verification and password-recovery links return to the production web URL.

This workflow currently builds a debug-signed APK for direct testing and installation. A stable release-signing key is required before distributing updates as a production release.
