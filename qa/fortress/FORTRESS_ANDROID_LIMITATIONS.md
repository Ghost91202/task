# Android coverage limits

## Samsung interactive update · 20 December 2026

[Samsung test evidence](FORTRESS_PHYSICAL_DEVICE_TEST_REPORT.md) confirms the split, pop-up and PiP limitations. Close PiP and use one app fullscreen. Never describe a running service as proof that every window is protected.

## Earlier observations

7ask · 20 December 2026 · **NO-GO**

The standard source uses Usage Access, notifications and a user-authorized display overlay. It does not require Accessibility. A running service cannot prove that a specific pane is blocked. The dashboard warns about split screen, pop-ups and PiP.

- A display-wide overlay yields when any detected pane is allowed or exempt. A restricted pane may remain usable. Return to one full-screen app and reopen the target to recheck.
- Paused PiP may continue playing. Close the player before focus. Identical activity instances and missing or delayed usage events can make window state ambiguous.
- Long idle intervals can exceed the recent event history. Recheck after lock, restart, break expiry or a permission change. Force-stop and permission removal remain effective.
- The separate advanced source is not certified. No reliable Shorts, Reels, feed, VPN, website, network or location enforcement was established. No cross-profile guarantee applies.
- The guided matrix does not cover every OEM launch path. Additional review includes app drawer, widgets, search and assistant, cloned apps, notification history, lock-screen launches and work profiles.
