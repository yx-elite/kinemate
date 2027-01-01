# @kinemate/design

The Kinemate design system: brand tokens, the Ease Curve logo, and its motion kit. The
approved designs are on [board 51 of the logo canvas](https://claude.ai/artifact/QwrDqvw2Nwgmfhs1GxfQdM).

## Exports

| Import | What it is |
| --- | --- |
| `@kinemate/design` | The React components below, plus everything from `tokens` |
| `@kinemate/design/tokens` | `palette`, `markColors`, `uiColors`, `captionColor`, `displayFont`, the 3D stage's colours (`stageLights`, `stageMaterials`, `stageGrid`, `stageMark`, `viewCube`, `backdrops`, `stageFactory`, `stageArrow`, `stageCut` and `stagePin`), the AI providers' logo colours (`providerColours`), the pastel people palette (`avatarPastels`), `over` (one colour laid over another), and the `MarkTheme`, `MarkColors`, `UiMode` and `UiColors` types |
| `@kinemate/design/styles.css` | `theme.css` and `motion.css`. Import it once, after Tailwind. |
| `@kinemate/design/assets/*` | `mark-dark.svg`, `mark-light.svg`, `mark-lime.svg` (transparent background), `icon.svg` (web app icon), `app-icon-mac.svg` and `app-icon-windows.svg` (the desktop app's icons, 1024 px: the mark in carbon on a white tile with a hairline ring; on Apple's grid with a soft shadow for macOS, and a tile of 90% of the square for Windows, as big as its neighbours, whose bigger mark stays readable at 16 px), and `banner-dark.svg` and `banner-light.svg` (an animated banner of the logo) |

`theme.css` sets `--km-carbon`, `--km-lime`, `--km-stone`, `--km-paper` and `--km-grid` on
`:root`. It also sets the app's surface and text colours from `uiColors` (`--km-bg`,
`--km-panel`, `--km-shell`, `--km-surface`, `--km-hover`, `--km-line`, `--km-line-strong`, `--km-divider`, `--km-ink`,
`--km-muted`, `--km-primary`, `--km-on-primary`, `--km-live`, `--km-on-live`, `--km-ok`, `--km-busy`, `--km-bad`, `--km-ok-dot`,
`--km-busy-dot`, `--km-bad-dot`). They
switch to dark values when `<html data-theme="dark">`, or when the system is dark and
`data-theme` isn't `light`. It also gives Tailwind the `carbon`, `lime`, `stone` and `paper` colours and the
`font-display` family, which reads `--font-display`.

## Components

All components are server components. They use no hooks and no client JavaScript.

| Component | Default size | What it shows |
| --- | --- | --- |
| `Mark` | `size` 32 | The static mark |
| `Lockup` | `markSize` 60 | The mark and the word "kinemate" in the display font |
| `Loader` | `size` 48 | Comet: a streak runs along a faint curve |
| `Intro` | `size` 120 | Graph: the curve draws on over a grid |
| `Idle` | `size` 120 | Grid draw: the grid draws on behind the mark, then leaves |
| `BrandMoment` | `markSize` 60 | The graph draws, settles, and the word slides in. 7 s loop. |
| `Explainer` | `size` 200 | A linear dot and an eased dot run side by side |

Every component takes these props:

- `theme`: `"dark"` (default), `"light"` or `"lime"`. `BrandMoment` takes `"dark"` or
  `"lime"` only.
- `className`
- `decorative`: renders `aria-hidden` instead of `role="img"` with an `aria-label`.

## Themes

The theme names the background the logo sits on.

| Theme | Background | Curve | Handles and end key |
| --- | --- | --- | --- |
| `dark` | carbon `#0B0B0C` | paper `#F5F5F4` | lime `#C6F432` |
| `light` | white `#FFFFFF` | carbon | carbon |
| `lime` | lime | carbon | carbon |

Lime never sits on white. The `light` theme has no lime, and a type check in
`src/tokens.ts` fails if one is added.

## Who owns what

| File | Owns |
| --- | --- |
| `src/tokens.ts` | Every colour and the display font |
| `src/geometry.ts` | Every path and coordinate of the mark, as SVG data in a `0 0 100 100` viewBox |
| `motion.css` | Every animation timing and keyframe, except the banners' |
| `src/banner.ts` | The animated logo banners, including their own animation |
| `src/wordmark.ts` | The word "kinemate" as outlines, generated (see below) |
| `src/app-icon.ts` | The desktop app's icons |
| `src/tiles.ts` | The drawn pictures on the background choices |

Everything else is derived from these files.

## Generated files

`scripts/build-assets.ts` writes `theme.css`, the files in `assets/`, the web app icon
`apps/web/src/app/icon.svg` and the background tiles in `apps/web/public/tiles/` from the files
above. Never edit the generated files by hand. After you change a token or
the geometry, run this command from the repo root and commit the result:

```sh
pnpm --filter @kinemate/design assets
```

`pnpm build` type-checks the package and fails if a generated file differs from what the
script would write.

## The wordmark outline

An SVG used as an image can't load web fonts, so the banners draw "kinemate" as paths.
`scripts/outline-wordmark.py` downloads a pinned copy of Unbounded, sets the word at weight
600 with -0.02em tracking, and writes `src/wordmark.ts`. Run it from the repo root after
changing the word, weight or tracking, then regenerate the assets:

```sh
uv run packages/design/scripts/outline-wordmark.py
pnpm --filter @kinemate/design assets
```

`scripts/cut-font.py` cuts a font down to one weight and a few signs, for the website (`docs/site.md`). Both take their fonts
from `scripts/font_source.py`.

## The banners

The banners play once when the page loads: on a still paper grid, the curve draws, the end
key pops, and the word rises in. Then they hold the finished lockup. Under
`prefers-reduced-motion: reduce`, they show the finished lockup straight away. The light
banner has no lime.

The root README has its own banner, a picture of the app: `docs/images/hero-light.png` and
`docs/images/hero-dark.png`. `pnpm --filter @kinemate/design assets` doesn't make it.

## Reduced motion

Each `km-` class's non-animated style is the finished frame. Under
`prefers-reduced-motion: reduce`, `motion.css` turns every `km-` animation off, so each
component shows a complete, still logo. The `Loader` then shows its curve at full opacity
and hides the streak.

The motion is plain CSS, so it runs before React hydrates the page.
