# The Library, samples and the getting-started guide

Someone new to Kinemate learns it on a sample machine: a palletizing cell. A small card points at the next button, in six
steps, and then offers short lessons. The sample comes from the internet, so the app stays small and a new sample needs no new app.

The **Library**, in the sidebar under **Workspace**, shows this sample and every other machine of the list. **Browse library** leads there too, from the Workspace page
while it has no workspace and from the first start.

## Where things are

- `packages/library`: the list of samples, their downloads, and a workspace made from one.
- `apps/web/src/server/samples.ts` and `/api/samples`: what the screens ask the helper for.
- `apps/web/src/components/library`: the Library page, its tiles and the details of a machine.
- `packages/library/pictures`: how the pictures of the machines are made, so all look equally big.
- `apps/web/src/components/guide`: the card, the list of steps in the sidebar and the window that starts the guide.
- `packages/ai/src/recording.ts`: plays a recorded run of Kinora's.

## The list

One JSON file at a fixed address names every sample (`LibraryList` in `packages/schema/src/library.ts`): its name in each
language, its edition and its one zip file, with an address, a size, a SHA-256 and `unpacked`, how many bytes come out of it.
A sample with one of them missing is left out. The helper asks for the list once a day at most, also once after an
update of Kinemate, and only when a screen shows a sample. With no internet it goes on with the list from before. A zip comes over https only. An item of a kind this app
doesn't know is left out, so later kinds can stand in the same list.

A zip is downloaded and unpacked in `library/samples/<id>/<edition>.<helper>-<id>.part` in the local data folder, which becomes
`<edition>` once every file is whole. So a sample is here whole or not at all. When Kinemate starts, it deletes the half ones a closed
Kinemate left, never those of another copy that is open (see [Two copies of Kinemate](ai-runs.md#if-the-app-closes-mid-run)). A zip with another SHA-256, with more bytes than the list says,
or with a file that would land outside that folder is refused. A higher edition takes the place of the older one.

The list and the zips are in the releases of [kinemate-library](https://github.com/yx-elite/kinemate-library): one release
for each edition of a sample, and one called `list` with only the list, as `list.json`. To change a sample, make a new
edition: never put another file in the place of a published one, because its SHA-256 stands in the lists that people already
have.

To try your own list, set `KINEMATE_LIBRARY` to its address. `http://127.0.0.1` is allowed there. Kinemate keeps the list for a
day, so delete `library/list.json` in the local data folder after you change yours.

### What a list can say of a machine

Kinemate 0.1.0 reads only what is named above. All of this came later, and each can be left out. One that is wrong is left out too, and
the machine stays.

| Name | What it is |
|---|---|
| `about` | What the machine does, in each language. One short line: it stands on the tile. |
| `model`, `author`, `licence`, `parts` | Its type number, who made it, the licence by its SPDX name (`CC-BY-4.0`), and how many parts it has |
| `motions` | How many cycles its motion has. Then it opens on the Motion page. The details say how many only when there is more than one. |
| `designs` | How many STEP files of it there are to compare |
| `guide` | `true` on the one machine the guide is written for. It needs a `recording.json`. |
| `tags` | One `kind`, up to two `job` and up to three `has`, by id. Their names stand in the list's own `tags`, in each language, so a new tag needs no new app. |
| `picture` | `light` and `dark`, each with an address, a size and a SHA-256. Made after the rule in `packages/library/pictures`. |

**A machine 0.1.0 can't open has the kind `machine`**, not `sample`, such as one whose `motion.json` has several cycles (format 2, see
"Several cycles" in [motion.md](motion.md)). All else in it is the same. 0.1.0 knows no such kind and leaves it out, so nobody is offered a file their Kinemate can't read.

**The palletizing cell always stands first.** Kinemate 0.1.0 offers only the first machine of the list and runs its guide on it, and a
newer one does the same when no machine says `guide`. `packages/library/test` has the list as 0.1.0 knew it and one with more
machines, and a test reads both the way 0.1.0 does.

## The Library

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/library-dark.webp">
  <img alt="The Library: three machines as tiles, each with its picture, its name, what it does, the size of its download and a button" src="images/library-light.webp" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/library-details-dark.webp">
  <img alt="The details of one machine: a big picture, its tags, its type, parts, motion, maker and licence, and the Download button" src="images/library-details-light.webp" width="480">
</picture>

One tile for each machine, with one button: **Download**, **Cancel**, **Open** or **Update**. A click anywhere else on the tile opens its details. A
download goes on while you are on another page. Before one starts, the helper checks that the disk has room for the zip and for what comes
out of it. **Open** makes a workspace of its own each time. While a newer edition waits, the one that is here still opens, from the details.

**Remove download** gives the room back. Your workspaces stay, and it can be downloaded again. The folder loses its name before its files
go, so a machine is here whole or not at all. What Windows holds meanwhile goes the next time or when the app starts. So nobody's own work may ever be kept in
`library/` of the local data folder.

Only the helper asks the internet, never the page. It asks GitHub for the list once a day at most, for each picture once, and for a zip when you
download it. These are plain requests with no name, no id and no cookie. As with any download, GitHub sees the internet address of the
computer and which file it asks for. Nothing else is sent.

The machines stand in sections (`sectionsOf` in `library-board.tsx`). There is one now, and its name shows only once there is a second.

The browser tests serve lists of their own (`apps/web/e2e/library.spec.ts`), so no test asks the internet.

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
