import { problemsOf } from "@kinemate/schema";
import { t, told } from "@kinemate/words";
import { inWords } from "@kinemate/workspace";
import { z } from "zod";
import { firstLanguage } from "./language";
import { toThisApp } from "./this-app";

export type ApiErrorBody = { error: { code: string; message: string } };

type Route<I, P> = {
  /** The shape of the input: the query string for GET and file uploads, the JSON body for everything else. */
  input?: z.ZodType<I>;
  /** The body is a file, such as a STEP upload. The handler streams it from `request.body` itself. */
  fileBody?: boolean;
  /** `params` holds the route's dynamic parts, such as `{ id }` for `[id]`. A `Response`, such as a file, goes out as it is; anything else as JSON. */
  handler: (input: I, params: P, request: Request) => Promise<unknown>;
};

/**
 * The one wrapper for every helper route. It refuses requests sent to another address and changes
 * sent by other websites, checks the input against its shape, runs the handler, and turns errors
 * into an answer screens understand.
 */
export function defineRoute<I = undefined, P = object>({ input, fileBody = false, handler }: Route<I, P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      if (!toThisApp(request)) return fail(403, "FORBIDDEN", t("errors.wrongAddress"));
      if (request.method !== "GET" && !sameOrigin(request)) {
        return fail(403, "FORBIDDEN", t("errors.otherWebsite"));
      }
      await firstLanguage(request);
      let data = undefined as I;
      if (input) {
        const raw =
          request.method === "GET" || fileBody
            ? Object.fromEntries(new URL(request.url).searchParams)
            : await jsonOf(request).catch(() => undefined);
        const parsed = input.safeParse(raw);
        if (!parsed.success) {
          const [problem] = problemsOf(parsed.error);
          return fail(400, "BAD_REQUEST", `${parsed.error.issues[0].path.join(".") || "body"}: ${told(problem)}`);
        }
        data = parsed.data;
      }
      const answer = await handler(data, await context.params, request);
      return answer instanceof Response ? answer : Response.json(answer ?? null);
    } catch (error) {
      const known = inWords(error);
      if (known) return fail(409, known.code, known.message);
      // The page went on without the answer, such as after another choice: nobody reads this, and nothing broke.
      if (request.signal.aborted) return fail(499, "STOPPED", t("errors.stopped"));
      console.error(error);
      return fail(500, "INTERNAL", t("errors.crashed"));
    }
  };
}

/** The JSON body of `request`. The last save of a closing window may come as gzip (`postLast`). */
function jsonOf(request: Request): Promise<unknown> {
  if (request.headers.get("content-encoding") !== "gzip" || !request.body) return request.json();
  return new Response(request.body.pipeThrough(new DecompressionStream("gzip"))).json();
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  // Sandboxed pages send the text "null", which is not a web address.
  return origin !== null && URL.canParse(origin) && new URL(origin).host === request.headers.get("host");
}

/** An error answer screens understand, for a route that answers with a status of its own, such as 404. */
export function fail(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } } satisfies ApiErrorBody, { status });
}
