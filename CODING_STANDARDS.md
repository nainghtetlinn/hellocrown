# Coding Standards

Judgement-call conventions checked during code review. Mechanical checks (formatting, import ordering, recommended lint rules, and types) are enforced by Biome (`pnpm lint`) and TypeScript (`pnpm typecheck`).

## Domain Types & Invariants

- Reuse exported domain types (e.g., `EventManualState`, `EventStatus`, `Gender`) instead of re-spelling string literal unions inline.
- Derive voting-window and roster-lock checks through `resolveEventStatus` and `isRosterLocked` (`src/lib/events/state-machine.ts`) instead of repeating window boolean predicates.
- Use `GLOSSARY.md` terms consistently in UI copy, identifiers, and tests (`Event`, `Candidate`, `Title`, `Voter`, `Ballot`, `Title Choice`, `Admin`, `Featured Event`).

## Shared Helpers

- Put datetime formatting, `datetime-local` conversion, and schedule-window validation in `src/lib/events/datetime.ts` rather than duplicating helpers across admin client components.
- Validate and lowercase UUID inputs with `normalizeUuid` (`src/lib/uuid.ts`) instead of copying `UUID_RE`.
- Extract shared UI primitives (badges, selects, date fields) once the same structure appears in two or more places.

## Server Actions & Auth Boundaries

- Return only fields callers actually read from Server Actions when the client triggers `router.refresh()`.
- Call `router.refresh()` after a client mutation changes state read by a parent Server Component (e.g., voted cookie or voting status), not just local feedback state.
- Guard every admin mutation and Server Action with `requireAdmin` / `runAdminEventAction` (or `runAdminRosterAction`) — never rely on proxy middleware alone.
- Keep public read DTOs strictly free of private/tally fields (`ballotCount`, `voteCount`, `voterIp`, remaining IP allowance).
- Gate non-voting public data (`draft`/`closed` rosters) inside the service query, not only in page components.
