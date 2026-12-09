import { KinemateError } from "@kinemate/workspace";
import { z } from "zod";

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
      if (!toThisApp(request)) return fail(403, "FORBIDDEN", "Kinemate answers only at its own address.");
      if (request.method !== "GET" && !sameOrigin(request)) {
        return fail(403, "FORBIDDEN", "Only Kinemate itself can make changes.");
      }
      let data = undefined as I;
      if (input) {
        const raw =
          request.method === "GET" || fileBody
            ? Object.fromEntries(new URL(request.url).searchParams)
            : await request.json().catch(() => undefined);
        const parsed = input.safeParse(raw);
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          return fail(400, "BAD_REQUEST", `${issue.path.join(".") || "body"}: ${issue.message}`);
        }
        data = parsed.data;
      }
      const answer = await handler(data, await context.params, request);
      return answer instanceof Response ? answer : Response.json(answer ?? null);
    } catch (error) {
      if (error instanceof KinemateError) return fail(409, error.code, error.message);
      console.error(error);
      return fail(500, "INTERNAL", "Something went wrong in Kinemate. Check the terminal for details.");
    }
  };
}

/**
 * A web page can point its own name at 127.0.0.1 (DNS rebinding) to read the helper's answers. Its
 * requests still carry that name in Host, so only this app's own address passes. Next sets PORT to
 * the port the app listens on. KINEMATE_ALLOWED_HOSTS adds names you chose, split by commas, such as
 * the address a tunnel to your own device gives the app.
 */
function toThisApp(request: Request): boolean {
  const host = request.headers.get("host");
  const allowed = [`127.0.0.1:${process.env.PORT}`, `localhost:${process.env.PORT}`];
  allowed.push(...(process.env.KINEMATE_ALLOWED_HOSTS ?? "").split(",").map((name) => name.trim()));
  return host !== null && host !== "" && allowed.includes(host);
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
