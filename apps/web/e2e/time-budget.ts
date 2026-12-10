import path from "node:path";
import type { FullResult, Reporter, TestCase, TestResult, TestStep } from "@playwright/test/reporter";

/** A test that passes but uses more than this share of its own time limit gets a warning. */
const WARN = 0.5;
/**
 * Above this share the run fails. `pnpm e2e:slow` is already as slow as the CI machines, so there
 * the warning line is the limit.
 */
const FAIL = process.env.KINEMATE_E2E_SLOW ? WARN : 0.8;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The steps the test's own code took: a wait, a click, a check. What Playwright does around them is left out. */
function ownSteps(steps: TestStep[]): TestStep[] {
  return steps.flatMap((step) => (step.location && step.category !== "hook" && step.category !== "fixture" ? [step] : ownSteps(step.steps)));
}

/**
 * Where a slow test spent its time: its three slowest steps, with a step that ran many times, such
 * as a picture taken in a loop, counted as one. A test that passes leaves no recording, so this is
 * all a CI run tells about it.
 */
function slowestSteps(result: TestResult): string {
  const places = new Map<string, { times: number; ms: number }>();
  for (const step of ownSteps(result.steps)) {
    const place = `${step.title} at ${path.basename(step.location!.file)}:${step.location!.line}`;
    const known = places.get(place) ?? { times: 0, ms: 0 };
    places.set(place, { times: known.times + 1, ms: known.ms + step.duration });
  }
  const slowest = [...places].sort(([, a], [, b]) => b.ms - a.ms).slice(0, 3);
  const steps = slowest.map(([place, { times, ms }]) => `${place}, ${times > 1 ? `${times} times, ` : ""}${seconds(ms)}`).join("; ");
  // Setting up before the test and cleaning up after it count toward its limit too.
  const around = result.steps.filter((step) => step.category === "hook" && step.duration >= 1000);
  return around.length === 0 ? steps : `${steps}. Around the test: ${around.map((step) => `${step.title}, ${seconds(step.duration)}`).join("; ")}`;
}

/**
 * Watches how much of its own time limit each browser test uses. A test that grows slowly still
 * passes, until one day a slow CI machine pushes it over the limit. So this warns while there is
 * room left, and fails the run when there is almost none. It also names a test that passed only on
 * its second try, because the run is green then and nobody looks.
 */
export default class TimeBudget implements Reporter {
  private readonly warnings: string[] = [];
  private readonly failures: string[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    // No limit, as in `--debug`, means nobody is timing this run.
    if (result.status !== "passed" || test.timeout === 0) return;
    const name = test.titlePath().slice(3).join(" > ");
    if (result.retry > 0) this.warnings.push(`"${name}" passed only on try ${result.retry + 1}. Its recording is kept: see why the first try failed.`);

    const share = result.duration / test.timeout;
    if (share <= WARN) return;
    const used = `"${name}" took ${seconds(result.duration)} of its ${seconds(test.timeout)} (${Math.round(share * 100)}%).`;
    const where = `Slowest steps: ${slowestSteps(result)}.`;
    if (share > FAIL) this.failures.push(`${used} The most allowed here is ${FAIL * 100}%. ${where}`);
    else this.warnings.push(`${used} It fails the run above ${FAIL * 100}%. ${where}`);
  }

  async onEnd(): Promise<Pick<FullResult, "status"> | undefined> {
    const say = (kind: "warning" | "error", line: string) =>
      console.log(process.env.GITHUB_ACTIONS ? `::${kind} title=Browser test time::${line}` : `Browser test time, ${kind}: ${line}`);
    for (const line of this.warnings) say("warning", line);
    for (const line of this.failures) say("error", line);
    if (this.failures.length > 0) return { status: "failed" };
  }
}
