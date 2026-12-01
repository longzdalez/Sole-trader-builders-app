# Sole Traders: your launch guide

These are only the steps that need you: accounts in your name, payments, approvals and signing. Everything else is built.

Wherever it says **"send to Claude"**, paste the value into the project chat and Claude puts it in the app. Never paste passwords or secret keys into chat; those go straight into Supabase's settings as described.

Rough costs: Google Play $25 once. Apple £79 a year (only if you want iPhone). Supabase, RevenueCat and HMRC are free at the start.

---

## Step 1. Merge the pull request (2 minutes)

1. Open [pull request #1](https://github.com/longzdalez/Sole-trader-builders-app/pull/1) and press **Merge pull request**, then **Confirm merge**.

Nothing changes for anyone yet: charging, online backup and HMRC are all switched off until the steps below are done.

## Step 2. Your support email (5 minutes)

1. Choose an email address for customers, for example a new Gmail like `soletradersapp@gmail.com`.
2. **Send to Claude:** the email address, and the name you trade under. Claude adds them to the privacy policy, terms and feedback button.

## Step 3. Supabase: online backup, feedback and the two small servers (20 minutes)

1. Go to [supabase.com](https://supabase.com), sign up and press **New project**. Name it `sole-traders`, pick region **London**, and save the database password somewhere safe.
2. In the left menu open **SQL Editor → New query**. Open `supabase/setup.sql` in the repo, copy all of it, paste it in, and press **Run**.
3. Open **Authentication → URL Configuration**. Set **Site URL** to `https://longzdalez.github.io/Sole-trader-builders-app/`.
4. Open **Project Settings → API**. **Send to Claude:** the **Project URL** and the **anon public** key. (The anon key is safe to share. Never share the *service_role* key.)

## Step 4. Google Play (about 1 hour, then a 14-day test)

### 4a. Developer account

1. Go to [play.google.com/console](https://play.google.com/console) and sign up ($25 once). Choose **Personal** unless you have a limited company.
2. Google checks your ID. This can take a few days.
3. **Setup → Payments profile**: add your bank details so Google can pay you.

### 4b. Create the app

1. **Create app**. Name: `Sole Traders: Jobs & Invoices`. Default language English (UK). App, Paid/Free: **Free** (subscriptions are inside the app).
2. **Grow → Store presence → Main store listing**: copy the text from `store-listing/google-play.md` and upload the six pictures from `store-listing/screenshots/`.
3. Work through the **Dashboard** tasks: privacy policy URL (`https://longzdalez.github.io/Sole-trader-builders-app/privacy.html`), app access (no login needed), ads (no ads), content rating, target audience (18+), data safety (answers are in `store-listing/google-play.md`).

### 4c. Upload the app

1. On GitHub, open the **Actions** tab, choose **Build Android app**, and press **Run workflow**. After about 10 minutes the file `app-release-unsigned.aab` appears on the `android-build` branch.
2. The file must be signed with your upload key. If you don't have one yet, ask Claude to set up signing in GitHub with a key you create, or create one on a computer with Java installed:
   `keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`
   Keep `upload.keystore` and its password safe forever. Then sign: `jarsigner -keystore upload.keystore app-release-unsigned.aab upload`
3. In Play Console open **Test and release → Testing → Closed testing → Create track**, upload the signed `.aab`, and add your testers' Gmail addresses (Step 7).
4. **New personal accounts must run a closed test with at least 12 testers for 14 days** before Google lets the app go public. Start this as early as you can.

### 4d. Subscriptions

1. **Monetise with Play → Products → Subscriptions → Create subscription**.
   - Product ID `pro_monthly`, name "Sole Traders monthly", base plan monthly, auto-renewing, price £11.99.
   - Product ID `pro_yearly`, name "Sole Traders yearly", base plan yearly, auto-renewing, price £99.99.
   - Press **Activate** on each base plan.
2. **Setup → License testing**: add your own Gmail so you can test buying without being charged.

### 4e. The purchase checker (Google refunds purchases that aren't confirmed within 3 days)

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a project, search for **Google Play Android Developer API** and press **Enable**.
2. **IAM & Admin → Service accounts → Create service account** (name `play-verify`). Open it, **Keys → Add key → JSON**. A file downloads.
3. Back in Play Console: **Users and permissions → Invite new users**, paste the service account's email, tick **View financial data** and **Manage orders and subscriptions**, and invite.
4. In Supabase: **Edge Functions → Secrets**. Add `GOOGLE_SERVICE_ACCOUNT` (paste the whole JSON file's contents) and `PLAY_PACKAGE` = `io.github.longzdalez.soletraderbuilders`.
5. **Edge Functions → Deploy a new function → Via editor**. Name it `play-verify`, paste in `supabase/functions/play-verify/index.ts`, and deploy. In its settings, turn **Enforce JWT verification** off.
6. **Send to Claude:** "play-verify is deployed". Claude switches charging on and connects the checker.

## Step 5. HMRC: sending tax figures from the app (a few weeks, mostly waiting)

Quarterly updates are built and tested against a pretend HMRC. To use the real one, HMRC must approve the app.

### 5a. Test version (sandbox), about 1 hour

1. Register at the [HMRC Developer Hub](https://developer.service.hmrc.gov.uk) and sign in.
2. **Applications → Add an application to the sandbox**. Name it `Sole Traders`.
3. Subscribe it to these APIs: **Business Details (MTD)**, **Obligations (MTD)**, **Self Employment Business (MTD)**, **Test Fraud Prevention Headers**, **Create Test User**.
4. Under **Redirect URIs** add: `https://<your-supabase-project>.supabase.co/functions/v1/hmrc/callback` (Claude will give you the exact address after Step 3).
5. Under **Client credentials**, copy the **Client ID** and create a **Client secret**.
6. In Supabase **Edge Functions → Secrets** add:
   - `HMRC_CLIENT_ID`, `HMRC_CLIENT_SECRET` (from step 5)
   - `HMRC_BASE` = `https://test-api.service.hmrc.gov.uk`
   - `HMRC_REDIRECT_URI` = the address from step 4
   - `APP_URL` = `https://longzdalez.github.io/Sole-trader-builders-app/`
   - `STATE_SECRET` = any long random text (mash the keyboard, 40+ characters)
7. Deploy a new function named `hmrc` with the contents of `supabase/functions/hmrc/index.ts`, and turn **Enforce JWT verification** off.
8. On the Developer Hub, use **Create Test User** (individual, with self-employment). Note its Government Gateway user ID, password and National Insurance number.
9. **Send to Claude:** "hmrc sandbox is deployed". Claude switches on Send to HMRC so you can try it with the test user, then checks the fraud prevention headers with HMRC's test API and fixes anything it flags.

### 5b. Real version (production)

1. Once the sandbox test works, on the Developer Hub press **Add an application to production** and fill in HMRC's questionnaire. You'll need:
   - the privacy policy and terms links (`.../privacy.html`, `.../terms.html`, after Step 2)
   - to confirm you send fraud prevention headers (built in) and handle errors
   - a short demo or test evidence, if HMRC asks for one
2. HMRC reviews it. This usually takes a few weeks.
3. When approved, change the Supabase secrets to the production Client ID, secret, and `HMRC_BASE` = `https://api.service.hmrc.gov.uk`, and add the redirect address to the production app too.
4. Ask HMRC to list Sole Traders on its **Find software** page for Making Tax Digital for Income Tax.

## Step 6. iPhone (optional, needs a Mac)

1. Join the [Apple Developer Program](https://developer.apple.com/programs/) (£79 a year).
2. **App Store Connect → Agreements, Tax and Banking**: accept the **Paid Apps** agreement and add bank and tax details.
3. **App Store Connect → Apps → +**: new app, bundle ID `io.github.longzdalez.soletraders`, name "Sole Traders: Jobs & Invoices".
4. In the app, **Subscriptions**: create a group "Sole Traders" with `pro_monthly` (£11.99 monthly) and `pro_yearly` (£99.99 yearly).
5. Sign up at [revenuecat.com](https://www.revenuecat.com) (free until you earn $2,500 a month). Add an Apple app, follow its steps to connect App Store Connect, create an entitlement called `pro`, attach both products, and make a default offering with both. **Send to Claude:** the **Apple public API key** (starts `appl_`, safe to share).
6. On a Mac with Xcode (your own, a friend's, or a rented cloud Mac such as MacinCloud):
   - `git clone https://github.com/longzdalez/Sole-trader-builders-app && cd Sole-trader-builders-app`
   - `npm ci && npm run ios && npm run ios:open`
   - In Xcode, select **App → Signing & Capabilities**, pick your team, and add the **In-App Purchase** capability.
   - **Product → Archive**, then **Distribute App → App Store Connect**.
7. Test it with **TestFlight**, then submit for review with the same listing text and iPhone screenshots.

## Step 7. Find your first testers (start now)

Google needs 12 testers for 14 days, and you want real feedback anyway.

1. Ask tradespeople you know, and post in local trade Facebook groups ("Leeds Tradesmen", "UK Plumbers Forum" and so on): "Free app for sole traders: jobs, quotes, invoices and tax. Looking for 12 testers for 2 weeks, free for life for helping."
2. Collect their Gmail addresses and add them to the closed test (Step 4c). Send them the opt-in link Play Console gives you.
3. Ask them to use it on real jobs and press **Settings → Send feedback** whenever something annoys them. Messages arrive in Supabase under **Table Editor → feedback**.
4. **Send to Claude** anything they report, and Claude fixes it.

---

## What Claude needs from you, in one list

- [ ] Support email and trading name (Step 2)
- [ ] Supabase Project URL and anon key (Step 3)
- [ ] "play-verify is deployed" (Step 4e)
- [ ] "hmrc sandbox is deployed" (Step 5a)
- [ ] RevenueCat Apple public key, if doing iPhone (Step 6)
