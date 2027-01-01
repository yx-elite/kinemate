import { t } from "@kinemate/words";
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
  const response = await fetch(`/api/${path}`, init).catch((error: unknown) => {
    // The page stopped it itself, so nobody reads this.
    if (init?.signal?.aborted) throw error;
    // The browser says only "Failed to fetch", each in its own words: Kinemate was closed.
    throw new ApiError({ code: "NETWORK", message: t("errors.noAnswer") });
  });
  // A helper that crashed answers with a page, not JSON: say so in words, not as a parse error.
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) throw new ApiError((body as ApiErrorBody | undefined)?.error ?? { code: "INTERNAL", message: t("errors.crashed") });
  return checked(schema, body);
}

/** `body` in the shape of `schema`. Another shape comes from another version of Kinemate than this page's, such as after an update. */
function checked<T>(schema: z.ZodType<T>, body: unknown): T {
  const { data, error } = schema.safeParse(body);
  if (!error) return data;
  console.error(error);
  throw new ApiError({ code: "BAD_ANSWER", message: t("errors.badAnswer") });
}

/**
 * Sends `file` as the whole request body and reports how much has gone, from 0 to 1. Only
 * XMLHttpRequest reports upload progress, so this one call doesn't use fetch. Aborting `signal`
 * cancels the upload, and the helper then saves nothing.
 */
function upload<T>(path: string, schema: z.ZodType<T>, file: Blob, { onProgress, signal }: { onProgress: (done: number) => void; signal: AbortSignal }): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/${path}`);
    request.setRequestHeader("content-type", "application/octet-stream");
    request.responseType = "json";
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) return reject(new ApiError((request.response as ApiErrorBody | null)?.error ?? { code: "INTERNAL", message: t("errors.crashed") }));
      try {
        resolve(checked(schema, request.response));
      } catch (error) {
        reject(error);
      }
    };
    request.onerror = () => reject(new ApiError({ code: "NETWORK", message: t("errors.uploadCut") }));
    request.onabort = () => reject(new DOMException(t("errors.uploadCancelled"), "AbortError"));
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

/** The one way screens call the helper. Every answer is checked against its shape. */
export const api = {
  get: <T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) => call(path, schema, signal && { signal }),
  post: <T>(path: string, schema: z.ZodType<T>, body: unknown, signal?: AbortSignal) =>
    call(path, schema, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), ...(signal && { signal }) }),
  /** Sends the last save of a window that closes: the browser still delivers it once the page is gone. It takes at most 64 kB so. `body` is JSON text, or the same as gzip. */
  postLast: (path: string, body: string | Blob) =>
    call(path, z.unknown(), { method: "POST", headers: { "content-type": "application/json", ...(typeof body !== "string" && { "content-encoding": "gzip" }) }, body, keepalive: true }),
  /** Sends raw bytes as the body, such as a recording, when no progress is needed. */
  postBytes: <T>(path: string, schema: z.ZodType<T>, body: BodyInit, signal?: AbortSignal) => call(path, schema, { method: "POST", headers: { "content-type": "application/octet-stream" }, body, ...(signal && { signal }) }),
  put: <T>(path: string, schema: z.ZodType<T>, body: unknown) =>
    call(path, schema, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  /** Changes a part of something, such as a version's note. */
  patch: <T>(path: string, schema: z.ZodType<T>, body: unknown) =>
    call(path, schema, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  delete: (path: string, body?: unknown) =>
    call(path, z.null(), body === undefined ? { method: "DELETE" } : { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  /** A delete that answers with what is left. */
  deleteFor: <T>(path: string, shape: z.ZodType<T>) => call(path, shape, { method: "DELETE" }),
  upload,
};
