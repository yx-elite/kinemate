# Samples and the getting-started guide

Someone new to Kinemate learns it on a sample machine: a palletizing cell. A small card points at the next button, in six
steps, and then offers short lessons. The sample comes from the internet, so the app stays small and a new sample needs no new app.

## Where things are

- `packages/library`: the list of samples, their downloads, and a workspace made from one.
- `apps/web/src/server/samples.ts` and `/api/samples`: what the screens ask the helper for.
- `apps/web/src/components/guide`: the card, the list of steps in the sidebar and the window that starts the guide.
- `packages/ai/src/recording.ts`: plays a recorded run of Kinora's.

## The list

One JSON file at a fixed address names every sample (`LibraryList` in `packages/schema/src/library.ts`): its name in each
language, its edition and its files, each with an address, a size and a SHA-256. The helper asks for the list once a day at
most, and only when a screen shows a sample. With no internet it goes on with the list from before. Files come over https
only. An item of a kind this app doesn't know is left out, so later kinds can stand in the same list.

A download goes to `library/samples/<id>/<edition>.part` in the local data folder, and gets its name once every file is
whole. So a sample is here whole or not at all. A higher edition takes the place of the older one.

The list and the files are releases of [kinemate-library](https://github.com/yx-elite/kinemate-library), one for each edition
of a sample. The app reads `list.json` of the newest release, so every release must hold the whole list, not only what is new.

To try your own list, set `KINEMATE_LIBRARY` to its address. `http://127.0.0.1` is allowed there.

## What is in a sample

| Path | What it is |
|---|---|
| `module/` | A module's folder as Kinemate keeps it: `source/`, `cache/`, `placement.json`, `look.json` and `current.json`. The cache saves the reader the processing. When the app's cache recipe goes up, the sample is processed again on first open, so make a new edition then. |
| `recording.json` | One recorded run of Kinora's (`Recording` in `packages/schema/src/recording.ts`). |

Large files are packed with gzip (`unpacked` in the list). Before you publish a sample, look for names of people,
computers and folders in every JSON file: `importedBy` and `madeBy` must say Kinemate.

## The recorded run

On the sample, **Detect motion** plays a real run in about 40 seconds. No AI is asked, nothing is sent and no usage is
counted, so it works with no AI connected. The chat says **Recording** the whole time. The run asks one question. Each
answer has a real run of its own from there on. **Skip to end** goes on with the recommended answer. What the run hands
in is saved as a proposal, as after any run.

A recording holds only what Kinora said and looked at. Costs, plan limits and sessions stay out.

## The guide

How far you are is in `settings.json` (`guide`), so it is still there after a restart. `STOPS` in
`components/guide/guide-steps.ts` lists the places of each step. A place is an element with that name in `data-guide`.
The card points at the first place of the step that is on the page now, so it follows you whatever you do. No screen
knows about the guide beyond its marks.

After the six steps the list offers short lessons (`GUIDE_LESSONS`), such as the tour or a video. You pick one, in any
order, and can do it again. A place of a lesson can wait for another one (`after`): a click there, or Next, goes on. The
guide stays at the foot of the sidebar until you choose **Hide guide**.

With your own STEP file the same guide runs, without the step of the second file, and Kinora's run is a real one.

**Getting started** in your menu starts again on a new copy. The old copy stays.
