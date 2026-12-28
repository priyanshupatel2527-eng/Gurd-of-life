# GUARD OF LIFE — Android APK & Play Store Setup

This environment does not include Java / Android SDK / Gradle, so a compiled `.apk` binary must be generated externally using one of the two verified workflows below.

---

## Option 1: Fastest (No Coding) — PWABuilder (`.apk` + `.aab`)

1. Open the **Publish** panel in AI Studio and publish GUARD OF LIFE to a public HTTPS URL.
2. Go to **https://www.pwabuilder.com**.
3. Paste your **Published URL** (do not use `ais-dev-...` private preview URLs).
4. Click **Package for Stores → Android → Generate Package**.
   - Package ID: `in.guardoflife.app`
   - App Name: `GUARD OF LIFE`
   - Short Name: `GuardOfLife`
5. Download the zip — it includes:
   - Signed **`.apk`** (for direct Android installation)
   - Signed **`.aab`** (for Google Play Store upload)
   - Your **SHA-256 fingerprint** — paste it into `public/.well-known/assetlinks.json` and republish so the Android browser address bar stays hidden.

---

## Option 2: Native Wrapper — Capacitor + Android Studio

On your local computer (with Node.js 20+, Java 17+, and Android Studio installed):

```bash
npm install
npm install @capacitor/core @capacitor/cli @capacitor/android
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

In Android Studio:
- Wait for Gradle sync to finish.
- To create a testable APK: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
- To create a Play Store bundle: **Build → Generate Signed Bundle / APK → Android App Bundle (`.aab`)**.

*(Note: Update `server.url` in `capacitor.config.ts` to your published HTTPS backend domain so PostgreSQL API calls, Firebase Auth, and WebSockets work from inside the Android app.)*

---

## Option 3: Cloud APK Build (No Android Studio Needed) — GitHub Actions

A ready-to-run workflow is included at `.github/workflows/build-apk.yml`:

1. Sync/push this project to your GitHub repository.
2. Open the **Actions** tab → select **Build Android APK** → click **Run workflow**.
3. Paste your **Published HTTPS URL** into `app_url` (so backend APIs, Firebase Auth, and WebSockets work inside the app).
4. Once finished (~3–5 minutes), download the real **`guard-of-life-apk`** (`guard-of-life.apk`) artifact directly from the workflow run.

---

## Connect Direct "Download APK" Button on the Front Page

Once you upload your real signed `guard-of-life.apk` to HTTPS storage (e.g., GitHub Releases, Firebase Storage, or Cloud Storage), set this environment variable in AI Studio **Settings → Secrets** or `.env`:

```env
VITE_APK_DOWNLOAD_URL=https://YOUR_REAL_HOST/guard-of-life.apk
```

The front-page **Download App** button automatically switches to a direct **Download APK** link as soon as `VITE_APK_DOWNLOAD_URL` is configured.
