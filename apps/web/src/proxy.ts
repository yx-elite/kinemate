import { toThisApp } from "@/server/this-app";

/**
 * Runs before every page and file. Kinemate answers only at its own address. The helper's routes
 * check that themselves (`defineRoute`), and they must stay out of here: Next.js keeps the body of
 * every request a proxy sees in memory and cuts it at 10 MB, so a STEP upload would be cut short
 * with no error.
 */
export function proxy(request: Request): Response | undefined {
  if (!toThisApp(request)) return new Response("Kinemate answers only at its own address.", { status: 403 });
}

export const config = { matcher: ["/((?!api/).*)"] };
