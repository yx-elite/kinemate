# Languages

Kinemate can show its buttons, menus and messages in more than one language. English is the first
one, and every other language is made from it. Simplified Chinese comes next. It is a **draft**: only
the people who make Kinemate see it, until every screen is translated and a person has checked it.

Part names, file names, Kinemate, Kinora, STEP and mm are the same in every language.

## Which language you see

1. The one you picked in **Settings › Appearance › Language**, saved as `language` in `settings.json`
   on this computer.
2. Else the first language your computer prefers that Kinemate speaks. The browser sends that list
   with every page, best first (`Accept-Language`).
3. Else English.

A new choice shows at once, with no reload. Another open window follows when you go to its next page.

Two languages that are written differently are not the same one: a computer in traditional Chinese
doesn't get simplified Chinese. A computer in `en-GB` reads the same English as one in `en-US`, but
its numbers and dates are written its own way.

The Language row shows only when there is more than one language to pick. To see the drafts, run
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
- **A comment above a text is for the translator.** Write one when a word can mean two things.
  "Appearance" is how the app looks, and "Look" is how the machine looks.
- **Write the whole key** in the code, never one put together from pieces. A test looks for each key to
  find texts no screen shows.
- **Call `t` when the screen is drawn**, inside a component or a function. At the top of a file it runs
  once and keeps the language of that moment. So a list with texts is a function:
  `const themes = () => [{ value: "light", label: t("…light") }]`. Lint fails on the others.

Numbers and dates come from the same package: `numberText(1234.5, 1)` is "1,234.5" in English and
"1.234,5" in German. `dateText(savedAt, { day: "numeric", month: "short" })` does the same for a date. A
number in a blank is written this way by itself.

Not every screen has moved yet. A file that has is in the `translated` list in
`apps/web/eslint.config.mjs`, and lint then fails on a text written straight into it. Add the file to
that list once its texts have moved.

**What stays English:** the names above, the words Kinemate sends to the AI, logs, and code. Kinora's
answers are its own words, so nothing here changes them.

## Find what was missed

One of the drafts is a test language, `[Tëšt låñgüågé]`: English with accents, about 40% longer, in
brackets. Pick it and look around:

- A text without accents was never moved into `packages/words`.
- A text with no bracket at its end is cut off, and would be in German too.

The browser test `apps/web/e2e/language.spec.ts` looks for both on every finished page. When you finish
a page, add it there.

## Add a language

1. Copy the shape of `packages/words/src/zh-CN.json` to a file named after the language, such as
   `de.json`. Leave out a text you haven't translated: it shows in English, never as a blank.
2. Add the language to `LANGUAGES` in `languages.ts`, by its own name ("Deutsch"), with `draft: true`.
3. Add its file to `resources` in `t.ts`.

The tests in `packages/words` then check every text: it is one that English has, it isn't empty, and it
has the same blanks. Take `draft` away once a person who speaks the language has checked it on screen.

## How it works

- `packages/words` uses [i18next](https://www.i18next.com). One plain `t()` works everywhere: in a screen,
  in a page the helper draws, and in the helper itself. It asks `locale()` each time it is called.
- The helper works for one person, so it holds one locale for all it does. The proxy
  (`apps/web/src/proxy.ts`) sets it before each page, with `setLanguageOf` in
  `apps/web/src/server/language.ts`.
- The page says its locale in `<html lang>`, and `InLanguage` (`components/in-language.tsx`) gives it to the
  window. A new locale draws the whole app again, so no old text stays. `KeepLanguage`, on every page,
  notices when another window changed the language.
- The browser tests run in English. Their helper offers the drafts too, for the tests in
  `language.spec.ts`.
