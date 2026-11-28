# Kirana Voice Ledger

**Bolkar Likho, Udhar Sambhalo.**

A multilingual, voice-first, offline-capable digital udhaar (credit) ledger PWA built for Indian kirana shopkeepers.

## Features Implemented
- **Voice-First Hindi / Hinglish / Devanagari Pipeline**:
  - 96px primary mic button with **Tap to Talk** and **Push to Hold** modes, live interim transcript, 4.5s silence timeout, confidence check, and permanent text fallback.
  - Deterministic 7-stage local parser: normalization, Devanagari digits (`५००`) & script transliteration (`शर्मा`/`गुप्ता`), comprehensive Hindi numbers (`sau`, `hazaar`, `lakh`, `dedh`, `dhai`, `saadhe`, `paune`, `sava`, irregulars `unnees`/`pachaas`/`ikyaavan`, mixed `"2 hazaar paanch sau"`), multi-entry sequential splitting, IST (`Asia/Kolkata`) calendar date parsing (`aaj`, `kal`, `parso`, `pichhle hafte`), honorific stripping (`ji`, `bhaiya`, `didi`, `aunty`, `uncle`, `sahab`), fuzzy/phonetic matching, and optional server-side Gemini fallback (`/api/voice/parse`) validated with Zod.
  - Mandatory confirmation card with Hindi TTS readout (with text fallback), inline edit, ambiguous match picker, inline new-customer creation, ₹50,000+ extra confirmation, credit-limit warning, overpayment advance confirmation, and 15s duplicate guard.
- **Immutable Accounting & FIFO Ageing**:
  - Balance = active credits − active payments (`status === 'active' && !isReversal`).
  - History is never deleted or mutated: **Undo Latest** and **Reverse** mark the target `'reversed'` and append a linked reversal record.
  - FIFO ageing across `0-30`, `31-60`, `61-90`, and `90+` days.
- **WhatsApp Reminders & DPDP Consent**:
  - Validates Indian 10-digit numbers, previews polite / firm / promise-followup messages in Hindi, Hinglish, or English, warns if reminded within 3 days (overridable), displays DPDP Act notice, and opens `https://wa.me/91XXXXXXXXXX?text=...` without ever claiming automatic delivery.
- **Offline PWA, Backup, Reports, & PIN Lock**:
  - `vite-plugin-pwa` app-shell caching with offline reads/writes in `localStorage`.
  - First-launch seed (5 customers), true empty state after reset, corrupted `localStorage` recovery, Zod-validated JSON backup/restore, weekly/monthly reports, formula-injection-safe CSV export, Marathi/Gujarati/Tamil language options, and optional 4-digit SHA-256 PIN lock.

## Scripts
- `npm run dev` — Run Express + Vite dev server on port 3000.
- `npm run build` — Build production bundle + PWA service worker into `dist/`.
- `npm run start` — Serve production build + optional `/api/voice/parse` proxy on port 3000.
- `npm run lint` — TypeScript typecheck (`tsc --noEmit`).
- `npm test` — Run Vitest + React Testing Library suite.

## Assumptions & Limitations
- Browser speech recognition (`Web Speech API`) depends on Chrome/Android over HTTPS, uses browser vendor speech servers, and does not work offline; the permanent text box and all ledger/backup features work 100% offline.
- iOS Safari and Firefox have limited or unavailable `SpeechRecognition` support.
- Data is stored locally in browser `localStorage` (no cloud sync). Clearing browser site data without downloading a JSON backup will erase local records.

## 30-Second Demo Script
1. **0–8s (Dashboard & Voice Entry)**: Open Home; point out total outstanding (`₹...`), today's Udhaar/Jama, and the 96px mic button. Tap mic (or click sample `"Sharma ji ko paanch sau udhaar likho"`).
2. **8–16s (Confirmation & Safety Guards)**: Show the confirmation card with Hindi readout, customer match (`Ramesh Sharma`), and tap **Confirm & Save**. Type `"Sharma ji ko 500 udhaar aur Gupta ji se 200 jama"` to demonstrate sequential multi-entry confirmation.
3. **16–24s (Overdue Ageing & WhatsApp)**: Switch to **Overdue**, click the `90+ days` FIFO bucket, open **Remind** on Ramesh Sharma, switch tone (`Polite`/`Firm`) and script (`हिन्दी`/`Hinglish`), and preview the `wa.me` link.
4. **24–30s (Reports, CSV & Backup)**: Open **Reports**, toggle `7 Days / 30 Days`, download a formula-safe CSV or JSON backup, and switch the UI between `हिन्दी` and `English`.
