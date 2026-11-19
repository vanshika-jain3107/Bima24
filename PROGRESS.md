# PROGRESS

## Current slice: 5 — Local 24 h Spoken Alarm (ready to start)

## Done
- Slice 1 ✅ (commit c42f3e7, tag `slice-1`) — Foundation + Manual CRUD (login, 3-button Home, manual add form, list/search/edit, SQLite outbox, Supabase schema with RLS, Express API with auth & cron)
- Slice 2 ✅ (commit 6a3480c, tag `slice-2`) — AI Data Auditor Engine (pure validation functions, 24 unit tests, plate/phone/date/duplicate rules, `POST /api/audit`, `AuditBanner`, `Review` screen with "Apply suggestion")
- Slice 3 ✅ (commit 823e132, tag `slice-3`) — PDF & Notebook Photo Extraction (`POST /api/extract` with @google/genai structured outputs, retry on validation error, MIME & size filters, mobile capture with `expo-document-picker` & `expo-image-picker`, client-side image compression with `expo-image-manipulator`, seamless transition into `ReviewScreen`)
- Slice 4 ✅ (tag `slice-4`) — Voice-to-Record (voice recording with `expo-audio`, 30-second hard-stop timer, Hindi/Hinglish speech transcription and number extraction via Gemini `VOICE_PROMPT`, spoken read-back using `expo-speech` with letter-by-letter plate pronunciation and quick confirmation)

## Decisions (do not revisit)
- Project name: Bima24 (locked)
- Auth: email + password via Supabase Auth (phone OTP needs paid SMS)
- Gemini model name: dynamic via `GEMINI_MODEL` env
- Cron: `node-cron` internal + `POST /internal/cron/daily-report` with `x-cron-secret` external trigger
- UI: Large-type senior-friendly theme (≥18sp text, ≥64dp touch targets, max 3 home buttons, no drawers/bottom tabs)
- Offline: SQLite outbox pattern with client-generated UUIDs (`clientId`) for idempotent sync
- Auditor rules: defined exclusively in `server/src/auditor/rules.ts`
- Zod schemas: single source of truth in `server/src/schemas/`, synced to mobile via `npm run sync:schemas`
- Voice: `expo-audio` with 30s automatic hard-stop; read-back plate spelled character-by-character for clarity

## Approved extra packages
- (none)

## Known issues / TODO
- Connect real Supabase project credentials in `server/.env` and `mobile/.env`
- Provide `GEMINI_API_KEY` in `server/.env` for live production extraction

## Environment
- Local dev: Windows (Node.js v22.16.0, npm 11.4.1)
- Server: Express (port 8080)
- Mobile: Expo SDK 58 (Android package: `com.bima24.app`)

## Next 3 steps
1. Implement local alarms with `expo-notifications` (`mobile/src/lib/alarms.ts`) scheduled at agent's `alert_time` the day before renewal
2. Connect TTS readout screen in `due.tsx` for spoken renewal read-back
3. Implement snooze loop (1 hour) and OEM battery optimization guidance screen
