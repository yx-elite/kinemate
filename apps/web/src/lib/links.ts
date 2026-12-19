/** Kinemate's public code, where people read it and report problems. */
export const REPO_URL = "https://github.com/yx-elite/kinemate";

/** How to use Kinemate: the README on GitHub. */
export const DOCS_URL = `${REPO_URL}#readme`;

/**
 * A new GitHub bug report with this copy's version and operating system already filled in. It never
 * holds anything that names the person: no user name, computer name, folder or email.
 */
export function reportProblemUrl(version: string, system: string) {
  return `${REPO_URL}/issues/new?${new URLSearchParams({ template: "bug_report.yml", version, computer: system })}`;
}

/** As long as an error may be inside a link. GitHub refuses a link of about 8,000 characters. */
const LINK_ROOM = 5000;

/**
 * The same bug report for one problem: its message is the title, and its error lines are filled in.
 * Lines that don't fit in a link leave from the middle, since an error says the most at its start
 * and its end.
 */
export function reportErrorUrl(issueUrl: string, message: string, lines: string[]) {
  const kept = [...lines];
  const text = () => kept.join("\n");
  while (kept.length > 2 && encodeURIComponent(text()).length > LINK_ROOM) kept.splice(Math.floor(kept.length / 2), 1);
  const url = new URL(issueUrl);
  url.searchParams.set("title", `[Bug]: ${message}`);
  url.searchParams.set("error", kept.length < lines.length ? `${text()}\n(${lines.length - kept.length} lines left out)` : text());
  return url.href;
}

/**
 * The same text with every user name in a folder path left out, such as "/Users/…/Kinemate" and
 * "C:\\Users\\…\\AppData", so an error you copy or report doesn't name you. A name may hold
 * spaces, so before another folder it runs to the next slash.
 */
export function withoutUserNames(text: string) {
  return text.replace(/([\\/](?:Users|home)[\\/])(?:[^\\/\n:"']+(?=[\\/])|[^\\/\s:"']+)/gi, "$1…");
}
