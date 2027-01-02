# Languages

Kinemate shows its buttons, menus and messages in English and in simplified Chinese. English is written
first, and every other language is made from it. A new language starts as a **draft**: only the people who
make Kinemate see it, until every screen is translated and a person has checked it.

Part names, file names, Kinemate, Kinora, STEP and mm are the same in every language.

## Which language you see

1. The one you picked in **Settings › Appearance › Language**, saved as `language` in `settings.json`
   on this computer.
2. Else the first language your computer prefers that Kinemate speaks. The browser sends that list
   with every page, best first (`Accept-Language`).
3. Else English.

A new choice shows at once, with no reload. Another open window follows when you go to its next page.

**Outside the pages:**

- **The desktop app** follows the same three rules for its start screen, its menu on a Mac, the right-click menu of a text field and the box that says why
  it could not start or has to close. Its menu changes together with the pages.
- **A shared file** is in the language of whoever opens it, not of who made it: the first one their browser prefers
  that Kinemate speaks, else English. The machine's name and the names of the views stay as their maker wrote
  them. It holds the languages that are finished on the day it is made. In the Share window the preview is in the language
  of the app.
- **A video** keeps the language it was recorded in.
- **Kinora** answers in the language you write in. The language of the app is only its first guess, when your message
  has no words of its own, such as after "Detect motion". When you ask for a language, such as "answer in
  Chinese", it keeps to that one for the rest of the chat. Names, reasons and questions come in it too. A
  chat is never translated.

Two languages that are written differently are not the same one: a computer in traditional Chinese
doesn't get simplified Chinese. A computer in `en-GB` reads the same English as one in `en-US`, but
its numbers and dates are written its own way.

The Language row shows only when there is more than one language to pick. To see drafts and the test language, run
`pnpm dev`, or start the app with `KINEMATE_DRAFT_LANGUAGES=1`.

## Write a text

Every text is in `packages/words/src/en/`, one file for each place in the app. A screen shows it by its
key:

```ts
import { t } from "@kinemate/words";

<SettingsRow label={t("settings.appearance.theme.name")} />
```

- **A key says where a text stands, not what it says**: `settings.appearance.theme.name`, never
  `settings.theThemeOfTheApp`. So the English can change, and no translation is lost.
- **Write one whole sentence.** Never put one together from pieces: another language has another order
  of words. What changes goes in a blank: `"The theme was not saved. {{why}}"`, shown with
  `t("…notSaved", { why })`. TypeScript asks for every blank.
- **A count has two forms**, `parts_one` and `parts_other`, and both are shown with
  `t("…parts", { count })`. A language with other forms, such as Polish, adds its own.
- **The words are professional:** short, and the ones engineers know from CAD programs. The rules are under "UI" in
  `AGENTS.md`.
- **A comment above a text is for the translator.** Write one when a word can mean two things.
  "Appearance" is how the app looks, and "Look" is how the machine looks.
- **Write the whole key** in the code. Only a piece after the first may come from a value that TypeScript knows, such
  as `` t(`speech.quality.${quality}`) `` or `` t(`make.checks.${check}.name`) ``. A test looks for each key to find texts nobody reads.
- **Call `t` when the screen is drawn**, inside a component or a function. At the top of a file it runs
  once and keeps the language of that moment. So a list with texts is a function:
  `const themes = () => [{ value: "light", label: t("…light") }]`. Lint fails on the others.

Numbers and dates come from the same package: `numberText(1234.5, 1)` is "1,234.5" in English and
"1.234,5" in German. `dateText(savedAt, { day: "numeric", month: "short" })` does the same for a date. A
number in a blank is written this way by itself. `listText(names)` is "Lift, Gripper and Belt".

`{{agent}}` is a blank that fills itself with Kinora's name.

Texts that stand one after the other, such as two reasons, are joined by `sentences`, never by a space of your own: a Chinese
sentence has none after it.

A sentence with a link, keys or bold words in it is still one text. `drawn` in `apps/web/src/lib/drawn.ts`
puts the drawn thing in its blank, so each language can put it where it belongs:
`drawn("…happened", { person: <b>{name}</b> })`.

Texts that many screens share have a file of their own. Look there first: `common` (Cancel, Done), `counts`
("4 parts"), `when` ("5 min ago"), `pages`, `shortcuts`, `machine` and `runs`. The functions in
`apps/web/src/lib/when.ts`, `module-facts.ts` and `run-text.ts` write most of them.

Lint fails on a text written straight into a screen. The few files it leaves alone are in `englishFiles` in
`apps/web/eslint.config.mjs`: their words are for the team, the logs or Kinora, not for a person who reads their
own language. Never add a screen there.

### A message with two readers

Some sentences are read by a person and by Kinora, or by a person and a log: an error, or why a change was
refused. The person reads them in their language, and the other one in English. So the code keeps the text
and its values, not a finished sentence:

```ts
import { inEnglish, say, told } from "@kinemate/words";

const problem = say("errors.moduleExists", { name });
told(problem); // in the language of the app
inEnglish(problem); // in English, its numbers as the code has them

throw new KinemateError("MODULE_EXISTS", problem); // .message is told, .english is for Kinora and the logs
```

- `say` writes nothing yet, so it may stand at the top of a file.
- A blank can hold another `say`, and a list of them is said one after the other.
- `asIs(words)` holds words from outside Kinemate, such as what another program answered.
- A check of a shape (Zod) that a person can fail uses `addProblem` or `refusing` from `packages/schema`, and
  `problemsOf` reads it back.

The helper writes the sentence, not the window: it works for one person, so it knows the language. A
screen shows what it gets, and never reads the words to find out what happened. That is what an error's
`code` is for, and a chat row's `tool`.

**What stays English:** the names above, the words Kinemate sends to the AI, logs, and code. Kinora's
answers are its own words, so nothing here changes them. Which language it writes in is the last part of
`RUN_INSTRUCTIONS` in `packages/ai/src/run-prompt.ts`, one text for every AI. When your screen isn't in English,
each turn also starts with its language and the names on it (`screenNow`), so Kinora sends you to the page
you see.

## Change or add a text: the Chinese too

Every finished language is written in the same change as the English. A test in `packages/words` fails and names
the texts that are new, or whose English changed since they were translated. Then:

1. Write them in `packages/words/src/zh-CN.json`. The fixed words and the way to write are in the [Chinese word list](chinese-words.md).
   If you don't read Chinese, let an AI write them with that list, and say so in your pull request.
2. Run `pnpm --filter @kinemate/words translated`. It notes in `packages/words/made-from/` which English the texts are made
   from. That is how the test knows.

## Find what was missed

One of the drafts is a test language, `[Tëšt låñgüågé]`: English with accents, about 40% longer, in
brackets. Pick it and look around:

- A text without accents was never moved into `packages/words`.
- A text with no bracket at its end is cut off, and would be in German too.

The browser test `apps/web/e2e/language.spec.ts` looks for both on every page, and in the menus, cards and
windows that open on it. When you add a page or a card, add it there. The test can't see two texts that lie
over each other, so also look at your page yourself in the test language.

## Add a language

1. Copy the shape of `packages/words/src/zh-CN.json` to a file named after the language, such as
   `de.json`. Leave out a text you haven't translated: it shows in English, never as a blank.
2. Add the language to `LANGUAGES` in `languages.ts`, by its own name ("Deutsch"), with `draft: true`.
3. Add its file to `resources` in `t.ts`.

The tests in `packages/words` then check every text: it is one that English has, it isn't empty, and it
has the same blanks. Take `draft` away once a person who speaks the language has checked it on screen. From then
on no text of it may be missing or old.

While you type in some languages, such as Chinese, the letters of a word come first and the word after. `instrumentation-client.ts`
keeps those keys away from the whole app, so a field needs no check of its own for Enter.

## How it works

- `packages/words` uses [i18next](https://www.i18next.com). One plain `t()` works everywhere: in a screen,
  in a page the helper draws, and in the helper itself. It asks `locale()` each time it is called.
- The helper works for one person, so it holds one locale for all it does. The proxy
  (`apps/web/src/proxy.ts`) sets it before each page, with `setLanguageOf` in
  `apps/web/src/server/language.ts`. When the helper started again under an open window, that window's first
  question sets it (`firstLanguage`).
- The page says its locale in `<html lang>`, and `InLanguage` (`components/in-language.tsx`) gives it to the
  window. A new locale draws the whole app again, so no old text stays. `KeepLanguage`, on every page,
  notices when another window changed the language.
- **A bundle keeps only the texts it shows**, in every language. `packages/words/scripts/only-used-texts.mjs` reads the
  code and leaves the others out: a shared file shows about twenty of 2,600, and all of them would be 90 KB
  more in every file. It finds a key as the test does, so write it whole.
- The desktop app's own files are plain `.cjs`, which TypeScript doesn't read. They ask `t` from `words.cjs`, made by
  `apps/desktop/build.mjs`, and a test in `packages/words` checks that each key exists.
- A page that can't know its reader's language, such as the line in a shared file for a program that runs nothing, says it
  in every language (`inEveryLanguage`).
- The browser tests run in English. Their helper offers the drafts too, for the tests in
  `language.spec.ts`.
