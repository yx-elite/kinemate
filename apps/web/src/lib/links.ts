/** Kinemate's public code, where people read it and report problems. */
export const REPO_URL = "https://github.com/yx-elite/kinemate";

/** How to use Kinemate: the README on GitHub. */
export const DOCS_URL = `${REPO_URL}#readme`;

/** Where the newest Kinemate is, to download. */
export const RELEASES_URL = `${REPO_URL}/releases/latest`;

/** What is new in one released version. With null, for a copy that was never released, the list of all releases. */
export const whatsNewUrl = (version: string | null) => `${REPO_URL}/releases${version ? `/tag/v${encodeURIComponent(version)}` : ""}`;

/**
 * A new GitHub bug report with this copy's version and operating system already filled in. It never
 * holds anything that names the person: no user name, computer name, folder or email.
 */
export function reportProblemUrl(version: string, system: string) {
  return `${REPO_URL}/issues/new?${new URLSearchParams({ template: "bug_report.yml", version, computer: system })}`;
}

/** The longest bug report link. GitHub refuses one of about 8,000 characters. */
const LINK_MAX = 7000;

/**
 * The same bug report for one problem: its message is the title, and its error lines are filled in.
 * Lines that don't fit in a link leave from the middle, since an error says the most at its start
 * and its end.
 */
export function reportErrorUrl(issueUrl: string, message: string, lines: string[]) {
  const url = new URL(issueUrl);
  url.searchParams.set("title", `[Bug]: ${message}`);
  const kept = [...lines];
  const fill = () => {
    const left = lines.length - kept.length;
    url.searchParams.set("error", kept.join("\n") + (left > 0 ? `\n(${left} lines left out)` : ""));
  };
  fill();
  while (kept.length > 2 && url.href.length > LINK_MAX) {
    kept.splice(Math.floor(kept.length / 2), 1);
    fill();
  }
  return url.href;
}

/**
 * The same text with every user name in a folder path left out, such as "/Users/…/Kinemate" and
 * "C:\\Users\\…\\AppData", so an error you copy or report doesn't name you. A name may hold
 * spaces, so before another folder it runs to the next slash. Python doubles the backslashes of a
 * path it quotes, so a slash may come twice.
 */
export function withoutUserNames(text: string) {
  return text.replace(/([\\/](?:Users|home)[\\/]+)(?:[^\\/\n:"']+(?=[\\/])|[^\\/\s:"']+)/gi, "$1…");
}
