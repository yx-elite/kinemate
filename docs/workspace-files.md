# Workspace files

Kinemate keeps two kinds of files:

- **A workspace** is a folder you can share, such as one on a network drive. Everyone who opens it
  sees the same machines.
- **Your settings** stay on your own computer. Teammates never see them.

Every file is plain JSON, so you can open it in any text editor. Each one starts with
`"format": 1`. A later Kinemate that changes a file's shape raises that number, so it can still
read the older files. An older Kinemate opens a module with such a file too, to look only. See [Raise a format](#raise-a-format).

The exact shape of each file is in `packages/schema`, checked with Zod. Only
`packages/workspace` reads or writes them.

## A workspace folder

A workspace is a folder whose name ends in `.kinemate`, such as `Line A.kinemate`.

```
Line A.kinemate/
├── workspace.json
├── exports/
└── modules/
    └── infeed/
        ├── module.json
        ├── look.json
        ├── placement.json
        ├── motion.json
        ├── current.json
        ├── lock.json
        ├── lock-beats/
        ├── source/
        │   ├── rev01/
        │   │   ├── model.step
        │   │   └── revision.json
        │   └── rev02/
        ├── versions/
        │   ├── v001/
        │   │   ├── version.json
        │   │   ├── note.json
        │   │   ├── motion.json
        │   │   ├── look.json
        │   │   └── placement.json
        │   └── v002/
        ├── history/
        │   └── 2026-12-17T10-22-05-123Z-1a2b3c4d.json
        ├── proposals/
        │   └── p001/
        │       └── proposal.json
        └── cache/
            └── rev01/
                └── r5/
                    ├── tree.json
                    ├── parts.json
                    └── model/
                        ├── model.glb
                        ├── model-far.glb
                        └── model.json
```

| File or folder | What it holds | When it is written |
|---|---|---|
| `workspace.json` | A random id, the name, the units (always mm), who made it and when, and the names its folder had once it was renamed. The id stays the same when the folder is copied or moved: see [Copies, moves and other paths](#copies-moves-and-other-paths). | When the workspace is made, and when it is renamed |
| `exports/` | Files made for use outside Kinemate, such as a machine as one HTML file or a video of it (MP4). A new one never takes the place of an old one. See [share.md](share.md). | When anyone saves a file in the Share window |
| `modules/<id>/` | One machine part that one person builds at a time, such as an infeed. The folder name is the module's id. It comes from the name: "Pick & Place" gets `pick-place`. When a module of another name has that folder, a new one gets the next free one, such as `pick-place-2`. | When the module is added |
| `module.json` | The id, the name as it was typed, and who made it and when. The name is unique in the workspace, upper and lower case alike, and it alone says whether a name is free. | When the module is added, and when it is renamed |
| `lock.json` | Who is building this module right now, and since when. Missing when nobody is. | Each time someone starts building |
| `lock-beats/` | The heartbeat that shows the builder is still there. | Every few seconds while someone builds |
| `source/revNN/model.step` | One imported STEP file, copied byte for byte. | Once, when the file is imported |
| `look.json` | How the module is shown: what its builder chose, such as the light on the machine (`light`: the scene, the sun and the brightness), what shows behind it (`background`: the backdrop, a colour of your own and the factory's type and layout), what its parts are made of (`materials`: by CAD colour and by part) and how fine it is drawn (`quality`: the level, the sharpness and the shadow, see `docs/viewer.md`), and the builder's answers about fasteners (`fasteners`: by part name, `true` or `false`, see `docs/viewer.md`), and the views the builder saved (`views`: a list in the builder's order, at most 200, each an id, a name, where the camera stands and looks, in metres in the machine's own frame, maybe the parts it is for, which it frames afresh each time, and maybe where it cuts the machine (`cut`: a `normal` one unit long and a place `at` along it, in the same frame, see `docs/viewer.md`); the first nine go with Shift and 1 to 9), and which belts and groups always or never show their motion arrow (`arrows`: by belt or group id, `always`, `stops` for a belt that stops between runs, or `never`; one left out follows the rule), and the showcase tours (`tours`: 1 to 20 for each cycle, its main one first, each an `id`, the `cycle` it is for (only in format 2; without it, the one a module starts with), maybe a `name` of at most 40 letters, its `look`, `cinema`, `caption` or `callout`, maybe the parts its film hides in every shot (`hides`: a list of paths, at most 20,000), and its `shots`, at most 100, each an id, a title, maybe words, maybe the parts it frames, the side it looks from, its camera move, its length in seconds (1 to 600), maybe its step, maybe where it stands on the tour's line (`at`: seconds from the start of its step, or of the cycle when it has none, and may be below 0; `cycle`: which loop of the cycle, 1 when left out; without `at` it follows the shot before it), and maybe its own camera (`camera`: a `start` and an `end`, each a `position` and a `target` in mm in the drawing's axes, and maybe what it `follow`s: the id of a group, or the path of a part inside one), and maybe how the tour goes into it (`transition`: `cut` or `fade`; left out, it glides), and maybe what it draws see-through (`seeThrough`: `auto` for the parts in the way, or a list of paths; left out, nothing), and maybe the parts it hides beside those of the whole tour (`hides`) and the ones of those it shows again (`shows`); a tour without `shots` is made from the motion, and one with an empty list has none yet; without `tours` there is one tour, made from the motion, see `docs/motion.md`). A file from before there were several holds one `tour`: it is read as the first of the `tours`, and the next save of the look writes it that way. **A Kinemate from before that knows no `tours`, and leaves them out when it saves this file. So on a shared drive, update Kinemate on every computer before you make several.** Versions saved with a new Kinemate keep their own copy. A module without it shows fine, because everything not chosen is worked out. | When the builder changes the look |
| `placement.json` | How the module's machine stands in the world, as its builder chose it: which axis of the drawing is up (`up`: `y` or `z`), which side is its front (`front`: one of `+x`, `-x`, `+y`, `-y`, `+z`, `-z`, across the up axis), and the floor's height (`floor`: mm along the up axis, the face the machine stands on). The front and the floor are kept only with the `up` they were set with, so a file with either one always has `up`, and a new up axis drops both. What is absent is worked out: the up axis from the design program, the front that already faces the workspace's front, the floor at the lowest point. It is the module's own data, apart from its look, for a later layout of many modules. Before this file, `look.json` held the builder's `up`: while a module has no `placement.json`, that old `up` still counts, and the next save of the placement or the look writes it into `placement.json`. | When the builder changes the placement |
| `motion.json` | What moves and the machine's cycle (the `MotionFile` shape): the belts, groups and stations accepted from proposal `fromProposal`, the cycle's `steps`, the cycle time you aim for (`target`, seconds), if any, and what an update to a new STEP file left to check (`toCheck`). A step moves a group to `to` (mm or degrees) with a motion profile, or runs a belt, carrying its pallets to the station `to` when it names one. Each starts first, after another step ends, or with another step, plus a wait; it records who set it last (`by`: `you` or `kinora`), Kinora's reason (`why`) and whether its time is still an estimate (`guess`). Steps never wait for each other in a loop. With several cycles it has format 2 and a list of `cycles`. See [motion.md](motion.md). | When the builder accepts a proposal or changes the cycle |
| `source/revNN/revision.json` | The file's original name, its size, its SHA-256, who imported it and when, and the design program its header names, such as "Autodesk Inventor 2025". `waits` says it was imported to look at first: the module stays on its file until someone updates it to this one. The same file is never saved twice. | Once, with the STEP file |
| `current.json` | The STEP file the module is on (`revision`) when a restore or an update chose one, and the newest STEP file at that moment (`newest`), not counting one that `waits`. Once a newer file is imported, the choice ends by itself and the module is on the newest again. After a restore, an update or a rewind it also holds Kinora's newest proposal at that moment (`pastProposal`): that one and the ones before it never play as a draft again. Importing a file the module has already puts it back on that one. `mark` is new after each restore, each update and each rewind, see "All at once" below. For a moment it also holds the new motion, look and placement (`machine`, see "All at once" below). Missing, or damaged, means the newest. While the disk can't read it, nobody knows which file the module is on, so reading waits a moment and then fails. The Workspace page and the list of modules then say that this module can't be read. | When the builder restores a version, updates to a new STEP file, or imports a file the module has |
| `versions/vNNN/version.json` | A saved version: which revision it was made from, who saved it and when, and `full: true` when its folder also keeps the module's files. Versions saved before Kinemate kept them have only this file. | Once, when you save a version |
| `versions/vNNN/motion.json`, `look.json` and `placement.json` | Copies of the module's files as they were, so the version plays and looks the same years later. `motion.json` is missing when no proposal was accepted yet. A save makes the whole version in a `.saving-<id>/` folder inside `versions/` and renames it to `vNNN/` as its last step, so a version is there whole or not at all. Nothing is saved when the STEP file and all three files are as the newest version keeps them. | Once, when you save a version |
| `versions/vNNN/note.json` | The version's note, one line of at most 120 characters, such as "Before the gripper change". The one part of a version that can change: the builder can write or clear it later. | When you save with a note, or change it |
| `versions/vNNN/deleted.json` | A deleted version. The folder stays, so its number is never used again. | When you delete a version |
| `history/<time>-<random>.json` | One thing that happened to the module: who started building, took over (and from whom), stopped, saved, restored (and which version keeps the work from before) or deleted a version, and when. One file per event, written once by the app that did it, so two computers never write the same file. A crash writes no "stop": the take-over after it says whose lock it took. Writing it never stops the work. | Each time it happens |
| `make/` | A design Kinora makes, only with Design on. `make.json`, `made.json`, `story.json` and `change/change.json` have a `format`. See [Design](design.md). |
| `proposals/pNNN/proposal.json` | What one AI run handed in: what moves (belts, moving groups, stations) and a first draft of the cycle, with the part list it was made from (revision, SHA-256, recipe), who ran it and when, the model, the cost and time so far, the engineer's message that turn, and every question Kinora asked with the answer. `cycle` names the cycle it is for, in format 2, and format 1 is for the cycle a module starts with. `copyOf` names the proposal it is a copy of, when a rewind made a draft wait again. A save makes it in a `.saving-<id>/` folder inside `proposals/` and renames that to `pNNN/` as its last step, so a proposal is there whole or not at all. Everyone can read it; the chat that led to it stays on the computer that ran it. See [ai-runs.md](ai-runs.md). | Once, by the builder's computer, the moment Kinora hands it in |
| `cache/` | Results the computer can make again from the source files. Safe to delete. The parts tree and the part list are written on one line, without spaces, because a part list can be tens of MB. | When a STEP file is processed |
| `cache/revNN/rN/tree.json` | The parts tree of one revision: every part's path, name and design. It also holds the STEP file's SHA-256 and the recipe number `rN`, so a stale result is never used. See [geometry.md](geometry.md). | Right after the import, by the builder's computer |
| `cache/revNN/rN/parts.json` | The part list: every placed part that has a solid shape, with its path, where it sits and its box, and each different shape measured once (volume, area, moments, colour, and whether it is a fastener: `sure` by its name, `maybe` by its shape). All in mm, whatever unit the STEP file uses. Parts with no volume, such as surfaces, are listed under `skipped`. It names the STEP's SHA-256 and the recipe, like `tree.json`. | When the builder's computer has read the STEP file in full |
| `cache/revNN/rN/model/` | The 3D files the browser opens: `model.glb`, the full model, and `model-far.glb`, a simpler copy with the same parts in the same order for parts far from the camera. Every drawn copy carries its path from the tree. `model.json` is written last and says what the files hold: their sizes, the counts, how long each step took, the peak memory and any warnings. The folder is made in the job's folder on the builder's own disk, copied into a `.publishing-<id>/` folder beside it, and renamed into place in one step, so a reader sees all of it or none of it. A `model/` folder whose `model.json` doesn't match the revision, such as one copied by hand, is deleted first and made again. The browser keeps a 3D file for a year only under an address that names when its `model.json` was made, and only while that `model.json` still says the file's size; any other time it asks again, so a file made anew is never shown old. | When the builder's computer has finished processing |
| `cache/revNN/rN/.job-<id>/` | A job that is still running. It holds only `job.json`, which says who runs it, which step runs, and a `beat` number that goes up every 5 s while its builder holds the lock. Teammates' Kinemate reads it to show "Engineer A's computer is processing rev02", and says it stopped once the beat has stood still for 2 minutes. Removed when the job ends. | While a job runs |

Most files are written once and never changed. A new import or a new version gets a new folder
instead. That way two computers never write the same file at the same time, which matters on a
network drive.

Every file is written under another name first, and gets its real name once the disk has really kept what is in it. So
neither a crash nor a power cut leaves half a file, or an empty one, in the place of a good one.

Only the builder writes into `cache/`, and only while still holding the lock. Teammates read the
results. A job runs in a folder on the builder's own disk (see [Local copies](#local-copies)):
only its `job.json` and its checked result reach `cache/`. When you start building, Kinemate
deletes job and `.publishing-` folders left by a crash, half-written files (`<name>.<id>.tmp`) anywhere
in the module, and recipe folders older than its own. A
newer recipe's folder stays, for a newer Kinemate on your team. Then, if the revision the module is on has no
finished results, it processes it again by itself. A cache file that can't be read, such as one cut
short, counts as missing: it is made again, and the helper's log says which file it was.

## Versions and restore

**Save version** keeps the module as it is now: the STEP file it is on, and copies of its
`motion.json`, `look.json` and `placement.json`, with an optional note. Only the builder saves:
from the Versions card on the Overview, from the building chip's card on the 3D stage, or with
⌥⌘S (Ctrl+Alt+S on Windows), which opens the same note card. Kinemate saves every change by itself,
so ⌘S (Ctrl+S) makes no version: it only says so, instead of the browser's "Save page" box. A new
STEP revision comes only from importing a file. A version waits for every edit made before Save,
also one still on its way, such as a Look choice, which is sent a moment after you stop.

**Restore** brings a version back, for the builder. It is refused when the version's STEP file is
gone, before anything changes. Then, in this order:

1. The work as it is now is saved first, as the next version with the note "Before restoring
   vNNN". When a version keeps the work just as it is, such as right after a restore, nothing new
   is saved.
2. The version's motion, look and placement take the place of the module's, and the module is put on
   the STEP file the version was made from, all at once (see below). A motion the version didn't
   have is removed.
3. That file's processing starts by itself when its results aren't there.

The restored motion plays at once, and you can change it. What Kinora handed in before the restore is no
draft any more, also a draft you had not accepted yet: it stays saved in `proposals/`, but it never plays over
the motion you brought back. The window that asks before a restore says so while a draft waits. The next
proposal Kinora hands in is a draft again. A version from before
Kinemate kept the module's files leaves the motion as it is, but it ends a draft too: that may name parts of the
other STEP file.

A failure halfway, such as a takeover, leaves the save from step 1, so the work from before is
never lost. A version from before Kinemate kept the module's files brings back only its STEP file.

**Updating to a new STEP file.** `importStep` with `waits` saves a new revision, and the module stays on
the one it is on, until you compared the two. The app imports so whenever the module has a motion.
`updateRevision` then puts the module on it, for the builder:

1. The work is carried over to the parts of the new file (see "Keeping your work" in
   [geometry.md](geometry.md)). If that fails, nothing changes.
2. The work as it is now is saved first, as the next version with the note "Before rev02", unless a
   version keeps it already. So a restore brings back everything as it was, to the letter.
3. The new motion, look and placement and the new STEP file take their place, all at once.

What Kinora handed in before is no draft any more, as after a restore: it names the parts of the old
file. Neither is what a run hands in later that started before the update, and a change it makes to the
motion or the tour is refused. So is **Undo** of a change Kinora made before it. A plain import ends no
draft: it plays on, and you can still accept it.

**Rewind to here** in Kinora's chat brings the motion, the look and the placement back too, but from files on the builder's own
computer, and never another STEP file. It adds no version. See "Rewinding" in [ai-runs.md](ai-runs.md#rewinding).

**All at once.** A restore, an update and a rewind change up to four files, and a crash or a takeover could stop
between them. So `switchTo` writes everything into `current.json` first, in one safe write:
`revision`, and `machine` with the motion, the look and the placement. Before that write nothing
changed. From then on everyone reads what is in `machine`, and not the files. Then each goes into
its own file, and `machine` is taken out again. When something stops that halfway, the next one who
builds finishes it as they start, and so does the next save of any of these files (`settle`), and the
next run of Kinora's.

Each restore, each update and each rewind has a `mark` of its own, a random text, which stays in `current.json`. A plain
import keeps the last one:

- **Reading.** `readMachine` reads `current.json` before and after the three files. When it changed in
  between, it reads them all again, so nobody gets the motion from before with the look from after.
- **Saving the look or the placement.** A page is shown with the mark of that moment (`switchMark`), and
  sends it along with each save. A save from a page that shows the module from before the switch is refused, so it
  can't put the old parts back (`MODULE_SWITCHED`): the page must be reloaded. The motion has its own stamp for
  this (see [motion.md](motion.md)).
- **Kinora's work.** A run remembers the mark it started with. It is kept with each proposal and with each
  change in the chat. A proposal with another mark than the module's is no draft, and a change with another one
  can't be undone (`UNDO_OUTDATED`). Work from before Kinemate kept marks has none, and counts while the module
  has none either.

**Viewing.** The module's name on the 3D stage is the switch for what the stage shows. After the
name comes only what matters: a green dot while the module has changes no version keeps, or, small
and grey, the saved version or other STEP file on the stage. Its menu lists the newest versions,
one line each (number, note and day; who saved it and when shows when you point at it), with a
check on what the stage shows. The version the module is just like leads to the module as it is
now. Only while no version keeps the module as it is does a **Current** row, marked "Changed", stand
on top. The STEP files are in a smaller menu, and the Versions page lists everything. A version whose
`version.json` can't be read, because it is damaged or a newer Kinemate saved it, stands in its own place on the
Overview and the Versions page, with the reason and no buttons. The others work as always.
A saved version (`?version=v003`) shows its own STEP file, motion, look and placement. Another
STEP file (`?revision=rev01`) shows with the module's own look and motion. Both are read-only, for
the builder too, with a note on the stage and **Back to current**. The version that keeps the module
just as it is now is marked Current and offers no Restore, which would change nothing.

## Copies, moves and other paths

Every page and every request names a workspace by its id on your recent list, and the list says where
its folder is. A copy of a folder has the same id in its `workspace.json`. So when you open a folder
by its path, Kinemate compares it with the folders your list has for that id:

| What you open | What Kinemate does |
|---|---|
| A copy, such as a backup, while the first folder is still there | It counts as a new workspace. It gets its own id on your list, so the Workspace page shows both, each with its own pins and chats. Your open windows stay in the first folder. |
| The same folder by another path, such as its network path instead of a drive letter, or a link | It is the workspace you have already, at the path you opened first. |
| A folder that was moved or renamed | The list follows it. Its pins and chats stay with it. |
| A backup you put back in the same place | The same workspace as before. |
| A backup or a copy, while the first folder is gone | It takes the first one's place, with its pins and chats, like a move. |
| A folder on your own disk, while the drive of the first one is away | A copy. The windows of the first one wait for its drive. |
| A folder on another drive, while the drive of the first one is away | The same workspace: its drive may have a new letter or name. |

"The same folder" means the same folder number on the same drive, not the same name. Nothing is
written into the folders for this: a copy's own id is only in your settings, so opening a copy never
changes anything for your team. Which folder is the first one and which is the copy only says which one
your list had first.

A few cases Kinemate can't tell. One folder that is shared twice, under two share names, counts as two
workspaces. The builder lock still keeps you from building in both.

## Deleting a module or a workspace

**A module** is deleted from its menu, after you type its name: "..." in its page header, or "..."
or a right-click on its tile in the workspace or its row in the sidebar. It is refused while someone else
may be building it (see [builder-lock.md](builder-lock.md#deleting)). Its jobs and heartbeat stop
first. Then its folder is renamed to a hidden `modules/.deleting-<name>-<id>/` in one step, so
nobody opens it half deleted, and that folder is deleted. Module lists skip folders whose name
starts with a dot. This computer then forgets the module: its pin, its place among those you opened, its
jobs, and your chats about it. So a new module with the same name, which gets the same folder, starts with
nothing of the old one.

**Renaming a module** changes only the name in its `module.json`. Its folder keeps its id, so links
and open windows keep working. The same lock rule applies. The screen sends the name it showed, and
when someone renamed the module first, nothing is saved: the page shows their name, and saving again
renames it anyway.

**A workspace** is renamed from its "..." menu or with the pencil beside its name on its page. The name in
`workspace.json` changes and the folder gets the new name too, so "Line 4" is in `Line 4.kinemate`. It is
refused when another folder there has that name. The screen sends the name it showed, as for a module.
The folder keeps its old name while someone else may be building one of its modules, while a job, an AI run
or an import of yours works in it, and while another program holds a file in it open. The app says so, and
renaming it to the same name again tries the folder again. A module you only have open for building goes on in
the new place, with the same lock. A link, or a folder without `.kinemate` at its end, never changes.

`workspace.json` then lists the names the folder had in `folders`, the newest one last. While the folder waits for
its new name, it still has the one before. When a
workspace is gone from the place a computer knows, Kinemate looks at the `.kinemate` folders beside it. It
follows the one with the same id that lists the old name, and whose own name is the last of the listed ones that is there. So the lists
and open windows of your teammates find the folder again. A copy has a name of its own, so it is never taken.

**A workspace** is deleted from its "..." menu, on its card or its row in the sidebar, after you type
its name. It is refused while anyone else may be building one of its modules (see
[builder-lock.md](builder-lock.md#deleting)). Kinemate touches only a `.kinemate` folder whose
`workspace.json` still has the id it had when you opened it, so a folder that was moved or replaced is
never touched. The folder is moved under its own name to the computer's Trash (macOS, Linux) or Recycle
Bin (Windows), so it can be put back and opened again with **Open folder**. Its active locks on this
computer are freed first, so no old lock stands in the way when it comes back. Once moved, it leaves
your recent list and pins, and this computer forgets its modules (including your chats about them).

When the Trash or Recycle Bin can't take the folder — such as on a network drive, with the Recycle Bin
turned off, or when the folder is too big for it — nothing is deleted, the folder keeps its name, and
everything stays on your lists. Kinemate tells you and asks in a second dialog whether to delete it
permanently instead. Only then does it rename the folder to a hidden `.deleting-<name>-<id>/` beside it
and delete it for good, as a module delete does.

Deleting a module (or deleting a workspace permanently) deletes for everyone and can't be undone. If
another program holds a file open, such as on Windows, the hidden folder stays and the message names it,
so you can delete it by hand. The module or the workspace itself is gone then too, from every list.

How the lock and its heartbeat work is in [builder-lock.md](builder-lock.md).

## Local copies

Some files are big and only this computer's worker reads them. They stay on this computer's own
disk, never in the workspace, so teammates never see them and a network drive never slows them
down.

| System | Where |
|---|---|
| macOS | `~/Library/Caches/Kinemate/` |
| Windows | `%LOCALAPPDATA%\Kinemate\Cache\` |
| Linux | `~/.cache/Kinemate/` |

```
Kinemate/                      the folder above
├── steps/
│   └── <SHA-256>/             one folder per STEP file, named by its SHA-256
│       ├── model.step         a copy of the STEP file
│       ├── reopen-r2.xbf      the fast reopen copy
│       └── pieces/            only for a file too big to read whole
│           ├── <key>.step     the cut-out of one piece
│           └── <key>-reopen-r2.xbf   its fast reopen copy
├── jobs/
│   └── job-<helper>-<id>/     a job that runs on this computer
├── runs/
│   └── run-<helper>-<id>/     an AI run that goes on on this computer
├── helpers/
│   └── <helper>.sock          where a helper that runs listens, on macOS and Linux
├── chats/
│   └── <chat id>/             the folder the AI program works in for one chat
└── .copying-<id>              a STEP file that is still being copied in
```

| File | What it holds | When it is written |
|---|---|---|
| `steps/<SHA-256>/model.step` | A byte-for-byte copy of an imported STEP file. The worker only ever reads this copy, never the workspace's, so it never waits on a network drive. | During the import, at the same time as the workspace copy, at no extra wait. For a file this computer didn't import, such as a teammate's, before its first job: copied from the workspace and kept only if its SHA-256 matches the revision |
| `steps/<SHA-256>/reopen-r2.xbf` | The fast reopen copy: OpenCascade's own binary copy of the shapes, names, colours and tree of that STEP file. See [geometry.md](geometry.md#the-fast-reopen-copy). | The first time this computer processes the file |
| `steps/<SHA-256>/pieces/<key>.step` | For a file too big for this computer's memory: the cut-out of one piece, a smaller STEP file that holds only some of its sub-assemblies. The key is a fingerprint of what the piece holds and of how cut-outs are made (`CUT_RECIPE` in the worker), so a piece that comes out the same next time is cut only once, and a newer way of cutting never opens an old cut-out. See [geometry.md](geometry.md#piece-by-piece). | The first time this computer processes the file piece by piece |
| `steps/<SHA-256>/pieces/<key>-reopen-r2.xbf` | The fast reopen copy of one piece. | When that piece is first read |
| `jobs/job-<helper>-<id>/` | One job that runs on this computer: its request, the worker's log and what the worker made, such as each piece's part list and raw GLB. What the worker is still writing for `steps/` stands here too, and gets its place there in one rename once it is whole: a fast reopen copy, a cut-out, and the cut job's record index, which only that job needs. Two copies of Kinemate can process the same STEP file at once, so nothing half written stands in `steps/`; what an older Kinemate left there goes at the next processing of that file. Teammates can change files in the workspace, so a job's files never go there. The job deletes its folder when it ends, and a helper that starts deletes any that a crash left, never those of another Kinemate that is open. | While a job runs |
| `runs/run-<helper>-<id>/` | One AI run that goes on on this computer: the tool box's `request.json`, Kinora's questions and the engineer's answers, the heartbeat `beat`, the proposal as handed in, and `note.json`, the run's usage so far. The run deletes its folder when it ends. When a helper starts, it turns any folder a crash left, never one of another Kinemate that is open, into an `app-closed` usage line, then deletes it. See [ai-runs.md](ai-runs.md). | While an AI run goes on |
| `helpers/<helper>.sock` | An empty socket. Another Kinemate that starts knocks on it to see that this one still runs, so it leaves its jobs, runs and downloads alone. When the path is too long for a socket it is `/tmp/kinemate-<helper>.sock`, and on Windows a named pipe, with no file. See [ai-runs.md](ai-runs.md#if-the-app-closes-mid-run). | While a helper runs, from its first job, run or download on |
| `chats/<chat id>/` | The folder the AI program works in for one chat, the same for every turn, so the next turn finds the session the last one left. For Claude Code it is empty: the session itself is in your Claude Code folder (`~/.claude/projects/`). Other programs may find their instructions and settings for the chat in it. Deleting the chat deletes the folder, and with Claude Code, Codex and Antigravity the session too. Gemini CLI and OpenCode keep theirs in their own storage. If it goes, the next turn starts a new session from the chat so far. See [ai-runs.md](ai-runs.md#turns). | When a chat's first turn starts |
| `.copying-<id>` | A copy on its way, from an import or from the workspace. It becomes `steps/<SHA-256>/model.step` when it is complete and checked. A crash can leave one behind. | During an import, or before a job on a file this computer didn't import |

Everything here can be made again, so it is safe to delete:

- Without `model.step`, the next job copies the workspace's copy in again and checks it first. A
  failed local copy never fails the import.
- Without `reopen-r2.xbf`, the next processing reads the STEP file and saves a new one.
- Without `pieces/`, the next processing cuts the file again.

**Settings → Workspaces → Local copies** shows how much disk they use, with **Clear local copies**.
It deletes everything in the folder but `jobs/`, `runs/`, `helpers/` and the folder of a chat Kinora is working in,
so an AI run goes on undisturbed. What a crashed import left goes too. While processing runs on this
computer it deletes nothing, because the worker may be reading the files, and says "Processing is
running on this computer. Clear the local copies when it ends."

**Always in step with the revision.** A revision's STEP file never changes, and these files are
found by its SHA-256, a fingerprint of every byte. So a copy can only ever be opened for the file
it was made from. Teammates can change files in the workspace, so a STEP file copied from there is
checked against its revision's SHA-256 first. When it doesn't match, or it is gone, the job fails
with "This STEP file is missing from the workspace, or someone changed it after the import", and
nothing of it is kept on this computer. The `r2` in `reopen-r2.xbf` is the read recipe: a newer Kinemate that reads STEP
files differently, such as with a newer OpenCascade, raises it, so it never opens an older copy.

Tests set `KINEMATE_HOME`, which puts these files in its `cache` folder.

## Raise a format

A saved file outlives the Kinemate that wrote it, and a teammate may read it with an older one. So the
shape of a file never changes while its `format` stays the same. `packages/schema/shapes/` keeps a copy
of the shape of each file, one for each format it ever had, and a test compares them with the shapes in the
code.

`packages/schema/json/` can't do this job. It holds the shapes Python checks against, and it is made
again after each change, so it always agrees with the code.

### What an older Kinemate does with a change

These are the shapes' own rules, checked in `saved-shapes.test.ts`:

| The change | What an older Kinemate does with the file |
|---|---|
| A new field | Drops it without a word. What it shows may be wrong, and its next save loses the field. |
| A new value in a list of values, a new kind of step, a wider limit | Refuses the whole file as damaged, although nothing is wrong with it. |
| A new field in a step's `start` | The same: that shape takes no field it doesn't know. |
| A field that is gone, or has another type | Refuses the file, unless the field may be left out. |

So in a workspace every change needs a new format. There is no harmless one. Even a field that nobody writes
again, in a file such as `revision.json`, can matter: `waits` says that the module is not on that STEP file yet,
and an older Kinemate that drops it would show the wrong file.

The files on your own computer (`settings.json`, `usage.jsonl` and the first line of a chat) are different in
one point. No teammate reads them. A new field that a file may leave out, such as a new setting with a default,
keeps the format: only someone who goes back to an older Kinemate loses that one choice. Every other change
needs a new format there too.

The copies don't see everything. A check across fields (`refine`), such as "a front is kept only with its up
axis", is not in them. A stricter one refuses files that were fine before, so treat it as a change of shape.

### What an older Kinemate does with a higher format

Not everyone on a team updates on the same day. So an older Kinemate opens a module a newer one saved, to look only
(`newer.ts` in `packages/workspace`). It shows what it can read, says what it leaves out ("Not shown: motion"), saves
nothing in the module, and asks for the update.

**One newer file is enough.** The whole module is read-only when any of these files has a higher format: `module.json`,
`lock.json`, `current.json`, `motion.json`, `look.json`, `placement.json`, a design's files in `make/`, or a file of the newest version, STEP file or
proposal. Nobody can tell what in the newer file belongs with the others.

**What it shows.** A file of a higher format can hold anything, so an older Kinemate doesn't show it. A missing motion is
clear, and a wrong one could pass for the real one. There is one way out: the file itself says that older ones read it
right, with `readableFrom` beside its `format`:

```json
{ "format": 3, "readableFrom": 2, ... }
```

A Kinemate that knows format 2 then reads this file as one of format 2, and drops what it doesn't know. One that knows only
format 1 doesn't show it. The shape is checked all the same: a file with `readableFrom` whose shape is another one is not
shown either. A `readableFrom` that isn't a whole number from 1 to the file's own `format` counts as missing.

| The file with the higher format | What an older Kinemate shows |
|---|---|
| Any, with a `readableFrom` it knows | The file, without what is new in it. The module is read-only all the same. |
| `motion.json`, `look.json`, `placement.json`, a proposal or a version | The rest of the module, and which of these it leaves out |
| `module.json`, `current.json` or a `revision.json` | "Update Kinemate to open", in the module's place on the list |
| `workspace.json` | With a `readableFrom` it knows, its modules. It is never renamed or deleted, and gets no new module. Without one, it doesn't open. |

A damaged file is something else. It has no higher format, so it stays "damaged", as before.

**Why nothing is ever saved.** Three checks, one behind the other:

1. Nobody gets the lock. `takeLock` and `takeOver` look at the files before they take it, and once more after.
2. Every write into a module looks again, right before it changes anything (`assertStillMine`).
3. No write ever replaces or removes a file of a higher format, whoever asks (`assertNotNewer`).

A shared file and a video are not made either, because a part of the machine could be missing. A workspace is not deleted
while a newer Kinemate saved one of its modules. It can be renamed: that changes no file in a module.

**When a newer file lands while an older Kinemate builds.** A sync program such as OneDrive, or someone who copies files
by hand, asks no lock. So the older one looks at every save, every few seconds while a window shows the module, and at each
heartbeat. As soon as it finds a newer file, it stops building: Kinora's run and the jobs stop, the lock goes, and nothing more is written, not
even a line in the history. A change that was on its way is refused with "Your change was not saved. A newer Kinemate
saved this module." Only the moment of the last rename itself is left open: a file that lands within it is found at the next look.

**The parts and the 3D model.** A newer Kinemate may delete the cache of the older recipe, and an older one can't make its
own again there. So in such a module it reads the cache of the newest recipe, as far as the files can be read.

`newer.test.ts` tries every write, and `newer-module.test.ts` in `apps/web` every route of the helper. Both compare the
names and bytes of all files before and after. A new route that changes a module must be added there, or the test fails.

### What Kinemate 0.1.0 does

All of this came with 0.1.1. In the same version came the first files of format 2: `motion.json` with several cycles (see
"Several cycles" in [motion.md](motion.md)), `look.json` with tours for another cycle than the first, `current.json` while it holds such a motion or look, and a `proposal.json` for
another cycle than the first. So 0.1.0 meets them without the help above. We ran
the released 0.1.0 on such modules, each way a module can change, and compared all files before and after:

| The file of format 2 | What 0.1.0 does |
|---|---|
| `motion.json` | Shows an error in place of the motion. It changes no motion and saves, restores and updates nothing. It can build, and changes the look or the placement, which are still its own format. |
| `look.json` | The same for the look: it refuses it, and every save, restore and update. |
| `current.json`, only while a restore, an update or a rewind is stopped halfway | Lists the module as broken and changes nothing in it but the note of a version, or a version someone deletes. |
| `proposal.json` | Shows no draft of Kinora's, and keeps no point to rewind to, until the module has no such proposal. Everything else works. This matters only for a module that is back to one cycle. |
| `motion.json` of a saved version | Doesn't open or restore that version. All else works as before. |

No cycle was lost in any of them. Neither was one with both versions open on one shared folder: 0.1.0 keeps to the lock, and
25 seconds of both saving as fast as they can lost nothing.

Its error names the file and says "Update Kinemate", but the person meets it only once they look at the motion. That is why a
module goes to format 2 only when someone adds a second cycle, and goes back to format 1 when only its first one is left.

### How to do it

1. Raise the number in the shape: `format: z.literal(2)`.
2. **Answer this question: does a machine look and move the same without the new part?** Everyone who raises a format must.
   - No, or not always: leave `readableFrom` out. Older ones then say that they don't show the file. A new kind of step is such a case.
   - Yes, always: add `readableFrom: z.literal(1)` beside `format`, with the lowest format whose Kinemate shows the file
     right. A note on a step that only people read is such a case. Try it: give a real new file to the older shape.

   **When in doubt, leave it out.** A file that isn't shown costs a teammate an update. A wrong motion that looks right
   can cost much more, and nothing in the code can notice it. Answer again at each new format: `readableFrom` is about all of the file,
   not only about the last change. Say your answer in the pull request.
3. Read the older files: put a `z.preprocess` around the shape that turns a file of format 1 into one of
   format 2, as `LookFile` does for a module with one tour. Add a test with a real file of format 1.
   When most files can stay in the old format, as a motion with one cycle does, keep both: a union on `format`
   (`SavedMotion`), written in the lowest format that holds it.
4. Look for the shapes that hold this one. `current.json` holds a motion, a look and a placement, so its format goes
   up with each of theirs. The test names them.
5. Write the new number wherever the file is made. TypeScript finds the places.
6. Run `pnpm --filter @kinemate/schema shapes`. It stores the new shape beside the old one, which stays for good.
   For a shape Python reads, also run `pnpm --filter @kinemate/schema json`.
7. The cache is made again from the STEP file, so raise `CACHE_RECIPE` too when a cache file changes.

The same command takes a new setting that keeps its format, and refuses every other change. If no release has
written a format yet, its shape may still change: delete its copy and run the command again. The same goes for an
update of Zod that only writes the copies in other words.

## Your settings

Your settings live in one file on your own computer:

| System | Where |
|---|---|
| macOS | `~/Library/Application Support/Kinemate/settings.json` |
| Windows | `%APPDATA%\Kinemate\settings.json` |
| Linux | `~/.config/Kinemate/settings.json` |

It holds:

- `theme`: light, dark or the same as your computer.
- `language`: the language of the app, such as `zh-CN`, or `auto` for the one your computer prefers. See
  [languages.md](languages.md).
- `provider`: the way to the AI you picked, such as your own Claude Code, an API key or Codex. See
  [ai-provider.md](ai-provider.md).
- `defaultFolder`: where new workspaces go.
- `recentWorkspaces`: the workspaces on your home page, up to 100, with where each folder is and
  when you last opened it. A copy has an id of its own there, and `copyOf`, the id in its
  `workspace.json`. See [Copies, moves and other paths](#copies-moves-and-other-paths).
- `recentModules`: the modules you opened, up to 300, newest first, so the one you opened last stands first in its workspace.
- `pinned`: the workspaces and modules you pinned to the top of their lists. What you delete leaves this list and the two above.
- `welcomed`: true once you have finished the welcome page.
- `profile`: the display name and picture you chose. Left out until you choose one.
- `skills`: the hints you kept to ask Kinora again, each with its name (such as `belts-run-right`),
  its hint and when you saved it. See [ai-runs.md](ai-runs.md).
- `spendingLimitUsd`: where an AI run stops, in US dollars. 2 unless you change it in Settings.
- `spendingLimitOn`: whether that limit applies. Only a run you pay for as it goes, such as with an API key,
  uses it. True unless you turn it off in Settings.
- `models`: the model Kinora runs on, for each AI you picked one for.
- `askBeforeChange`: whether Kinora's changes to the saved motion wait for your answer. True unless
  you turn it off.
- `seeThrough`, `floorGrid`, `counters`, `motionArrows`, `arrowSize` and `motionLabels`: your
  choices under **Display** on the 3D stage. See [viewer.md](viewer.md).
- `panels` and `textSize`: where the panels beside the 3D view stand, and how big their words are. See
  "The panels" in [viewer.md](viewer.md).
- `share`: your choices in the Share window, kept for the next file. See [share.md](share.md).
- `video`: your choices for a video there, kept for the next one. See "The video" in [share.md](share.md).
- `voice`: your choices for voice input. See [voice.md](voice.md).

Next to it, three more things stay on this computer only, never in a workspace:

- `usage.jsonl`: one line per AI run that ended here (the `UsageLine` shape): when, which
  workspace and module, the way and the model it used, the tokens by model, the US dollars (and
  whether they are the program's own number or Kinemate's estimate from the price table, or
  `unpriced` when Kinemate has no price for the model, so the cost is unknown), how long, how it ended, and the plan's
  limit as the run left it, and
  `asked`, the start of what you asked (100 characters at most). Settings adds them up. A line a crash cut short is skipped, and the next one starts on a line of its own.
- `chats/<workspace id>/<module id>/<chat id>.jsonl`: each chat, with every turn. The workspace's id is
  the one on your recent list, so a copy has its own chats. The first line
  names the workspace, the module, the revision, the first message (`hint`) and whether it asked to
  find what moves, the way, the model and when it started, so the list of past chats reads only
  that. Each other line is one event, added the moment it happens: each turn starts with what you
  sent, and a `session` event names the AI program's session the next turn resumes. The first line also
  says when the module was made (`moduleMadeAt`). Delete a module, here, on another computer or by hand, and
  make one with the same name, and the new one starts with no chat: the old chats say another time.
  Teammates see the saved proposal, never your chat.
- `chats/<workspace id>/<module id>/<chat id>.points/<sha256>.json.gz`: the machine as it was before each message of that chat, for
  **Rewind to here** (see "Rewinding" in [ai-runs.md](ai-runs.md#rewinding)). Each file is one motion, look or placement, packed and
  named by the SHA-256 of what is in it, so the same one is kept once. They go with the chat when you delete it. A file that is
  damaged is written again the next time the module has that same motion, look or placement.

**Your API key is never in this file.** It stays in your computer's keychain: Keychain on macOS,
Credential Manager on Windows.

When a newer Kinemate saved this file and you go back to an older one, the older one never touches it. It keeps its own settings
beside it, in `settings.format-1.json`, named by the format it knows. They start from what it can read of the newer file
(`readableFrom`, see [Raise a format](#raise-a-format)), and else from none: you see the normal start, with the welcome page
and an empty Workspace page. Your workspaces are where they were, so open them again from their folders. Once you update again,
`settings.json` counts, just as you left it. What you changed in between stays in the other file. The path in Settings › About
is the file in use.

Changes to this file wait in one line and are saved one after another. So two changes made at the
same moment, such as opening a workspace while you save a setting, both stay.

Tests set `KINEMATE_HOME` to keep their settings in another folder.

## What teammates can see about you

Anyone who can open a workspace folder can read its files. Files that name you hold:

| Field | Example | Where it comes from |
|---|---|---|
| `user` | `ana` | Your login name on this computer |
| `computer` | `ENG-PC-07` | This computer's name |
| `name` | `Ana Lim` | Your display name, if you chose one |
| `picture` | `{ "seed": "a1b2c3d4", "colour": 3 }` | The face you chose, if you changed it |

These four fields appear in:

- `workspace.json` and `module.json`, as `createdBy`;
- `revision.json`, as `importedBy`;
- `version.json`, as `savedBy`;
- `lock.json`, as `builder`, and as `takenOverFrom` when you were the builder before a takeover;
- `job.json`, as `person`;
- `model.json`, as `madeBy`.

Only `user` and `computer` decide who someone is. Changing your name or picture never makes your
own lock look like someone else's.

The picture is not an image. It is a short seed and a colour number, and each computer draws the
same face from them. No photo leaves your computer.

A file keeps the name and picture you had when it was written. While you build, every file you write
takes them from your lock, so a new name shows once you start building again. Older files keep the
old one.

Kinemate never writes your email, your folders or your settings into a workspace.
