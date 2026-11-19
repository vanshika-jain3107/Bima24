# PROGRESS

## Status: All 6 Vertical Slices Complete ✅

## Done
- Slice 1 ✅ (commit c42f3e7, tag `slice-1`) — Foundation + Manual CRUD (login, 3-button Home, manual add form, list/search/edit, SQLite outbox, Supabase schema with RLS, Express API with auth & cron)
- Slice 2 ✅ (commit 6a3480c, tag `slice-2`) — AI Data Auditor Engine (pure validation functions, 24 unit tests, plate/phone/date/duplicate rules, `POST /api/audit`, `AuditBanner`, `Review` screen with "Apply suggestion")
- Slice 3 ✅ (commit 823e132, tag `slice-3`) — PDF & Notebook Photo Extraction (`POST /api/extract` with @google/genai structured outputs, retry on validation error, MIME & size filters, mobile capture with `expo-document-picker` & `expo-image-picker`, client-side image compression with `expo-image-manipulator`, seamless transition into `ReviewScreen`)
- Slice 4 ✅ (commit c1db6c6, tag `slice-4`) — Voice-to-Record (voice recording with `expo-audio`, 30-second hard-stop timer, Hindi/Hinglish speech transcription and number extraction via Gemini `VOICE_PROMPT`, spoken read-back using `expo-speech` with letter-by-letter plate pronunciation and quick confirmation)
- Slice 5 ✅ (commit 2314abb, tag `slice-5`) — Local 24h Spoken Alarm (notification channels & scheduling at 09:00 IST the day before expiry with `expo-notifications`, trilingual spoken renewals readout with character-by-character plate spelling with `expo-speech`, notification response deep linking, 1-hour snooze loop, Hindi voice installation guidance, and OEM battery optimization guidance with `expo-intent-launcher`)
- Slice 6 ✅ (tag `slice-6`) — Daily Cron + WhatsApp .xlsx (`server/src/services/excel.ts` formatted workbook with UTF-8 Hindi client names & frozen headers, `server/src/services/whatsapp.ts` Meta Cloud API media upload and document template message dispatch with Indian phone sanitizer, idempotent runner `server/src/jobs/dailyReport.ts` using `report_log`, wired to `node-cron` at 09:00 IST & external trigger `POST /internal/cron/daily-report` with constant-time secret check, 34 passing tests)

## Decisions (do not revisit)
- Project name: Bima24 (locked)
- Auth: email + password via Supabase Auth (phone OTP needs paid SMS)
- Gemini model name: dynamic via `GEMINI_MODEL` env
- Cron: `node-cron` internal + `POST /internal/cron/daily-report` with `x-cron-secret` external trigger (Section 0.1)
- UI: Large-type senior-friendly theme (≥18sp text, ≥64dp touch targets, max 3 home buttons, no drawers/bottom tabs)
- Offline: SQLite outbox pattern with client-generated UUIDs (`clientId`) for idempotent sync
- Auditor rules: defined exclusively in `server/src/auditor/rules.ts`
- Zod schemas: single source of truth in `server/src/schemas/`, synced to mobile via `npm run sync:schemas`
- Voice: `expo-audio` with 30s automatic hard-stop; read-back plate spelled character-by-character for clarity
- Notifications & Speech: Spoken alert triggered when agent opens app / taps notification or snoozes (Expo background speech limitation respected per Section 0.2)
- WhatsApp Cloud API: Business-initiated daily report requires pre-approved template with document header inside 24h window (Section 0.3)

## Approved extra packages
- (none)

## Deployment Checklist / Environment Setup
1. Supabase: run `supabase/migrations/0001_init.sql` on live Supabase project, set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `server/.env` and `EXPO_PUBLIC_SUPABASE_URL` in `mobile/.env`.
2. Gemini AI: provide `GEMINI_API_KEY` in `server/.env` (Billing recommended for client DPDP Act compliance).
3. WhatsApp Cloud API: configure `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and pre-approved `WHATSAPP_TEMPLATE_NAME` with document header in `server/.env`.
4. External Cron: configure cron-job.org or GitHub Actions to send daily `POST /internal/cron/daily-report` with `x-cron-secret` header at 09:00 IST.
5. Android APK: run `eas build --platform android --profile production` or local build `npx expo run:android --variant release`.

## Test Summary
- `server/`: 34 unit & integration tests passing (`npm test`).
- `server/`: TypeScript strict typecheck passing with 0 errors (`npm run typecheck`).
- `mobile/`: TypeScript strict typecheck passing with 0 errors (`npx tsc --noEmit`).
