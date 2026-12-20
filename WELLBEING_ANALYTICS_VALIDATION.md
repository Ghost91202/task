# Report validation

Reports use device-local dates and Monday weeks. The current period ends at query time. Prior comparisons cover the full prior period. A completed non-break session of 60–86,400 seconds is counted once per ID on its start date. Overlapping IDs are not reconciled. A streak requires 10 minutes each day. The heatmap reads SQLite. The protection card reads an owner-specific Android ledger with up to 740 date entries. Switching accounts can make the previous ledger unavailable. Missing history cannot demonstrate zero distractions.

The screen refreshes on foreground and every minute while active. The share sheet receives the period, duration and session count only. Profile totals use UTC and separate server validation, so they can differ around midnight or before sync.

The automated tests cover calendar boundaries, leap years, repeated IDs, future starts, score caps, missing inputs, hour buckets and interrupted countdowns. Historical goal versions, split-at-midnight durations, clock tampering, multi-device duplicates, long-run power consumption and large-data latency remain unverified.

The midnight and boundary cases passed in Asia/Kolkata, America/New_York, Europe/Berlin and Pacific/Auckland. The physical a7d1104a report rendered 20 minutes across three sessions today, 32 minutes across six this week and 60 minutes across nine this month. These are observed display values only. The weekly partial score showed 45. Sharing settings returned a verification error.
