import packageJson from "../../package.json";
import { reportProblemUrl, whatsNewUrl } from "@/lib/links";

/** The version of the installed desktop app, which it tells the helper it starts. A copy run from the code has none. */
const installed = process.env.KINEMATE_APP_VERSION || null;

/** This copy of Kinemate's version, such as "0.1.0". */
export const VERSION = installed ?? packageJson.version;

/** What is new in this copy. One run from the code may be of no release, so its link shows them all. */
export const WHATS_NEW_URL = whatsNewUrl(installed);

const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = { darwin: "macOS", win32: "Windows", linux: "Linux" };

/** The new-issue link for this copy, on this operating system. The helper runs on your computer, so its system is yours. */
export const REPORT_PROBLEM_URL = reportProblemUrl(VERSION, SYSTEMS[process.platform] ?? process.platform);
