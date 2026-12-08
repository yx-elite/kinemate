import { describe, expect, it } from "vitest";
import { reportProblemUrl } from "./links";

describe("reportProblemUrl", () => {
  it("fills in the version and operating system as a new GitHub issue", () => {
    const url = new URL(reportProblemUrl("0.1.0", "macOS"));
    expect(url.pathname).toBe("/yx-elite/kinemate/issues/new");
    expect(url.searchParams.get("body")).toMatch(/^Kinemate version: 0\.1\.0\nOperating system: macOS\n/);
  });
});
