import { describe, expect, it } from "vitest";
import { reportErrorUrl, reportProblemUrl, whatsNewUrl, withoutUserNames } from "./links";

const issueUrl = reportProblemUrl("0.1.0", "macOS");

describe("reportProblemUrl", () => {
  it("fills in the version and operating system of a new bug report", () => {
    const url = new URL(issueUrl);
    expect(url.pathname).toBe("/yx-elite/kinemate/issues/new");
    expect(Object.fromEntries(url.searchParams)).toEqual({ template: "bug_report.yml", version: "0.1.0", computer: "macOS" });
  });
});

describe("whatsNewUrl", () => {
  it("leads to the release of a version, and to all of them for a copy that was never released", () => {
    expect(new URL(whatsNewUrl("0.1.1")).pathname).toBe("/yx-elite/kinemate/releases/tag/v0.1.1");
    expect(new URL(whatsNewUrl(null)).pathname).toBe("/yx-elite/kinemate/releases");
  });
});

describe("reportErrorUrl", () => {
  it("adds the message as the title and the error lines", () => {
    const url = new URL(reportErrorUrl(issueUrl, "The worker stopped", ["Error: no sharp", "  at pack.mjs:1"]));
    expect(url.searchParams.get("title")).toBe("[Bug]: The worker stopped");
    expect(url.searchParams.get("error")).toBe("Error: no sharp\n  at pack.mjs:1");
    expect(url.searchParams.get("version")).toBe("0.1.0");
  });

  it("leaves lines out of the middle until the link is short enough for GitHub", () => {
    // "!" takes three characters in a link, so this measures the link, not the words.
    const lines = Array.from({ length: 400 }, (_, at) => `line ${at} ${"x!".repeat(30)}`);
    const href = reportErrorUrl(issueUrl, "Too long", lines);
    const error = new URL(href).searchParams.get("error") ?? "";
    expect(href.length).toBeLessThan(8000);
    expect(error).toMatch(/^line 0 /);
    expect(error).toMatch(/line 399 (x!)+\n\(\d+ lines left out\)$/);
  });
});

describe("withoutUserNames", () => {
  it("leaves the user name out of paths on macOS, Windows and Linux", () => {
    expect(withoutUserNames("at file:///Users/mei/Kinemate/pack.mjs:3")).toBe("at file:///Users/…/Kinemate/pack.mjs:3");
    expect(withoutUserNames("C:\\Users\\Mei Lin\\AppData\\Local")).toBe("C:\\Users\\…\\AppData\\Local");
    expect(withoutUserNames("/home/mei/.cache and /opt/kinemate")).toBe("/home/…/.cache and /opt/kinemate");
    expect(withoutUserNames("OSError: 'C:\\\\Users\\\\mei\\\\Desktop\\\\a.step'")).toBe("OSError: 'C:\\\\Users\\\\…\\\\Desktop\\\\a.step'");
  });
});
