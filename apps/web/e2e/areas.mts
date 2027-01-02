/**
 * The areas of the app that browser tests cover, and which files belong to which areas.
 *
 * Every browser test carries at least one area as a tag, such as `{ tag: ["@motion", "@chat"] }`.
 * `pnpm e2e:changed` turns the files you changed into areas with `areasOf`, and runs only the tests
 * of those areas. `pnpm lint` fails when a test has no area (scripts/check-e2e-areas.mts).
 */

/** Every area, with what its tests cover. */
export const AREAS = {
  "@home": "Home, workspaces and their modules, the side panel, the profile menu",
  "@welcome": "The first start: your name, the AI and your first machine",
  "@settings": "Every Settings page: theme, language, AI, usage, voice, workspaces, local copies",
  "@model": "Import, processing and the Model page: the 3D view, parts, views, placement",
  "@design": "The Design and the Change page, where Kinora makes a machine (a trial)",
  "@look": "The Look page: light, background, materials, quality",
  "@motion": "The Motion page: the timeline, the cycle, moves and the tour",
  "@chat": "Kinora: the chat, its questions, runs, history and skills",
  "@sharing": "The Share window, the file it saves, and the page inside that file",
  "@versions": "Saving versions, the Versions page and its history",
  "@teamwork": "Building: the lock, teammates and what they see",
  "@library": "The Library: its machines, their downloads and their details",
  "@guide": "Getting started: the sample machine, its recorded run and the card that leads through it",
  "@desktop": "The desktop app's top row: its tabs, and the room for the window's buttons",
} as const;

export type Area = keyof typeof AREAS;

/** Tags that are not areas. `@local` tests need this Mac only, `@share` tests also run on a network share. */
export const OTHER_TAGS = ["@local", "@share"];

/** Every area: for a change in a place all of the app shares. */
const ALL = "all";
/** No area: a change no browser test can see, such as the docs or a unit test. */
const NONE: Area[] = [];

const web = "apps/web/";
const src = `${web}src/`;
const app = `${src}app/`;
const api = `${app}api/`;
const moduleApi = `${api}workspaces/[id]/modules/[module]/`;
const parts = `${src}components/`;

/**
 * Where a file belongs, by the start of its path from the repo root. The longest start that fits
 * wins, so a folder can be split finer below. A file under `apps/web` or `packages` that fits no
 * start is shared by all areas; any other file, such as the docs, belongs to none.
 */
const MAP: Record<string, Area[] | typeof ALL> = {
  // Shared by every page.
  [web]: ALL,
  "packages/": ALL,
  "packages/library/": ["@guide", "@library"],
  "packages/library/pictures/": NONE,
  "package.json": ALL,
  "pnpm-lock.yaml": ALL,
  "pnpm-workspace.yaml": ALL,
  ".node-version": ALL,
  "uv.lock": ALL,
  "pyproject.toml": ALL,
  ".python-version": ALL,

  // Not seen by browser tests.
  [`${web}scripts/`]: NONE,
  [`${web}AGENTS.md`]: NONE,
  [`${web}CLAUDE.md`]: NONE,
  [`${web}eslint.config.mjs`]: NONE,
  [`${web}components.json`]: NONE,
  [`${src}app/brand/`]: NONE,

  // The page inside a shared file. It also draws the preview in the Share window.
  [`${web}share-player/`]: ["@sharing"],

  // Pages.
  [`${app}not-found.tsx`]: ["@home"],
  [`${app}error.tsx`]: ["@home"],
  [`${app}(app)/error.tsx`]: ["@home"],
  [`${app}(app)/page.tsx`]: ["@home"],
  [`${app}(app)/library/`]: ["@library"],
  [`${app}(app)/settings/`]: ["@settings"],
  [`${app}(app)/workspaces/[id]/page.tsx`]: ["@home"],
  [`${app}(app)/workspaces/[id]/modules/[module]/`]: ["@model", "@look", "@motion", "@chat", "@versions", "@teamwork"],
  [`${app}(app)/workspaces/[id]/modules/[module]/page.tsx`]: ["@model", "@versions", "@teamwork"],
  [`${app}(app)/workspaces/[id]/modules/[module]/change/`]: ["@design"],
  [`${app}(app)/workspaces/[id]/modules/[module]/compare/`]: ["@model", "@versions"],
  [`${app}(app)/workspaces/[id]/modules/[module]/make/`]: ["@design"],
  [`${app}(app)/workspaces/[id]/modules/[module]/versions/`]: ["@versions"],
  [`${app}welcome/`]: ["@welcome"],

  // Helper routes.
  [`${api}ai/`]: ["@chat"],
  [`${api}ai/signs/`]: ["@home", "@desktop", "@chat"],
  [`${api}avatar/`]: ["@home", "@welcome", "@settings"],
  [`${api}folders/`]: ["@home", "@settings"],
  [`${api}local-copies/`]: ["@settings", "@model"],
  [`${api}provider/`]: ["@settings", "@welcome", "@chat"],
  [`${api}search/`]: ["@home"],
  [`${api}samples/`]: ["@guide", "@library", "@welcome"],
  [`${api}tabs/`]: ["@desktop"],
  [`${api}skills/`]: ["@settings", "@chat"],
  [`${api}speech/`]: ["@settings", "@chat"],
  [`${api}usage/`]: ["@settings", "@home"],
  [`${api}workspaces/`]: ["@home"],
  [`${api}workspaces/[id]/exports/`]: ["@sharing"],
  [`${moduleApi}ai/`]: ["@chat", "@motion"],
  [`${moduleApi}change/`]: ["@design"],
  [`${moduleApi}changed/`]: ["@teamwork", "@model", "@look", "@motion"],
  [`${moduleApi}history/`]: ["@versions"],
  [`${moduleApi}jobs/`]: ["@model"],
  [`${moduleApi}lock/`]: ["@teamwork", "@model", "@look", "@motion", "@versions"],
  [`${moduleApi}look/`]: ["@look", "@motion"],
  [`${moduleApi}make/`]: ["@design"],
  [`${moduleApi}motion/`]: ["@motion", "@chat"],
  [`${moduleApi}placement/`]: ["@model"],
  [`${moduleApi}proposals/`]: ["@chat", "@motion"],
  [`${moduleApi}revisions/`]: ["@model"],
  [`${moduleApi}route.ts`]: ["@home", "@model"],
  [`${moduleApi}share/`]: ["@sharing"],
  [`${moduleApi}versions/`]: ["@versions"],

  // Components.
  [`${parts}app-shell/ai-row.tsx`]: ["@home", "@settings"],
  [`${parts}board/`]: ["@home"],
  [`${parts}compare/`]: ["@model", "@versions"],
  [`${parts}desktop/`]: ["@desktop"],
  [`${parts}guide/`]: ["@guide", "@welcome", "@chat"],
  [`${parts}home/`]: ["@home"],
  [`${parts}library/`]: ["@library"],
  [`${parts}look/`]: ["@look"],
  [`${parts}machine/`]: ["@home", "@model"],
  [`${parts}make/`]: ["@design"],
  [`${parts}model/`]: ["@design", "@model", "@look", "@motion"],
  [`${parts}model/version-switch.tsx`]: ["@model", "@versions"],
  [`${parts}motion/`]: ["@motion", "@chat"],
  [`${parts}motion/timeline/`]: ["@motion"],
  [`${parts}page/shelf.tsx`]: ["@home"],
  [`${parts}page/wide-page.tsx`]: ["@home", "@model", "@versions"],
  [`${parts}panels/building-now.tsx`]: ["@home"],
  [`${parts}panels/home-panel.tsx`]: ["@home"],
  [`${parts}panels/workspace-panel.tsx`]: ["@home"],
  [`${parts}panels/settings-panel.tsx`]: ["@settings"],
  [`${parts}panels/module-panel.tsx`]: ["@home", "@model", "@versions"],
  [`${parts}provider/`]: ["@settings", "@welcome", "@chat"],
  [`${parts}settings/`]: ["@settings"],
  [`${parts}share/`]: ["@sharing"],
  [`${parts}tour/`]: ["@motion", "@look", "@model", "@sharing"],
  [`${parts}usage/`]: ["@settings"],
  [`${parts}voice/`]: ["@settings", "@chat"],
  [`${parts}welcome/`]: ["@welcome"],
  [`${parts}workspace/`]: ["@home", "@model", "@versions"],
  [`${parts}workspace/history-list.tsx`]: ["@versions"],
  [`${parts}workspace/sessions.ts`]: ["@versions"],
  [`${parts}workspace/saved-versions.tsx`]: ["@versions"],
  [`${parts}workspace/versions-list.tsx`]: ["@versions"],

  // Only what these pages use.
  [`${src}app/dialogs.css`]: ["@home", "@model", "@settings", "@welcome", "@sharing"],
  [`${src}app/folders.css`]: ["@home", "@model", "@versions"],
  [`${src}app/machines.css`]: ["@home", "@model"],
  [`${src}app/signs.css`]: ["@home", "@desktop"],
  [`${src}app/welcome.css`]: ["@welcome"],
  [`${parts}kinora-sign.tsx`]: ["@home", "@desktop"],
  [`${parts}add-module-dialog.tsx`]: ["@home", "@model"],
  [`${parts}new-workspace-dialog.tsx`]: ["@home"],
  [`${parts}folder-browser.tsx`]: ["@home", "@settings", "@welcome"],
  [`${parts}step-slot.tsx`]: ["@welcome", "@home", "@model"],
  [`${src}hooks/use-new-module.ts`]: ["@welcome", "@home", "@model"],
  [`${src}hooks/use-online.ts`]: ["@library"],
  [`${src}hooks/use-pins.ts`]: ["@home"],
  [`${src}hooks/use-reflow.ts`]: ["@home"],
  [`${src}lib/import-step.ts`]: ["@welcome", "@home", "@model"],
  [`${src}lib/module-facts.ts`]: ["@home", "@model"],
  [`${src}lib/short-path.ts`]: ["@home"],

  // Sums the screens and the helper share.
  [`${src}lib/follow-news.ts`]: ["@chat", "@motion", "@model"],
  [`${src}lib/film-hiding.ts`]: ["@motion", "@chat"],
  [`${src}lib/hidden-paths.ts`]: ["@model", "@look", "@motion", "@chat"],
  [`${src}lib/kinora-shots.ts`]: ["@motion", "@chat"],
  [`${src}lib/tour-edits.ts`]: ["@motion", "@chat"],

  // The helper's own code.
  [`${src}server/ai-models.ts`]: ["@chat"],
  [`${src}server/ai-runs.ts`]: ["@chat", "@motion"],
  [`${src}server/ai-asks.ts`]: ["@model", "@versions"],
  [`${src}server/kinora-signs.ts`]: ["@home", "@desktop"],
  [`${src}server/kinora-changes.ts`]: ["@chat", "@motion"],
  [`${src}server/tour-line.ts`]: ["@chat", "@motion"],
  [`${src}server/builders.ts`]: ["@teamwork", "@home"],
  [`${src}server/file-in.ts`]: ["@model", "@sharing"],
  [`${src}server/jobs.ts`]: ["@model"],
  [`${src}server/samples.ts`]: ["@guide", "@library", "@welcome"],
  [`${src}server/share.ts`]: ["@sharing"],
  [`${src}server/share-question.ts`]: ["@sharing"],
  [`${src}server/show-in-folder.ts`]: ["@sharing", "@home"],
  [`${src}server/speech-live.ts`]: ["@settings", "@chat"],
  [`${src}server/speech.ts`]: ["@settings", "@chat"],
  [`${src}server/usage-account.ts`]: ["@settings", "@home"],

  // Browser test helpers: `pnpm e2e:changed` runs the test files that import a changed helper, by
  // their names. A helper no test file imports, such as the global setup, and the config are shared.
  // This map only picks tests; it changes none.
  [`${web}e2e/areas.mts`]: NONE,
  [`${web}public/tiles/`]: ["@look"],
  [`${web}public/welcome/`]: ["@welcome"],

  // Packages.
  "packages/ai/": ["@chat", "@settings", "@welcome"],
  "packages/geometry/": ["@model"],
  "packages/speech/": ["@settings", "@chat"],
  "packages/viewer/": ["@model", "@look", "@motion", "@sharing"],

  "packages/share/": ["@sharing"],

  // Python programs the helper starts.
  "apps/worker/": ["@model"],
  "apps/toolbox/": ["@chat", "@motion"],
  "apps/worker/tests/": NONE,
  "apps/toolbox/tests/": NONE,
};

/**
 * The areas a changed file belongs to: a list, `"all"`, or none. `file` is its path from the repo
 * root, with `/` between folders. A browser test file belongs to none: `pnpm e2e:changed` runs it
 * by its name instead.
 */
export function areasOf(file: string): readonly Area[] | typeof ALL {
  if (/\.(test|spec)\.tsx?$/.test(file) || file.endsWith(".md")) return NONE;
  const start = Object.keys(MAP)
    .filter((key) => file.startsWith(key))
    .sort((a, b) => b.length - a.length)[0];
  return start === undefined ? NONE : MAP[start];
}
