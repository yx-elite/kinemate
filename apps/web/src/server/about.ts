import packageJson from "../../package.json";
import { reportProblemUrl } from "@/lib/links";

/** This copy of Kinemate's version, such as "0.1.0". */
export const VERSION = packageJson.version;

const SYSTEMS: Partial<Record<NodeJS.Platform, string>> = { darwin: "macOS", win32: "Windows", linux: "Linux" };

/** The new-issue link for this copy, on this operating system. The helper runs on your computer, so its system is yours. */
export const REPORT_PROBLEM_URL = reportProblemUrl(VERSION, SYSTEMS[process.platform] ?? process.platform);
