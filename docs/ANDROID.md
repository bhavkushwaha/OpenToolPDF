# Android plan

OpenToolPDF is built so the Android app reuses the web build unchanged.
[Capacitor](https://capacitorjs.com) wraps `dist/` in a native WebView and gives
access to the file system and the share sheet.

## Why this works already

- `vite.config.ts` uses `base: './'`, so the build runs from any origin, including Capacitor's.
- PDF.js assets (`public/pdfjs`) ship inside the build, nothing is fetched from the internet.
- The layout is responsive down to 360 px wide and the toolbar collapses into the "More" menu.
- All platform specific calls go through `src/platform/index.ts`.

## Steps

```bash
npm install @capacitor/core @capacitor/android @capacitor/filesystem @capacitor/share
npm install -D @capacitor/cli
npx cap init OpenToolPDF org.opentools.opentoolpdf --web-dir dist
npm run build
npx cap add android
npx cap sync android
npx cap open android      # build the APK from Android Studio
```

Then add a `mobile` implementation of the `Platform` interface in
`src/platform/index.ts`:

| Platform method    | Android implementation                                                        |
| ------------------ | ----------------------------------------------------------------------------- |
| `pickFile`         | the existing `<input type="file">` picker works in the WebView                |
| `saveFile`         | `@capacitor/filesystem` to write to Documents, or `@capacitor/share` to share |
| `onExternalFile`   | an intent filter for `application/pdf` plus `App.addListener('appUrlOpen')`   |
| `toggleFullscreen` | `@capacitor/status-bar` to hide the system bars                               |

Add to `android/app/src/main/AndroidManifest.xml`, inside the main activity:

```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:mimeType="application/pdf" />
</intent-filter>
```

## Touch to do

- Pinch to zoom: listen for `touchstart` / `touchmove` with two fingers on the
  viewer container and call `api.zoomSteps()` with the pinch origin.
- Swipe between pages when the page fits the screen.
