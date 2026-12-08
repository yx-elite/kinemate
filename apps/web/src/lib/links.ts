/** Kinemate's public code, where people read it and report problems. */
export const REPO_URL = "https://github.com/yx-elite/kinemate";

/** How to use Kinemate: the README on GitHub. */
export const DOCS_URL = `${REPO_URL}#readme`;

/**
 * A new GitHub issue with this copy's version and operating system already filled in. It never
 * holds anything that names the person: no user name, computer name, folder or email.
 */
export function reportProblemUrl(version: string, system: string) {
  const body = [`Kinemate version: ${version}`, `Operating system: ${system}`, "", "What happened?", "", "", "What did you expect?", ""].join("\n");
  return `${REPO_URL}/issues/new?${new URLSearchParams({ body })}`;
}
