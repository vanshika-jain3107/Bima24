# PROGRESS

## Current slice: 2 — AI Data Auditor Engine (ready to start)

## Done
- Slice 1 ✅ — Foundation + Manual CRUD (login, 3-button Home, manual add form, list/search/edit, SQLite outbox, Supabase schema with RLS, Express API with auth & cron)

## Decisions (do not revisit)
- Project name: Bima24 (locked)
- Auth: email + password via Supabase Auth (phone OTP needs paid SMS)
- Gemini model name: dynamic via `GEMINI_MODEL` env
- Cron: `node-cron` internal + `POST /internal/cron/daily-report` with `x-cron-secret` external trigger
- UI: Large-type senior-friendly theme (≥18sp text, ≥64dp touch targets, max 3 home buttons, no drawers/bottom tabs)
- Offline: SQLite outbox pattern with client-generated UUIDs (`clientId`) for idempotent sync
- Zod schemas: single source of truth in `server/src/schemas/`, synced to mobile via `npm run sync:schemas`

## Approved extra packages
- (none)

## Known issues / TODO
- Fill real Supabase URL/keys in `server/.env` and `mobile/.env`
- Apply `supabase/migrations/0001_init.sql` to your Supabase project dashboard

## Environment
- Local dev: Windows (Node.js v22.16.0, npm 11.4.1)
- Server: Express (port 8080)
- Mobile: Expo SDK 58 (Android package: `com.bima24.app`)

## Next 3 steps
1. Implement Auditor pure functions with comprehensive unit tests (`server/src/auditor/audit.ts` & `audit.test.ts`)
2. Expose `POST /api/audit`
3. Build the mobile Review screen with `AuditBanner` and one-tap "Apply suggestion"
