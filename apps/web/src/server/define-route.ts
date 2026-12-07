import { KinemateError } from "@kinemate/workspace";
import { z } from "zod";

export type ApiErrorBody = { error: { code: string; message: string } };

type Route<I, P> = {
  /** The shape of the input: the query string for GET, the JSON body for everything else. */
  input?: z.ZodType<I>;
  /** `params` holds the route's dynamic parts, such as `{ id }` for `[id]`. */
  handler: (input: I, params: P) => Promise<unknown>;
};

/**
 * The one wrapper for every helper route. It refuses changes sent by other websites, checks the
 * input against its shape, runs the handler, and turns errors into an answer screens understand.
 */
export function defineRoute<I = undefined, P = object>({ input, handler }: Route<I, P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      if (request.method !== "GET" && !sameOrigin(request)) {
        return fail(403, "FORBIDDEN", "Only Kinemate itself can make changes.");
      }
      let data = undefined as I;
      if (input) {
        const raw =
          request.method === "GET"
            ? Object.fromEntries(new URL(request.url).searchParams)
            : await request.json().catch(() => undefined);
        const parsed = input.safeParse(raw);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          return fail(400, "BAD_REQUEST", `${issue.path.join(".") || "body"}: ${issue.message}`);
        }
        data = parsed.data;
      }
      return Response.json((await handler(data, await context.params)) ?? null);
    } catch (error) {
      if (error instanceof KinemateError) return fail(409, error.code, error.message);
      console.error(error);
      return fail(500, "INTERNAL", "Something went wrong in Kinemate. Check the terminal for details.");
    }
  };
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  // Sandboxed pages send the text "null", which is not a web address.
  return origin !== null && URL.canParse(origin) && new URL(origin).host === request.headers.get("host");
}

function fail(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } } satisfies ApiErrorBody, { status });
}
