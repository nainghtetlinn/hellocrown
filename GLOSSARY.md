# HelloCrown

Online voting platform for university fresher welcome events, where unauthenticated voters cast ballots for event titles managed by a single administrator.

## Language

**Event**:
A university fresher welcome voting occasion (such as "2026-2027 Fresher Welcome") that owns its **Candidates**, **Titles**, **Votes**, voting state (`Open` or `Closed`), and an optional automatic end time. Its **Candidates** and **Titles** can be created, edited, reordered, or deleted whenever voting is `Closed`; deleting the **Event** itself removes everything inside it.

**Candidate**:
A fresher competing in an **Event**, identified by name, photo, unique-per-**Event** roll number, and binary gender (`Male` or `Female`).
_Avoid_: Fresher, contestant, nominee

**Title**:
An award category scoped to an **Event** (such as `King`, `Queen`, `Prince`, `Princess`, `Mr. Popular`, `Ms. Popular`, or a custom title) that restricts eligibility to either `Male` or `Female` **Candidates**.
_Avoid_: Award, category, crown

**Voter**:
An unauthenticated participant who submits a **Vote** for an **Event**.
_Avoid_: User, student, member

**Vote**:
A single **Voter** submission for an **Event** containing one **Title Choice** for every **Title** that has at least one eligible **Candidate**. Individual **Candidate** and **Title** tallies count **Title Choices**, not **Votes**.
_Avoid_: Ballot, submission, form

**Title Choice**:
A single selection within a **Vote** pairing one **Title** with an eligible **Candidate**. A **Voter** may pick the same **Candidate** for multiple eligible **Titles** on the same **Vote**.
_Avoid_: Pick

**Admin**:
The single authorized organizer who manages **Events**, **Candidates**, **Titles**, and voting availability, and views private vote counts.
_Avoid_: Moderator, staff, superuser

**Featured Event**:
The single **Event** explicitly selected by the **Admin** to appear on the public voting page.
_Avoid_: Active event, current event, default event
