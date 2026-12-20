# Focus sharing review

The proposed migration 20261220000200_focus_profile_consent.sql adds per-owner rows with a private default and owner-only RLS. Signed-in readers use focus_profile_summary. No choice means no output. Today, week, month, monthly session count and expiring study presence have separate audiences. The function checks blocks, profile privacy, minor status and relationship or recent common-room membership. Presence also depends on existing study status visibility. The profile clears failed responses and expires cached results. This is polling, with a delay after revocation.

No remote migration was applied. No production credentials, live consent changes or cross-account reads were used. This review covers the new path only. Existing status, profile totals, view grants and base-table access require a separate effective-permissions audit. The implementation cannot establish global privacy until that audit passes.

Before deployment verify anonymous denial, owner-only CRUD including owner reassignment, missing consent, blocked users in both directions, minors, private profiles, unrelated viewers, friendships, stale room membership, revocation while offline, expiration and direct table/API access with isolated accounts. Do not enable public sharing until those checks pass.

On the final device run all five audience selectors loaded as Only me. No audience was changed. A successful settings read does not verify effective access by other accounts. The exact remote schema version remains unverified.
