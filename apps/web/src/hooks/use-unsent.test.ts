import { afterEach, expect, it, vi } from "vitest";
import { defineRoute } from "@/server/define-route";
import { openPage } from "@/testing/open-page";
import { z } from "zod";
import { useUnsent } from "./use-unsent";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** As a browser: it refuses more than 64 kB from a window that closes. What it takes reaches the helper's route. */
async function closedWith(body: object) {
  vi.stubEnv("PORT", "3000");
  const saved: unknown[] = [];
  const route = defineRoute({ input: z.object({ hidden: z.array(z.string()) }), handler: async (input) => void saved.push(input) });
  const answers: Promise<unknown>[] = [];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    const size = await new Response(init.body).blob().then((blob) => blob.size);
    if (size > 65_536) throw new TypeError("Failed to fetch");
    const request = new Request(`http://127.0.0.1:3000${path}`, { ...init, headers: { ...init.headers, host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" } });
    const answer = route(request, { params: Promise.resolve({}) });
    answers.push(answer);
    return answer;
  });
  const page = await openPage(() => useUnsent("look"));
  await page.does(() => page.now.holds(body));
  await vi.waitFor(async () => {
    await page.does(() => window.dispatchEvent(new Event("pagehide")));
    await Promise.all(answers);
    expect(saved).not.toEqual([]);
  });
  return saved[0];
}

it.each([3, 1_500])("a closing window still saves a tour that hides %i parts", async (count) => {
  const body = { hidden: Array.from({ length: count }, (_, i) => `Palletizing cell (ASM)/Förderband ${i % 7} (SUB)/Roller frame ${i * 7919}/Hex bolt M6x20:${i}`) };
  expect(await closedWith(body)).toEqual(body);
});
