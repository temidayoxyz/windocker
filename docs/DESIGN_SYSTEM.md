# Windocker Design System

Consolidated during the overhaul. Two token layers exist by historical accident;
this document is the bridge: new work uses these tokens, legacy literals are
migrated opportunistically (not in a big-bang rewrite).

## Layers

1. **Brand tokens** — `src/brand.css` (`--windocker-*`): used by auxiliary
   panels (Onboarding, Spotlight, Windows Bridge, Settings shell).
2. **Dock runtime vars** — set inline from config in `App.tsx` (`--accent`,
   `--scale`, `--h`, `--gap`, `--pad`, `--pill`, `--chip`, `--card`, …):
   theme-dependent by design (7 dock styles). New dock tokens listed below.

## Dock tokens

| Token | Meaning | Source |
|---|---|---|
| `--h` | icon/tile height (`46px × scale`) | config `scale` 0.75–1.45 |
| `--gap` | tile gap | config `spacing` |
| `--pad` | pill internal padding | config `padding` |
| `--dock-icon-scale/-shift/-lift` | per-icon magnification transform inputs | `dockMath.ts` via App rAF loop |
| `--dock-lift-dir` | +1 top edge / −1 bottom edge | `styles.css` stage rules |
| `--preview-reserve` | permanently reserved preview-popover space (150px) | `App.tsx` vars |

New dock work must not add raw hex/rgba literals to `styles.css` when a token
above (or a new token defined here) can express the value.

## Notch (Dynamic Island) tokens

Geometry lives in `src/dynamicIsland.ts` (single source, unit-tested):
collapsed 150–260 × 38px, radius 19px bottom corners; expanded 360px wide,
height by content ≤210px, radius 20px; native window fixed 440×220.
Surface: solid `rgba(8,8,10,.97)`, 1px `rgba(255,255,255,.08)` (no top border —
flush to the screen edge), shadow `0 12px 32px rgba(0,0,0,.45)`.
Always dark regardless of dock style: the notch is a hardware-like surface.

## Motion

One spring primitive only: exact critically-damped oscillator in
`src/dockMath.ts` (`springStep`, ω in rad/s, dt clamped 50 ms, no overshoot).
Consumers: dock magnification envelope (ω=22), island shell (ω=16, shared
width/height/radius channels). CSS transitions are for humble hover fills
(≤150 ms), never for geometry that JS also animates. `prefers-reduced-motion`
snaps springs to target and disables CSS animation globally (`styles.css`).

Magnification tuning (`MAGNIFICATION_DEFAULTS`): maxScale 1.42 at amount 1.0
(user strength 0–160% multiplies the growth), range ≈2.6 icon slots sampled
across each icon with an inverted-smoothstep falloff, gaps preserved exactly,
growth re-centred between dock edges. Measured in resting layout coordinates
— see OVERHAUL_ARCHITECTURE.md invariants.

## Components

- `.app-hit > .app` — the only magnified unit; transform owned by App.tsx.
- `.tile` variants (apps/volume/…) — layout boxes; never transform-animated
  for magnification (they are the resting coordinate frame).
- Menus/tooltips/popovers share `--card`, `--line`, radius 14–16px, and the
  dock's z-order (labels 50, magnified icons dynamic 10+).
- Island controls reuse dock accent (`--accent`) with 28px circular buttons.

Known debt: ~200 hex literals remain in `styles.css` theming contexts;
auxiliary panels still use `brand.css` tokens while the dock uses runtime
vars. Unify when next touching those surfaces — do not mass-rewrite.
