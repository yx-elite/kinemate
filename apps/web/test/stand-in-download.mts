// Another copy of Kinemate on this computer, for tests: it downloads one model or sample into KINEMATE_HOME, says
// "going" at the first bytes, then how it ended, and goes on until the test ends it.
import { downloadSample } from "@kinemate/library";
import { downloadModel } from "@kinemate/speech";

const [kind, item, host] = process.argv.slice(2);
let going = false;
const onProgress = () => {
  if (!going) process.send?.("going");
  going = true;
};
const download = kind === "model" ? downloadModel(JSON.parse(item), { host, onProgress }) : downloadSample(JSON.parse(item), { onProgress });
download.then(
  () => process.send?.("whole"),
  (error: unknown) => process.send?.(String(error)),
);
setInterval(() => {}, 60_000);
