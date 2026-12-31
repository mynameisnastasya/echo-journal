# ECHO: development agreement

This is an experimental public source repository for a private-by-design reflection app. Project name is provisional; do not claim a trademark is available. No real customer records, audio, private URLs, credentials, user secrets, API keys, device identifiers, or personal content may enter Git history, model prompts, issue logs, demos, or telemetry. Create synthetic fixtures only.

## User experience invariants
- Stable original daily question by month/day in future years; leap day has a separate identity and no forced duplicate. Date semantics must be explicit for travel, missed entries and changes of time zone.
- Preserve a non-judgmental daily ritual. No mandatory streaks, guilt or clinical claims. A skip must not silently unlock an old answer. Do not reveal earlier content before a new entry is committed; distinguish UX sealing from actual cryptographic/time-lock guarantees.
- Text and local recording are alternatives, never record without explicit interaction and permission. No automatic third-party transcription; future transcription requires opt-in and a secure processing design.
- Export and delete remain available without a paid subscription; describe real limitations honestly. Never promise data durability before tested backup/restore.

## Workflow for Claude Code Opus
1. Read product and architecture docs and actual source. Run test suite (Node test; browser viewport and keyboard QA when available). Review scope and current failures. Give evidence and identify assumptions.
2. Use separate non-overlapping agents for (a) independent UX/brand evaluation (b) independent date and storage threat-model review. Ask for actionable findings, not vague polishing. Start implementation on a feature branch/worktree; no push to main or production deployment from an agent without root verification.
3. Choose one highest-impact improvement: daily answer + reveal ordering, durable export/import and recovery, or accessible voice UX. Show before/after and tests with synthetic data. Do not add paid integrations, recurring spend, migrations against actual storage, or public release of a real diary.
4. Record source files changed, test results, known limitations, and the next concrete milestone; do not claim tests run if unsupported.

## Acceptance checks
- At 390 px and desktop: card open, answer, deliberate seal, anniversary demo, calendar navigation, text legibility, focus, keyboard and reduced motion.
- Written/voice answer only, rejects empty response; no previously sealed response appears before annual re-answer; leap/year boundaries consistent.
- Export contains every owned test entry/voice reference or explicitly explains omitted media, deleting removes local payloads, reloading doesn't resurrect deleted entries. Microphone rejection retains text functionality.
- Production sync and backup remain blocked until auth, encryption, data deletion and restoration are tested separately. No external calls carrying journal data.
