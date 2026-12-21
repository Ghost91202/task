# Window Shield · SM-E556B physical retests

20 December 2026, Android 16 (API 36), 1080 × 2400, physical USB device. The owner enabled Window Shield. All candidates use the QA certificate and are installed in place. A full-screen block uses the existing Smart Shield overlay. A mixed window uses a separate embedded touch surface.

## 4c1279bb · failed

The first restricted YouTube bottom pane measured 1080 × 1189 pixels. Its cover measured only 978 × 1077. On swap the top pane and cover matched. A Calculator control was visible alongside it. The initial pop-up matched at 710 × 930, but growing the task to 860 × 1480 left the cover at 710 × 930. Both an input-frame observation and a local sample of the cover color confirmed the gap. Evidence is under window-4c1279bb.

## f0b408a3 · partial

The service now bypasses cached Android window metadata and relays size changes to the existing window host. YouTube fullscreen and Calculator controls passed. YouTube pop-up matched after launch, enlargement, shrink and movement. The OS enforced a minimum width of 577 pixels when asked for 510. Both full-screen returns passed. Two split layouts had no embedded cover. Re-entry reused window ID 802, but the association was dropped while Calculator was foreground. See window-f0b408a3/measurements.jsonl and idtest.log.

## Measurement limits

The probe compares the visible target's Android input frame with the embedded cover's frame and checks for a separate Calculator window. A matching frame after settling cannot establish immediate blocking during transitions, playback suppression or every possible touch behavior. These checks do not type into other apps, send messages, start payments or change device security. Generated test combinations are not counted as executions.
