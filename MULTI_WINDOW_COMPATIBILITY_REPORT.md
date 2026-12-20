# Samsung multi-window compatibility

Smart Shield uses Android usage events to track resumed package and component pairs. Android may omit paused video, window bounds or task identity. A display-wide overlay yields when the observed set includes an allowed window. Smart Shield cannot selectively close one pane. This leaves a restricted app accessible in some configurations. A mixed-window observation is diagnostic only.

The earlier SM-E556B build 3db1c49c allowed Calculator in split view and pop-up over Settings. Chrome continued playing in PiP. Two restricted panes triggered an overlay, with no proof of full touch coverage. See qa/fortress/FORTRESS_PHYSICAL_DEVICE_TEST_REPORT.md for original evidence. These results do not validate later builds.

The Kotlin suite exercises 3,072 combinations of observed panes, restrictions and pause events. It verifies decisions given input events. It cannot verify which events Samsung sends. Cloned apps, secondary displays, DeX, Edge panel, notifications and launch widgets require independent runs.

## Physical run on a7d1104a

On Samsung SM-E556B API 36 the existing YouTube selection retained a 15-minute limit and manual blocking. Both split positions with Calculator exposed YouTube. In freeform mode a resize to Rect(100,320–810,1250) left both resumed apps visible with no Shield overlay. Simply requesting a fullscreen launch did not remove freeform mode. Exiting a split with YouTube on top restored fullscreen and the overlay. All five fullscreen YouTube samples during switching showed the overlay. The five Calculator samples were clear. Evidence is in qa/fortress/intelligence. No claim is made about intervals between samples.

## Retest on c8ce5c2b

The updated notification warned on both split positions, freeform and a resized 710 × 930 window. Each returned limitedWarning=1 with service=1 and overlay=0. Fullscreen restoration twice produced limitedWarning=0 and overlay=1. Warning delivery passed. Restriction enforcement failed in all four mixed layouts. The warning protects the user's ability to understand the gap. It cannot prevent use. Source evidence is qa/fortress/intelligence/final-mixed.log.

The intermediate build showed the YouTube overlay while a separate allowed Chrome video played in PiP. This does not test a restricted PiP player. The test PiP was closed and the temporary USB port mapping removed.
