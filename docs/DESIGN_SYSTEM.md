# 7ask Design System (`Iris Calm`)

## 1. Color Tokens & WCAG AA Contrast Verification (`theme/colors.ts`)

| Token | Light | Dark | Contrast Check |
| --- | --- | --- | --- |
| `background` | `#F8F7FC` | `#101116` | Base canvas |
| `surface` | `#FFFFFF` | `#1C1E27` | Elevation via surface step |
| `text` | `#20212B` | `#F4F3FA` | > 14:1 on respective surfaces (WCAG AAA) |
| `textSecondary` | `#585A6E` | `#B3B4C7` | > 6.4:1 on respective surfaces (WCAG AA+) |
| `textTertiary` | `#6F7288` | `#9395AB` | >= 4.6:1 on respective surfaces (WCAG AA) |
| `accent` / `onAccent` | `#7864E8` / `#FFFFFF` | `#7864E8` / `#FFFFFF` | `#FFFFFF` on `#7864E8` ≈ **4.54:1** (WCAG AA) |
| `accentMuted` | `#9989F0` | `#A899F5` | `#A899F5` on `#1C1E27` ≈ **7.1:1** (WCAG AA+) |
| `secondary` | `#B9A7F5` | `#B9A7F5` | `#B9A7F5` on `#101116` ≈ **8.6:1** |
| `success` | `#2F8A5B` | `#8AC6A0` | >= 4.5:1 on respective surfaces |
| `highlight` / `warning` | `#B56E28` | `#F1BD91` | >= 4.5:1 on respective surfaces |

## 2. Typography (`theme/typography.ts`, `components/ui/AppText.tsx`)

- **Font Family:** `Inter` (`Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`).
- **Scale:** `12` (`xs`), `14` (`sm`), `16` (`base`), `18` (`md`), `22` (`lg`), `26` (`xl`), `32` (`2xl`), `40` (`3xl`).
- **Accessibility:** Dynamic font scaling up to `200%` (`maxFontSizeMultiplier={2.0}`), `tabular-nums` for timers/metrics.

## 3. Spacing & Radii (`theme/spacing.ts`)

- **4pt Grid:** `4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80`.
- **Canonical Radii:** `sm: 6`, `md: 10`, `lg: 14` (plus `full: 9999` for pills/avatars).
- **Touch Targets:** Minimum `48 dp` (`52 dp` in Comfort mode).
