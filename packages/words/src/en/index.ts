import { ai } from "./ai.ts";
import { builder } from "./builder.ts";
import { chat } from "./chat.ts";
import { common } from "./common.ts";
import { compare } from "./compare.ts";
import { counts } from "./counts.ts";
import { cube } from "./cube.ts";
import { desktop } from "./desktop.ts";
import { errors } from "./errors.ts";
import { guide } from "./guide.ts";
import { home } from "./home.ts";
import { jobs } from "./jobs.ts";
import { library } from "./library.ts";
import { look } from "./look.ts";
import { machine } from "./machine.ts";
import { make } from "./make.ts";
import { model } from "./model.ts";
import { motion } from "./motion.ts";
import { names } from "./names.ts";
import { pages } from "./pages.ts";
import { places } from "./places.ts";
import { provider } from "./provider.ts";
import { runs } from "./runs.ts";
import { search } from "./search.ts";
import { settings } from "./settings.ts";
import { share } from "./share.ts";
import { shell } from "./shell.ts";
import { shortcuts } from "./shortcuts.ts";
import { speech } from "./speech.ts";
import { tabs } from "./tabs.ts";
import { timeline } from "./timeline.ts";
import { tour } from "./tour.ts";
import { usage } from "./usage.ts";
import { versions } from "./versions.ts";
import { voice } from "./voice.ts";
import { welcome } from "./welcome.ts";
import { when } from "./when.ts";
import { workspace } from "./workspace.ts";

/**
 * Every text on screen, in simple English: the language all others are made from. A key says where a
 * text stands, never what it says, so the English can change and the translations stay. `{{name}}` is a
 * blank the code fills in, and `{{agent}}` is Kinora's name. A text with a count has two forms,
 * `parts_one` and `parts_other`. A comment above a text is for the translator.
 */
export const en = { ai, builder, chat, common, compare, counts, cube, desktop, errors, guide, home, jobs, library, look, machine, make, model, motion, names, pages, places, provider, runs, search, settings, share, shell, shortcuts, speech, tabs, timeline, tour, usage, versions, voice, welcome, when, workspace } as const;
