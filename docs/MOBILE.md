# Mobile app (Capacitor)

The Play Store app wraps the same Next.js UI in a Capacitor Android shell. It
does not have a separate UI codebase: the WebView loads
`https://tracker.arkasodhara.tech` and shares the same API.

The previous Trusted Web Activity project is kept in `android-twa/` as a
fallback. The active app is `android/`.

## Requirements

- Node 20+
- JDK 17+ (JDK 21 works)
- Android SDK 37 + build-tools 37.0.0

## Build

```bash
npx cap sync android
cd android
./gradlew assembleRelease   # APK
./gradlew bundleRelease     # AAB for Play
```

Outputs:

- `android/app/build/outputs/apk/release/app-release.apk`
- `android/app/build/outputs/bundle/release/app-release.aab`

The release build is signed with `android/keystore/upload.keystore`
(gitignored). Keep the keystore and its password backed up.

## Google Sign-In

Android WebView blocks Google's OAuth page, so the app uses native Google
Sign-In (Credential Manager) and exchanges the ID token with the platform auth
service.

- Server client ID (web): stored in `android/app/src/main/res/values/strings.xml`
  as `google_web_client_id`.
- Android OAuth client (Google Cloud → Credentials → Create OAuth client →
  Android) must match:
  - Package: `tech.arkasodhara.tracker`
  - SHA-1 of the signing certificate

For a Play-installed build, Play App Signing re-signs the app. Add the Play App
Signing SHA-1 as another Android OAuth client, otherwise Google Sign-In fails in
the Play build.

## Push notifications

FCM handles native push:

- `android/app/google-services.json` — Firebase Android app config (gitignored).
- `FIREBASE_SERVICE_ACCOUNT_BASE64` — Firebase service account, base64 encoded,
  set on the production web container. Used by `/api/push/send` to deliver FCM
  messages to `fcm:<token>` subscriptions.
- Native tokens are registered by `components/shared/native-push.tsx`.

Web push still handles browser/TWA subscriptions through the same endpoint.
Foreground FCM messages are shown as local notifications on the `tracker`
channel. The small icon is `ic_stat_notify`.
