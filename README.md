# 🚗 Vehicle Manager

A web app for managing vehicles. It covers login, vehicles, fuel, service records, insurance, revenue licence and PUC (emission test) reminders, and smart sound alerts.

## Run it

Double-click **`start.bat`**. You can also run:

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Then open http://localhost:5173. Nothing needs to be installed. You need internet for charts (Chart.js CDN) and for vehicle photos.

## ☁️ Cloud backend (Firebase): login and sync across devices

Until Firebase is configured, the app runs in **local mode**, where data stays in this browser only. The sidebar shows "💾 Saved on this device". To turn on cloud sync:

1. **Create a project.** Go to https://console.firebase.google.com and choose **Add project**. Google Analytics is optional. The free Spark plan is enough.
2. **Turn on login.** Go to **Build → Authentication → Get started → Sign-in method** and enable **Email/Password**.
3. **Create the database.** Go to **Build → Firestore Database → Create database**, pick a location close to you (e.g. `asia-south1`), and start in **production mode**.
4. **Lock it down.** In Firestore, open the **Rules** tab, replace everything with the contents of [`firestore.rules`](firestore.rules), and click **Publish**. These rules let each user see only their own garage.
5. **Get the web config.** Go to **Project settings (⚙️) → General → Your apps → Web (`</>`)** and register an app (no hosting needed). Copy the `firebaseConfig` values into [`js/firebase-config.js`](js/firebase-config.js).
6. Reload the app. The login page now says "☁️ Cloud sync on". Create your account.

What you get:
- **Real accounts**, with the Firebase Auth password-reset email ("Forgot password?").
- **Realtime sync.** A change on your phone shows up on your laptop within a second, and deadline alerts ring on every device.
- **Offline support.** Changes made offline are saved and uploaded when you reconnect.
- **Easy move to the cloud.** If you used the app in local mode before, it offers to upload that garage after you sign in with the same email.

### Using it on your phone and other devices
Devices need to reach the website itself, so `localhost` only works on this PC. Pick one of these:
- **Firebase Hosting:** install Node.js, then run `npm i -g firebase-tools`, `firebase login` and `firebase deploy`. [`firebase.json`](firebase.json) is already set up. You get `https://<project>.web.app`, and that domain is authorised automatically.
- **Netlify Drop (no install):** drag this folder onto https://app.netlify.com/drop. Then add the site's domain under Firebase **Authentication → Settings → Authorised domains**.

### Data layout
```
users/{uid}                      name, email, settings, today's alert state
users/{uid}/vehicles/{id}
users/{uid}/fuel/{id}
users/{uid}/services/{id}
users/{uid}/reminders/{id}
```

### Testing without a Firebase project
Open http://localhost:5173/?mockfirebase=1. This uses an in-browser fake Firebase ([`test/mock-firebase.js`](test/mock-firebase.js)), which works only on localhost. Two browser tabs act like two devices syncing.

## Features

| Area | What it does |
|---|---|
| **Login / Register** | Each user has a separate account. Passwords are SHA-256 hashed with a salt. Tick "demo data" at sign-up to get a sample garage. |
| **Manage Vehicles** | Add, edit and delete vehicles. **Typing the vehicle name searches the internet for photos** (Wikipedia + Wikimedia Commons), and you pick one from the thumbnails. You can also upload a photo or paste an image URL. |
| **Vehicle dashboard** | Photo hero, health score, document countdowns, consumption-over-days chart (30/90/180D), efficiency trend, efficiency meter, monthly spend, distance per month, fuel price paid, fill-up calendar heatmap, smart insights, activity timeline and service history. |
| **Fuel Tracking** | Log fill-ups (litres, price, odometer, full tank). km/L is calculated between full-tank fill-ups. Includes a period filter, charts and CSV export. |
| **Service Records** | Service history, spend by type and the next due service (km or date). |
| **Insurance Alerts** | Insurance and **Revenue Licence** expiry, with countdowns and one-click renew. |
| **PUC Reminders** | Emission test certificate expiry. |
| **Smart Reminders** | Active alerts, custom reminders (with repeat), alert settings, backup and restore. |

### Smart alerts
- Alerts start **7 days before** a deadline. You can change the number of days in Smart Reminders.
- The alert sound gets more urgent as the deadline gets closer: gentle chime (≤7 days) → ding-dong (≤2 days) → alarm (expired). Sounds are made with the Web Audio API, so the app needs no audio files.
- Each alert plays once per day and shows a pop-up, a bell badge and optional desktop notifications. You can snooze alerts until tomorrow.
- While the app is open, it checks for alerts every minute.

## Notes
- **Local mode:** data is stored in the browser (`localStorage`). **Cloud mode:** data is stored in Firebase Firestore and synced across devices (see above).
- Backup (JSON) and Restore work in both modes.

## Files
```
index.html        app shell
css/styles.css    styles (light + dark)
js/store.js       storage, auth (local or cloud), calculations, alert engine
js/cloud.js       Firebase backend: auth, Firestore sync, realtime listeners
js/firebase-config.js   paste your Firebase config here
firestore.rules   database security rules
firebase.json     Firebase Hosting / rules deploy config
test/mock-firebase.js   fake Firebase for local testing
js/app.js         router, pages, forms, charts, alert UI
js/photos.js      internet photo lookup
js/sound.js       alert sounds
js/charts.js      Chart.js helpers
js/demo.js        demo garage
serve.ps1         tiny local web server
```
