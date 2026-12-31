# ECHO / ЭХО — reflection across years

**Working project name, not a final cleared brand.** A digital long-term journal that brings you face to face with how your thinking changes. One original illustrated question a day, one response in your own words or voice. The same question comes back on the same calendar date in later years; answer first, then compare with your past self.

> A place to meet yourself again. Not a habit tracker, not a therapist, not a public feed.

## MVP

- Open today's illustrated reflection card; skip or answer without pressure.
- A short text or optional audio response. The public demo takes fictional text only and keeps it in the memory of the open tab.
- Prior-year response starts sealed; writing a genuine new response reveals eligible past answers.
- A calendar of past and future cards, and a clearly marked fictional anniversary preview so first-time visitors understand what returning in a year means.
- User-controlled export and permanent deletion. The production product will require an independently tested private storage and restoration model before real journal use.

## Local prototype

Serve the repository from a local development server, then visit `/prototype/`. The prototype is NOT a journal. Use fictional test content only. No production database, analytics, billing or external AI integrations are configured. Never commit a real entry, recording, credential or environment file.

What the demo does with input, on any address including localhost:

- **Answers** live in the memory of the open tab. A reload or closing the tab erases them. The page does not read or write `localStorage`, `sessionStorage`, IndexedDB, cookies or caches.
- **Records of the first prototype version** may still be in a visitor's browser under `echo-journal.prototype.v1`. The page never reads, changes, exports or deletes them, and Settings says so.
- **Voice** is a disabled button with an explanation. There is no recording code and no microphone request.
- **Network:** the page loads itself and `questions.js`. A Content Security Policy in the page blocks requests, form submissions and outside resources.
- **Download** in Settings saves the answers of this tab to a plain JSON file, only when the visitor presses the button.
- **Returning after a year** is shown in the "Пример" section with two fictional answers.

## Question catalog

`prototype/questions.js` holds 366 original Russian questions, one per calendar date, keyed by `MM-DD`. February 29 has its own question, so no other date shifts in leap years.

- The original 30 questions are unchanged and keep their first dates, 01-01 to 01-30. Before this version they repeated in a 30-day cycle across the rest of the year.
- The first answer on a date pins its question, so an anniversary never compares answers to two different questions. This rule and the old 30-day cycle live in `lib/question-history.mjs` as pure functions with tests, for a future local repository. The demo keeps no history and does not use them.
- Do not move ids or change the meaning of a published question. `tests/questions.test.mjs` checks ids, uniqueness, the frozen original 30 and leap-day behaviour.

## Product stages

1. **Concept validation:** 366 original questions, editorial card direction, one interactive mobile flow, compare preview. Interview a small group only after permission; test if they understand and value the future reveal.
2. **Offline beta:** isolated origin, date-aware rules, durable encrypted storage, accessible text/audio, export/import, migration and deletion tests.
3. **Secure multi-device beta:** independent review of authentication, encryption/recovery, conflict resolution, access boundaries, abuse and retention. Synthetic test accounts only until security gates pass.
4. **Launch:** validated brand and legal review, verified opt-in reminders and reliable recovery across upgrades, pricing experiment with no paid feature preventing access to or export of personal records.

See `docs/BRAND-AND-MARKET.md`, `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`, and `CLAUDE.md` as they are developed. No production or checkout is implied by a public repository.

## Development checks

Run `npm test` (no packages to install). The smoke test fails if the demo page starts using a storage, microphone or network API. The pure journal policy module and a synthetic in-memory encrypted-envelope/revision boundary are tested independently. The latter is not a running backend or authentication implementation. The planned order for backup, restore, sign-in and a separate origin is in `docs/ARCHITECTURE.md`, section 7. The code from that plan is two separate proofs of concept, both for synthetic records only. `labs/browser-backup/` is a browser page for trying a random recovery key, an encrypted file and a restore with explicit conflict choices; its format and limits are in the README there. `lib/encrypted-backup.mjs` is a proof of concept that encrypts synthetic text entries and checks them on the way back. It runs in Node only, is not connected to the demo, carries audio references but no audio, and has had no independent security review. Its tests derive real scrypt keys, so `npm test` takes about ten seconds and up to about 512 MB of memory. Production authorization, encryption/recovery, storage, conflict resolution and durable backups must be designed and tested before processing real entries.
