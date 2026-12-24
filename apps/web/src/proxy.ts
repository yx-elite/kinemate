import { t } from "@kinemate/words";
import { setLanguageOf } from "@/server/language";
import { toThisApp } from "@/server/this-app";

/**
 * Runs before every page and file. Kinemate answers only at its own address. The helper's routes
 * check that themselves (`defineRoute`), and they must stay out of here: Next.js keeps the body of
 * every request a proxy sees in memory and cuts it at 10 MB, so a STEP upload would be cut short
 * with no error. A page also needs its language before any part of it is made; the app's own files,
 * under `/_next/`, have none.
 */
export async function proxy(request: Request): Promise<Response | undefined> {
  if (!toThisApp(request)) return new Response(t("errors.wrongAddress"), { status: 403 });
  if (!new URL(request.url).pathname.startsWith("/_next/")) await setLanguageOf(request);
}

export const config = { matcher: ["/((?!api/).*)"] };
