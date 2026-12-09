# Changelog

All changes from the mechanics update (`THINK_FIRST_MECHANICS.md`). The visual design is unchanged; new pieces are built from existing components (see `AUDIT.md`, "Needs design").

## Milestone 0: audit and foundations

- `AUDIT.md`: current mechanics, new rules, files, reused UI, Needs design, wrong assumptions, migration plan.
- `src/lib/thinkfirst/config.ts`: every tunable from Section 4.
- `src/lib/thinkfirst/types.ts`: the data model from Section 5 plus the stored state.
- `src/lib/thinkfirst/time.ts`: local dates and an injectable clock (demo time travel).
- `src/lib/thinkfirst/events.ts`: append-only event log with ids; replaying an id never double-counts.
- Vitest 4 (`npm test`) and `npm run typecheck`. Vitest 5 needs `@types/node` 22+, the repo uses 20, so 4 is pinned.
- `zod` added as a direct dependency.
