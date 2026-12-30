# Pause-to-Edit Roster Policy with Per-Entity Gender Lock

**Candidates** and **Titles** can be created, edited, reordered, and deleted whenever an **Event** is not `open` (`draft`, `scheduled`, or `closed`), and are locked only while voting is actively `open`. Once a specific **Candidate** or **Title** has at least one recorded **Title Choice**, its gender cannot be changed (`GENDER_LOCKED`), though other fields remain editable; deleting it permanently cascade-deletes its **Title Choices** after an explicit warning while keeping parent **Vote** records intact.

## Considered Options

- **Permanent roster lock once voting ever opens (`hasOpenedVoting` latch)**: we did this originally, and dropped it, because organizers sometimes need to add, fix, or remove **Candidates** or **Titles** after voting has already started by pausing the **Event**.
- **Unrestricted live editing while `open`**: rejected so **Voters** don't routinely collide with a changing **Vote** form mid-submission; pausing voting first makes edits explicit while still keeping stale-tab validation (`INCOMPLETE_VOTE` / `INVALID_CHOICE`).
- **Soft-delete / archiving or blocking deletes with votes**: rejected in favor of hard deletion with cascade-deleted **Title Choices** and a clear vote-loss confirmation dialog so the data model stays simple.
- **Allowing gender changes after votes exist**: rejected because results match **Candidates** to **Titles** by gender, which would silently orphan recorded **Title Choices**.
- **Cascading empty parent `Vote` rows on delete**: rejected so previously accepted submissions continue to count toward the per-IP **Vote** cap and event-level **Vote** record.

## Consequences

- `events.has_opened_voting` is removed; `isRosterLocked` becomes purely `resolveEventStatus(input, now) === "open"`.
- A **Voter** who keeps a voting tab open across a close → edit → reopen cycle receives an `INCOMPLETE_VOTE` or `INVALID_CHOICE` error, triggering a refresh prompt to load the updated roster.
- Deleting every voted **Title** or **Candidate** can leave a **Vote** row with zero **Title Choices** that still counts toward the IP cap and event-level **Vote** total.
