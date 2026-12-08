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
      if (request.status >= 200 && request.status < 300) resolve(schema.parse(request.response));
      else reject(new ApiError((request.response as ApiErrorBody | null)?.error ?? { code: "INTERNAL", message: "Kinemate didn't answer." }));
    };
    request.onerror = () => reject(new ApiError({ code: "NETWORK", message: "Kinemate stopped answering during the upload." }));
    request.onabort = () => reject(new DOMException("The upload was cancelled.", "AbortError"));
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

/** The one way screens call the helper. Every answer is checked against its shape. */
export const api = {
  get: <T>(path: string, schema: z.ZodType<T>) => call(path, schema),
  post: <T>(path: string, schema: z.ZodType<T>, body: unknown) =>
    call(path, schema, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  delete: (path: string, body?: unknown) =>
    call(path, z.null(), body === undefined ? { method: "DELETE" } : { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  upload,
};
