# Manual Voting Start with Optional Auto-Close End Time

An **Event** only has two states (`open` and `closed`) and no longer supports scheduled start times or a hidden manual override layer. Voting is always started manually by the **Admin**—with an optional future end time for automatic closing—and can be closed manually at any time.

## Considered Options

- **Keep `startsAt` + `endsAt` with an explicit `Manual` vs `Scheduled` mode switcher**: rejected because organizers open fresher welcome voting live on cue rather than on a fixed start timestamp, so `startsAt` adds complexity and pre-launch promise drift without much value.
- **Remove all timestamps (pure manual ON/OFF)**: rejected because an optional end time still provides hands-free closing at the end of an event and powers the live closing countdown for **Voters**.
- **Keep a third `draft` state (`draft` → `open` ↔ `closed`)**: rejected in favor of a simpler two-state model (`open` / `closed`). When `closed` with no end time, the public page shows a neutral *"Voting is currently closed. Check back soon."* message instead of assuming voting has permanently ended.

## Consequences

- `events.starts_at`, `events.manual_state`, and the `event_manual_state` enum are replaced by `events.is_open` (`boolean NOT NULL DEFAULT false`, backfilled from `manual_state = 'open'`) plus the existing nullable `events.ends_at`.
- Effective status is purely `isOpen && (endsAt === null || now < endsAt) ? "open" : "closed"`.
- Manual close clears `ends_at` so no stale end time lingers; automatic close once `now >= ends_at` preserves `ends_at` so Admin and **Voter** views can display when voting ended.
- New **Events** start `closed` with no schedule inputs on `/admin/create`, and the public page no longer renders a pre-open countdown.
