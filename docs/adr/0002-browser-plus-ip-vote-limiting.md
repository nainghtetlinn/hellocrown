# Browser Gate + IP Cap for Unauthenticated Voting

**Voters** do not create accounts or enter voter codes. Normally, the UI allows a single **Ballot** per browser so voters perceive voting as one-time (with no "remaining votes" counter shown). If a voter clears browser data to bypass the browser check, the server enforces a hard cap of 3 **Ballots** per raw IP address per **Event**, rejecting the 4th and counting every accepted ballot as a valid vote.

## Considered Options

- **One-time voter codes / QR slips**: cryptographically prevents repeat voting and works cleanly on shared campus Wi-Fi, rejected because distribution overhead is unnecessary for this event's security needs.
- **Account / student-email verification**: rejected because **Voters** must not be required to sign up or log in.
- **Strict 1 Ballot per IP**: rejected in favor of a 3-Ballot ceiling so the app allows occasional retries/shared devices while still capping repeat submissions after clearing browser data.
- **Hashed IP storage**: unnecessary complexity because raw IP addresses are removed when the **Admin** deletes the **Event** after winners are announced.

## Consequences

- Shared university Wi-Fi NAT is an accepted trade-off: the organizer explicitly does not require hard Sybil protection beyond the IP cap.
- IP-based capping is a pragmatic deterrent, not a guarantee against switching networks or VPNs.
