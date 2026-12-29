import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "./api";

const Answer = z.object({ name: z.string() });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("says that Kinemate isn't running, not what the browser calls it", async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  await expect(api.get("x", Answer)).rejects.toMatchObject({ code: "NETWORK", message: "Kinemate isn't answering. Check that it is running, then try again." });
});

it("leaves a request the page stopped itself as it is", async () => {
  const stop = new AbortController();
  vi.stubGlobal("fetch", async () => stop.signal.throwIfAborted());
  stop.abort();
  await expect(api.get("x", Answer, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
});

it("says to reload when an answer has a shape the page doesn't know", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => Response.json({ title: "Line" }));
  await expect(api.get("x", Answer)).rejects.toMatchObject({ code: "BAD_ANSWER", message: "Kinemate's answer couldn't be read. Reload the page, then try again." });
});

it("ends an upload whose answer has a shape the page doesn't know", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  class Sent {
    upload = {};
    status = 200;
    response = { title: "Line" };
    onload = () => {};
    open() {}
    setRequestHeader() {}
    send() {
      this.onload();
    }
  }
  vi.stubGlobal("XMLHttpRequest", Sent);
  const sent = api.upload("x", Answer, new Blob(["a"]), { onProgress: () => {}, signal: new AbortController().signal });
  await expect(sent).rejects.toMatchObject({ code: "BAD_ANSWER" });
});
