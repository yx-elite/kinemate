// The facts of the site that change, each in this one place: the release, where things are, and where the media come from.

/** The release on GitHub that the buttons lead to. A new release changes only this line, once its files are there. */
export const VERSION = "0.1.1";

export const ADDRESS = "https://kinemate3d.com";
export const REPO = "https://github.com/yx-elite/kinemate";
export const LIBRARY_REPO = "https://github.com/yx-elite/kinemate-library";

const files = `${REPO}/releases/download/v${VERSION}`;
export const DOWNLOADS = {
  mac: `${files}/Kinemate-${VERSION}-mac-arm64.dmg`,
  windows: `${files}/Kinemate-${VERSION}-win-x64.exe`,
  all: `${REPO}/releases`,
} as const;

export const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
/** A page of the docs in the repository. */
export const docOf = (name: string) => `${REPO}/blob/main/docs/${name}.md`;
/** A form for a new issue. */
export const issueOf = (form: "feature_request" | "bug_report") => `${REPO}/issues/new?template=${form}.yml`;

/** Where the big files lie: films, large pictures and 3D. The same address as the site, or another one given to the build. */
const MEDIA = (process.env.NEXT_PUBLIC_SITE_MEDIA ?? "/media").replace(/\/$/, "");
/** The address of a file in `public/media/`, by its name in media.json. */
export const media = (name: string) => `${MEDIA}/${name}`;
/** The address of a small picture that is kept in Git, in `public/images/`. */
export const image = (name: string) => `/images/${name}`;

/** The film: the one people watch, and a sharper one that plays by itself in the first view. */
export const FILM = { web: media("film/film-web.mp4"), sharp: media("film/film-1440p.mp4"), long: "1:27" } as const;
