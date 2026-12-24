// The page of the start screen. `start.cjs` puts what it shows in its address, and calls `step` and `finish`.
const { theme, version, news, steps } = JSON.parse(new URLSearchParams(location.search).get("show"));
const find = (id) => document.getElementById(id);
// Past this a step gets other words. On a new computer, or after an update, a virus scanner looks at every file once.
const SLOW = 8_000;
// However much is new, the news keeps to these lines, and the rest is counted under them.
const LINES = 4;

document.documentElement.dataset.theme = theme;
const film = find("film");
film.poster = `film-${theme}.webp`;
film.src = `film-${theme}.webm`;
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) film.play();

find("version").textContent = version;
find("news").hidden = news.length === 0;
/** A line of the news. Its first word, what you can do now, stands out: "Share a machine as one file". */
function addLine(first, rest, name = "") {
  const row = Object.assign(document.createElement("li"), { className: name });
  row.append(first && Object.assign(document.createElement("b"), { textContent: first }), ` ${rest}`);
  find("lines").append(row);
}
for (const line of news.slice(0, LINES)) {
  const [first, ...rest] = line.split(" ");
  addLine(first, rest.join(" "));
}
if (news.length > LINES) addLine("", `and ${news.length - LINES} more`, "more");

const sum = (some) => some.reduce((total, { takes }) => total + takes, 0);
let late;

/** Glides the bar to `done`, from 0 to 1. */
function fill(done, takes) {
  clearTimeout(late);
  find("load").ariaValueNow = Math.round(done * 100);
  find("load").style.setProperty("--takes", `${takes}ms`);
  find("load").style.setProperty("--done", done);
}

/** A step begins: the bar runs through its share in the time it took at the last start, and waits just before its end. */
window.step = (name) => {
  const at = steps.findIndex((step) => step.name === name);
  const { words, takes } = steps[at];
  find("step").textContent = words;
  fill((sum(steps.slice(0, at)) + takes * 0.92) / sum(steps), takes);
  late = setTimeout(() => (find("step").textContent = "This start takes a little longer"), SLOW);
};

window.finish = () => fill(1, 100);
