# Temporary access

Passes use wall time. The Android ledger charges the full grant immediately, shares the day's usage across profiles for the same owner, caps a grant at local midnight and stores its expiry separately from the underlying rules. A configured group pass applies to verified targets. The default policy permits three requests, up to 300 seconds each, 900 seconds per day and a 1,800-second cooldown after expiry.

Twelve Kotlin policy checks passed. They cover default caps, remaining and exhausted shares, request count, the instant a cooldown ends, midnight, sub-30-second remainders, presets and custom durations. They do not exercise Android persistence. The original physical one-minute exception on 3db1c49c predates this implementation.

Open risks include manual clock changes, interrupted persistence, cooldowns across time zones and emergency stop. Usage-only charging, trusted approval and server-enforced commitments are unavailable.

## Physical run on a7d1104a

On SM-E556B the first pass showed 15 minutes remaining and 0/3 requests. The 30-second option was selected. See qa/fortress/intelligence/pass.log. The request was tapped at 11:43:11 IST. The app stayed resumed. The overlay was absent through 11:43:41 and returned at 11:43:42 without an application switch. This consumes one request and 30 seconds of the real daily budget. The actual delay has one-second sampling uncertainty.

## Retest on c8ce5c2b

The new APK displayed the original next-request time of 12:13 pm, one 30-second grant and one emergency exit in Reports. Emergency stop removed service and overlay. Returning to 7ask respected that stop. Manual protection was then restored. The new code retains usage events during long active passes. The real cooldown was respected, so a new long pass has not been verified on this build.
