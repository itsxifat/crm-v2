# Android app

The app in `mobile/` is the CRM on a phone, for staff, clients, freelancers and vendors. It signs in to
this CRM with the same accounts, and everything it shows or changes goes through the same API routes and
permissions as the web pages.

## What it does

- **Today**: tasks, events and follow-ups of the day, decisions waiting, unpaid invoices, open leads.
- **Inbox**: everything waiting for a decision (leave, expenses, client payments, salary changes,
  password resets, edit requests, new tasks). Swipe right to accept, left to refuse.
- **Work**: tasks, projects and leads. **Everything**: every module the person may open.
- **On the phone only**: photograph a receipt for an expense, scan asset labels, call or WhatsApp a
  lead in one tap, fingerprint lock, home for clients and freelancers.
- **Web pages inside the app**: tax, inventory administration, configuration, roles, mail, profit & loss
  and the invoice and quotation builders open as their CRM page, already signed in.

## Push notifications

Every notification the CRM creates is also pushed to that person's phones. Three things are pushed only:
a morning brief at 9:00, a reminder 15 minutes before an organizer event, and new mail.

- **Sending one yourself**: *Push notifications* in the menu, or *Send a notification* in the app, to all staff, roles, departments,
  chosen people, clients or freelancers. Needs the permission `system.push.send` (Super Admin has it;
  give it to others in Roles).
- **Choosing**: each person turns kinds of notification off and sets quiet hours in the app.

### Setting up Firebase

Without Firebase the app checks for news by itself about every 15 minutes, later when the phone saves
battery. With it, notifications arrive at once.

1. In the Firebase console create a project and add an Android app with the package `com.enfinito.crm`.
2. Put the `google-services.json` it gives you in `mobile/` and build the app again.
3. Project settings → Service accounts → *Generate new private key*. Paste that file in
   Configuration → Mobile app, turn push on and press *Send me a test*.

The server needs `ENCRYPTION_MASTER_KEY`; the key is stored encrypted and never shown again.

## Building the app

Needs Node 22+, JDK 17+ and the Android SDK (`ANDROID_HOME`).

```
cd mobile
npm ci
npx tsc --noEmit && node scripts/check-routes.mjs
npx expo prebuild -p android --no-install
cd android && ./gradlew app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a
```

The APK is in `mobile/android/app/build/outputs/apk/release/`. For Google Play use `app:bundleRelease`.
Raise `version` and `versionCode` in `mobile/app.config.ts` for every release.

On Windows set `CRM_CXX_DIR` to a short new folder (`D:\cxx`) first: the C++ files' paths are too long
inside the project.

**Signing key.** `mobile/credentials/` holds the key and its passwords (`keystore.properties`) and is not
in git. Keep a copy somewhere safe: without it, an installed app can never be updated. A build without
that folder is signed with a public test key.

**Test builds.** `CRM_ALLOW_HTTP=1` during prebuild lets the app talk to a CRM on `http://`. Never use it
for a release.

## How it signs in

`POST /api/mobile/auth/login` gives an access token (30 minutes) and a refresh token (60 days, replaced at
every use; an old one used again signs the phone out). `middleware.js` turns the access token into the
session cookie, so API routes need no change. Password changes, disabled accounts and *Phones signed in →
sign out* end the session at the next request.

## On the server

| Variable | Use |
|---|---|
| `MOBILE_WORKER=off` | no morning brief or event reminders from this process |
| `FCM_TOKEN_URI`, `FCM_BASE_URL` | tests only: a stand-in for Google |

Collections: `mobiledevices`, `pushpreferences`, `pushbroadcasts`, `mobile_push_claims`.
Code: `lib/mobile/`, `app/api/mobile/`, `app/api/push/`, `app/admin/push/`.
