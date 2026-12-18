# 7ask Motion & Haptics Spec

All motion honors **OS Reduce Motion** (`AccessibilityInfo.isReduceMotionEnabled()`) and the user's in-app `reducedMotion` / `Comfort mode` setting (`getMotionConfig()` collapses all durations to `0ms`).

## 1. Canonical Duration Tokens (`theme/motion.ts`)

| Token | Duration | Usage |
| --- | --- | --- |
| `micro` | **120 ms** | Button press feedback, checkbox tick, tab pill slide, chip toggle |
| `standard` | **200 ms** | Card entrance, fade/scale swaps, inline disclosure |
| `sheet` | **320 ms** | Bottom sheets, modals, contextual drawers |
| `celebration` | **480 ms** | Focus completion burst, streak milestone, Bloom stage transition |

## 2. Easing, Physics & Choreography

- **Interactive controls:** Spring physics (`damping: 18`, `stiffness: 220` in Balanced mode).
- **Entrances:** Ease-out curves; never delay user taps for an animation.
- **Lists:** `40 ms` stagger per visible row (`staggerMs: 40`), capped so long lists settle quickly.
- **GPU-only rule:** Animate `transform` (`translateX`, `translateY`, `scale`, `rotate`) and `opacity` only. Avoid animating `width`, `height`, `padding`, or `margin`.

## 3. Haptic Feedback Map (`HAPTIC_MAP`)

| Event | Pattern | Trigger |
| --- | --- | --- |
| `tap` | `selectionAsync` | Tabs, chips, checkboxes, mode toggles |
| `success` | `NotificationFeedbackType.Success` | Task completed, flashcard mastered, goal reached |
| `warning` | `NotificationFeedbackType.Warning` | Destructive confirmation, limit reached |
| `sessionEnd` | `ImpactFeedbackStyle.Medium` | Focus timer completion |

All haptic calls respect `hapticsEnabled` and safely catch unsupported platforms (e.g., web).

## 4. Accessibility Requirements

- Minimum touch target: **48 dp** (`52 dp` in Comfort mode).
- Color-blind-safe status pairing: always pair color with icon or text label.
- WCAG 2.2 AA contrast baseline; **High Contrast Mode** boosts foregrounds and borders across all 6 palettes.
- Dynamic font scaling supported up to `200%`.
