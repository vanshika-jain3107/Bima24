
# Bima24 — AI Assistant Rules

## Product in one paragraph
Mobile-first insurance policy tracker for a non-tech-savvy Indian general insurance agent (smartphone only). Capture policies via PDF, photo (printed or handwritten notebook) or voice; validate with an "AI Data Auditor"; alert 24 h before expiry via local spoken alarm and a daily WhatsApp .xlsx. Repo has `mobile/` (Expo) and `server/` (Express). Read PROGRESS.md before doing anything.

## Hard rules (never break)
1. ONLY use packages listed in VIBE_CODING_GUIDE.md §2.1. If you think another is needed, STOP and ask.
2. Never invent APIs. If unsure about an Expo/Supabase/Gemini/WhatsApp API signature, say "I am not sure" and ask me to paste the docs page, or read node_modules type definitions. Do not guess method names.
3. TypeScript `strict: true`. No `any`, no `@ts-ignore`, no `as unknown as X` to silence errors. Use `unknown` + Zod parsing at every boundary (API input, Gemini output, SQLite rows, env).
4. Secrets: GEMINI_API_KEY, WHATSAPP_TOKEN, SUPABASE_SERVICE_ROLE_KEY exist ONLY in `server/`. Never reference them in `mobile/`. Only `EXPO_PUBLIC_*` values are allowed in the app, and only the Supabase anon key.
5. The mobile app NEVER calls Gemini or WhatsApp directly.
6. Auditor rules are defined only in `server/src/auditor/rules.ts`.
7. Gemini model name comes only from `env.GEMINI_MODEL`.
8. All dates are stored as `date` (YYYY-MM-DD) in IST semantics. Use date-fns / date-fns-tz with `Asia/Kolkata`. Never use `new Date("YYYY-MM-DD")` for date-only logic (timezone bug).
9. Every UI string goes through i18n keys with hi, hinglish and en entries. No hardcoded visible text.
10. Do not refactor, rename or "improve" files outside the current slice.
11. Do not add features outside the current slice or on the Non-Goals list (no commissions, GST, multi-user, payments, iOS, web).

## UI rules
- Senior-friendly: body text ≥ 18, buttons ≥ 64 dp high, one primary action per screen, text label on every icon, no nested menus, no modals stacked on modals, no gestures-only actions (swipe) without a visible button.
- Max 3 actions on Home. Do not add tabs, drawers, or settings pages.
- Use NativeWind classes; no inline style objects except for dynamic values; no new UI library.
- Every async screen needs: loading state, empty state, error state with a "Try again" button, and an offline state.

## Code standards
- Files: `kebab-case.ts`; React components `PascalCase.tsx`; hooks `useThing.ts`; Zod schemas `thingSchema`, types via `z.infer`.
- DB columns snake_case; TS fields camelCase; map at the repository boundary only.
- Functions < 50 lines; no default exports except Expo Router screens.
- Errors: server returns `{ error: { code, message, details? } }` with correct HTTP status. Never leak stack traces or raw upstream (Gemini/WhatsApp) errors to the client.
- Mobile network calls go through `src/lib/api.ts` (timeout 20 s, 2 retries with backoff on network/5xx, never retry non-idempotent POSTs without an idempotency key).
- Offline: writes go to the SQLite outbox first, then sync. Never block the UI on the network. Never lose a draft on failure.
- No `console.log` in committed code; use pino on server and a tiny `log()` helper on mobile.
- Never log phone numbers, client names, or full vehicle numbers. Mask: `98******45`, `RJ14****34`.

## Forbidden shortcuts
- Disabling RLS "just to test". Using the service role key from the client.
- Hardcoding the cron to UTC without converting to IST.
- Parsing Gemini output with regex or `JSON.parse` without Zod validation.
- Swallowing errors with empty `catch {}`.
- Storing the WhatsApp number or tokens in AsyncStorage/SQLite.
- Mocking away the thing being tested so tests pass.

## Workflow
- Work only on the slice named in my prompt. Before coding, list the files you will create/modify and wait for nothing; then do it.
- After coding: run `npx tsc --noEmit` (and `npm test` in server), fix all errors, then summarize what changed and what to manually verify.
- Update PROGRESS.md at the end of every slice.
