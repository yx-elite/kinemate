import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

/** The file in a request's body as a Node stream. The browser's and Node's stream types differ only in their type names. */
export const fileIn = (request: Request): Readable => (request.body ? Readable.fromWeb(request.body as NodeReadableStream<Uint8Array>) : Readable.from([]));
