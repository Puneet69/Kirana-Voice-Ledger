# Kirana Voice Ledger

**Bolkar Likho, Udhar Sambhalo.**

A multilingual, voice-first, multi-role, multi-store digital udhaar ledger PWA built for Indian kirana shopkeepers and customers on **Firebase Spark Plan** (Firestore `asia-south1` Mumbai + Firebase Authentication Email/Password & Google Sign-In) with local offline caching.

## Roles & Access Isolation
- **Admin (`admin`)**: Registers new shopkeeper accounts, approves pending shopkeepers, suspends/reactivates accounts, triggers password reset emails, and reviews the immutable `admin_audit_logs`. Admin has **zero access** to store ledgers, customers, or transactions (enforced in `firestore.rules`).
- **Shopkeeper (`shopkeeper`)**: Owns and switches between multiple independent kirana stores (`stores/{storeId}`), manages customers, records immutable credit/payment/reversal entries, generates one-time customer invite codes (7-day TTL), sends WhatsApp reminders, exports safe CSV/JSON backups, and queries single-store or combined multi-store voice reports.
- **Customer (`customer`)**: Joins with Email/Password + a shopkeeper-generated invite code (with explicit DPDP Act 2023 consent). Sees strictly read-only balances and history across linked stores.

## Core Ledger & Voice Features
- **Voice-First Hindi / Hinglish / Devanagari Pipeline**:
  - 96px primary mic button with **Tap to Talk** and **Push to Hold** modes, live interim transcript, 4.5s silence timeout, confidence check, and permanent text fallback.
  - Supports transaction entry (`"Sharma ji ko paanch sau udhaar likho"`, `"Gupta ji se 200 aaye"`) AND spoken reports (`"Aaj ki report batao"`, `"aaj kitne udhaar diye"`, `"Kal ka hisaab"`, `"today's report"`, `"who owes me money"`, `"all stores"`).
  - Mandatory confirmation card with Hindi/English TTS readout, ₹50,000+ extra confirmation, credit-limit warning, overpayment advance confirmation, and 15s duplicate guard.
- **Immutable Accounting & FIFO Ageing**:
  - Balance = active non-reversal credits − active non-reversal payments.
  - History is never deleted or mutated: reversals mark the target `'reversed'` and append a linked reversal record atomically via Firestore `runTransaction`.
  - FIFO ageing across `0-30`, `31-60`, `61-90`, and `90+` days.
- **Offline Persistence & Spark Quota Safety**:
  - Firestore `persistentLocalCache` + multi-tab manager paired with store-scoped `localStorage` offline caching and `vite-plugin-pwa` app-shell cache.
  - Query subscriptions capped with `limit(300)` to prevent excessive reads and protect Spark plan free daily limits (50k reads/day).
  - Automatic cache purging on logout to eliminate cross-session data leaks on shared devices.

## Admin Bootstrap & Setup Checklist
1. **Admin Bootstrap Account**:
   - The primary administrator email configured in `firestore.rules` and `src/lib/firebase.ts` is `puneetgupta11459282@gmail.com`.
   - Sign up with this email (via Email/Password or Google Sign-In) and verify email. The security rules allow only this specific verified email to bootstrap an `admin` role document with `status: active`.
2. In **Firebase Console → Authentication → Sign-in method**, ensure **Email/Password** and **Google** providers are enabled.
3. Firestore is provisioned in **`asia-south1` (Mumbai)** with hardened rules in `firestore.rules` (`npm run lint:rules`) and compound indexes in `firestore.indexes.json`.
4. **App Check & Abuse Protection**:
   - Production deployments can provide a reCAPTCHA v3 / Enterprise key via `recaptchaSiteKey` in `firebase-applet-config.json`.
   - On the Spark tier during development, client rate-limiting on authentication attempts (exponential backoff after 5 failures) and hardened security rules prevent unauthorized mutation.

## Deployment, Monitoring & Rollback
- **Build**: `npm run build` generates optimized assets and PWA service worker in `dist/`.
- **Deploy**: `firebase deploy --only hosting,firestore:rules,firestore:indexes`
  - `firebase.json` specifies SPA rewrites to `/index.html` and hardened security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: microphone=(self)`).
- **Rollback**:
  - To roll back a hosting release: `firebase hosting:rollback` or revert to previous release via Firebase Console → Hosting → Release History.
  - To roll back security rules: `git checkout <commit> firestore.rules && npm run lint:rules && firebase deploy --only firestore:rules`.
- **Monitoring**:
  - Monitor daily read/write usage in Firebase Console → Firestore Usage to verify usage remains well under Spark quotas.

## Scripts
- `npm run dev` — Run Express + Vite dev server on port 3000.
- `npm run build` — Build production bundle + PWA service worker into `dist/`.
- `npm run start` — Serve production build + optional `/api/voice/parse` proxy on port 3000.
- `npm run lint` — TypeScript typecheck (`tsc --noEmit`).
- `npm run lint:rules` — Audit `firestore.rules` with `@firebase/eslint-plugin-security-rules`.
- `npm test` — Run Vitest + React Testing Library suite.
- `npm run test:rules` — Run `@firebase/rules-unit-testing` against Firebase Firestore Emulator.
