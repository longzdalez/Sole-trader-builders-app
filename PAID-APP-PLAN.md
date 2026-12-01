# Making Sole Traders a paid app

Plan agreed 1 Dec 2026: sell the app, now called **Sole Traders**, to UK one-person trades (plumbers, electricians, decorators, joiners, builders) for about £12 a month, with a free trial.

## Name

The app is called **Sole Traders** (name on the phone, Play listing and website). The repo name and the Android package id (`io.github.longzdalez.soletraderbuilders`) stay as they are: the package id can never change once the app is on Google Play, people never see it, and renaming the repo would change the website address the Android app opens.

## Prices (suggested)

| Plan | Price | Play product id |
|---|---|---|
| Monthly | £11.99 | `pro_monthly` |
| Yearly | £99.99 (about 2 months free) | `pro_yearly` |

Free trial: 30 days, no card needed, run by the app itself (so it also works before anyone opens Google Play).

## What's done in this change

- **Free trial and paywall** (`src/billing.js`, `src/Paywall.jsx`). The trial starts the first time the app opens. In the last 7 days an orange strip counts down. When it ends, every page shows the Subscribe page, except Settings and Help, so people can always back up their data and send their accountant spreadsheet.
- **Google Play billing** through the Digital Goods API, which Chrome provides to the Play app. `playBilling` is switched on in `android/twa-manifest.json`, and the version is bumped to 1.1.0 (code 2).
- **Subscription card** at the top of Settings, and a `#/subscribe` page (subscribe, restore, manage in Google Play).
- **Purchase checking server** (`supabase/functions/play-verify`). Asks Google whether a subscription is live and acknowledges new purchases. Google refunds purchases that aren't acknowledged within 3 days, so this has to be running before real sales.
- **Privacy policy** updated to cover subscriptions.
- **Off switch.** All of this is off until `billing.enabled` is set to `true` in `public/config.js`, so merging changes nothing for anyone yet.

## Steps for the owner before switching it on

1. **Google Play Console**: create the app listing (if not done), upload the new `.aab` from the `android-build` branch, signed with your upload key.
2. Set up a **payments profile** (Play Console > Setup > Payments profile) so Google can pay you.
3. Create two subscriptions under **Monetise > Products > Subscriptions**: `pro_monthly` (£11.99, monthly base plan) and `pro_yearly` (£99.99, yearly base plan).
4. Add yourself as a **licence tester** (Setup > Licence testing) so you can test buying without being charged.
5. Set up the **play-verify** function (steps at the top of `supabase/functions/play-verify/index.ts`) and put its address in `billing.verifyUrl`.
6. Set `billing.enabled: true` in `public/config.js` and push. The website and the Play app both update.

## Added after (1 Dec 2026, second PR)

- **Send to HMRC** (Tax & accounts): connect with Government Gateway, then send each quarter's Making Tax Digital update. Server: `supabase/functions/hmrc`. Needs HMRC developer registration and approval before real use.
- **Online backup**: optional sign-in, each person only sees their own data (`supabase/setup.sql`).
- **Send feedback** in Settings.
- **Google Play listing** text and screenshots in `store-listing/`.
- **iPhone app**: Capacitor project in `ios/`, payments through Apple via RevenueCat. Needs a Mac (or a cloud Mac) and an Apple developer account to send to the App Store.

The owner's step-by-step guide for everything that can't be done in code is `LAUNCH-GUIDE.md`.

## Still to do later

1. **End-of-year tax return (final declaration)** from the app. Quarterly updates are done; the yearly declaration is a separate set of HMRC APIs.
2. **Voice on iPhone**: check the mic works inside the iPhone app. If not, add a native speech plugin.
3. **Account deletion button** in the app (today it's by email).
