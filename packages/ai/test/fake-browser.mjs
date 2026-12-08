#!/usr/bin/env node
// A stand-in for a web browser, for tests. It never opens anything: it adds the page it was
// asked to open as one line to FAKE_BROWSER_RECORD.
import { appendFileSync } from "node:fs";

if (process.env.FAKE_BROWSER_RECORD) appendFileSync(process.env.FAKE_BROWSER_RECORD, `${process.argv[2]}\n`);
