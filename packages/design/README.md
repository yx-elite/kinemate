# @kinemate/design

The Kinemate design system: brand tokens, the Ease Curve logo, and its motion kit. The
approved designs are on [board 51 of the logo canvas](https://claude.ai/artifact/QwrDqvw2Nwgmfhs1GxfQdM).

## Exports

| Import | What it is |
| --- | --- |
| `@kinemate/design` | The React components below, plus everything from `tokens` |
| `@kinemate/design/tokens` | `palette`, `markColors`, `captionColor`, `displayFont`, and the `MarkTheme` and `MarkColors` types |
| `@kinemate/design/styles.css` | `theme.css` and `motion.css`. Import it once, after Tailwind. |
| `@kinemate/design/assets/*` | `mark-dark.svg`, `mark-light.svg`, `mark-lime.svg` (transparent background) and `icon.svg` (app icon) |

`theme.css` sets `--km-carbon`, `--km-lime`, `--km-stone`, `--km-paper` and `--km-grid` on
`:root`. It also gives Tailwind the `carbon`, `lime`, `stone` and `paper` colours and the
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
| `motion.css` | Every animation timing and keyframe |

Everything else is derived from these three files.

## Generated files

`scripts/build-assets.ts` writes `theme.css`, the files in `assets/`, and the web app icon
`apps/web/src/app/icon.svg` from `src/tokens.ts` and `src/geometry.ts`. Never edit the
generated files by hand. After you change a token or
the geometry, run this command from the repo root and commit the result:

```sh
pnpm --filter @kinemate/design assets
```

`pnpm build` type-checks the package and fails if a generated file differs from what the
script would write.

## Reduced motion

Each `km-` class's non-animated style is the finished frame. Under
`prefers-reduced-motion: reduce`, `motion.css` turns every `km-` animation off, so each
component shows a complete, still logo. The `Loader` then shows its curve at full opacity
and hides the streak.

The motion is plain CSS, so it runs before React hydrates the page.
