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
language, its edition and its one zip file, with an address, a size, a SHA-256 and `unpacked`, how many bytes come out of it.
A sample with one of them missing is left out. The helper asks for the list once a day at most, and only when a screen shows
a sample. With no internet it goes on with the list from before. A zip comes over https only. An item of a kind this app
doesn't know is left out, so later kinds can stand in the same list.

A zip is downloaded and unpacked in `library/samples/<id>/<edition>.<helper>-<id>.part` in the local data folder, which becomes
`<edition>` once every file is whole. So a sample is here whole or not at all. When Kinemate starts, it deletes the half ones a closed
Kinemate left, never those of another copy that is open (see [Two copies of Kinemate](ai-runs.md#if-the-app-closes-mid-run)). A zip with another SHA-256, with more bytes than the list says,
or with a file that would land outside that folder is refused. A higher edition takes the place of the older one.

The list and the zips are in the releases of [kinemate-library](https://github.com/yx-elite/kinemate-library): one release
for each edition of a sample, and one called `list` with only the list, as `list.json`. To change a sample, make a new
edition: never put another file in the place of a published one, because its SHA-256 stands in the lists that people already
have.

To try your own list, set `KINEMATE_LIBRARY` to its address. `http://127.0.0.1` is allowed there.

## What is in a sample's zip

| Path | What it is |
|---|---|
| `module/` | A module's folder as Kinemate keeps it: `source/`, `cache/`, `placement.json`, `look.json` and `current.json`. The cache saves the reader the processing. When the app's cache recipe goes up, the sample is processed again on first open, so make a new edition then. |
| `recording.json` | One recorded run of Kinora's (`Recording` in `packages/schema/src/recording.ts`). |

Before you publish a sample, look for names of people, computers and folders in every JSON file: `importedBy` and `madeBy`
must say Kinemate.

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

While a dialog is open, or a drawer on a phone, only a place in it counts. If the step has none there, the card and its
ring are away until it closes. An open menu or popover is small, so the card stays, but under it; in a dialog
it hides until the menu closes. A step whose place is in the menu has its card over the menu, beside that place.

After the six steps the list offers short lessons (`GUIDE_LESSONS`), such as the tour or a video. You pick one, in any
order, and can do it again. A place of a lesson can wait for another one (`after`): a click there, or Next, goes on. The
guide stays at the foot of the sidebar until you choose **Hide guide**.

With your own STEP file the same guide runs, without the step of the second file, and Kinora's run is a real one.

**Getting started** in your menu starts again on a new copy. The old copy stays.
