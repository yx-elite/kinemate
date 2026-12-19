// The helper as the desktop app starts it: the web app's server (the path in argv[2]), joined to the
// app by an IPC channel. The app asks it to quit over that channel. When the app is gone without
// asking, such as after a force-close, the channel closes, and the helper quits the same way: it
// stops its workers and AI runs and frees its locks, so others can build at once and no program is
// left behind.
const QUIT_WITHIN = 10_000;

process.once("disconnect", () => {
  // The helper's own quit, as if the app had sent it (freeLocksOnQuit in apps/web).
  process.emit("message", "quit");
  setTimeout(() => process.exit(0), QUIT_WITHIN).unref();
});
require(process.argv[2]);
