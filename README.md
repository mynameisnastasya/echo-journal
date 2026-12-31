# ECHO / ЭХО — reflection across years

**Working project name, not a final cleared brand.** A digital long-term journal that brings you face to face with how your thinking changes. One original illustrated question a day, one response in your own words or voice. The same question comes back on the same calendar date in later years; answer first, then compare with your past self.

> A place to meet yourself again. Not a habit tracker, not a therapist, not a public feed.

## MVP

- Open today's illustrated reflection card; skip or answer without pressure.
- A short text or optional audio response, saved in the current browser for the prototype.
- Prior-year response starts sealed; writing a genuine new response reveals eligible past answers.
- A calendar of past and future cards, and a clearly marked fictional anniversary preview so first-time visitors understand what returning in a year means.
- User-controlled export and permanent deletion. The production product will require an independently tested private storage and restoration model before real journal use.

## Local prototype

Serve the repository from a local development server, then visit `/prototype/`. HTTPS or localhost may be required for microphone permission. The prototype is NOT a production journal; browser data can be cleared or lost. Use fictional test content only. No production database, analytics, billing or external AI integrations are configured. Never commit a real entry, recording, credential or environment file.

## Product stages

1. **Concept validation:** 30 original questions, editorial card direction, one interactive mobile flow, compare preview. Interview a small group only after permission; test if they understand and value the future reveal.
2. **Offline beta:** stable 365/366 IDs, date-aware rules, durable encrypted storage, accessible text/audio, export/import, migration and deletion tests.
3. **Secure multi-device beta:** independent review of authentication, encryption/recovery, conflict resolution, access boundaries, abuse and retention. Synthetic test accounts only until security gates pass.
4. **Launch:** validated brand and legal review, verified opt-in reminders and reliable recovery across upgrades, pricing experiment with no paid feature preventing access to or export of personal records.

See `docs/BRAND-AND-MARKET.md`, `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`, and `CLAUDE.md` as they are developed. No production or checkout is implied by a public repository.

## Development checks

Run `npm test`. The pure journal policy module and a synthetic in-memory encrypted-envelope/revision boundary are tested independently. The latter is not a running backend or authentication implementation. Production authorization, encryption/recovery, storage, conflict resolution and durable backups must be designed and tested before processing real entries.
