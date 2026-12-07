import { z } from "zod";
import type { ApiErrorBody } from "@/server/define-route";

/** An error answer from the helper, with the same `code` the helper used. */
export class ApiError extends Error {
  readonly code: string;

  constructor({ code, message }: ApiErrorBody["error"]) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

async function call<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, init);
  const body: unknown = await response.json();
  if (!response.ok) throw new ApiError((body as ApiErrorBody).error);
  return schema.parse(body);
}

/** The one way screens call the helper. Every answer is checked against its shape. */
export const api = {
  get: <T>(path: string, schema: z.ZodType<T>) => call(path, schema),
  post: <T>(path: string, schema: z.ZodType<T>, body: unknown) =>
    call(path, schema, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  delete: (path: string) => call(path, z.null(), { method: "DELETE" }),
};
