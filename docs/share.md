# Sharing a machine

**Share**, at the top right of a module's stage, saves the machine as one HTML file. Whoever gets it
opens it in a browser: no Kinemate, no account and no internet. They can turn the machine, zoom, play
its cycle and pick a saved view. They can't change anything.

Anyone who can open the workspace can share, also someone who only views. It changes nothing in the
module. The file goes into the workspace's `exports/` folder, and never over an older one: a name that
is taken gets a number, such as "Conveyor v003 2.html".

## What you choose

| Choice | What it does | At first |
|---|---|---|
| Version | The module as it is now, or a saved version | What the stage shows |
| First view | The view the file opens on | The whole machine |
| Motion | The cycle, with its player | On |
| Saved views | The views you saved, with their names | On |
| Fasteners | Off, their shapes stay out of the file | Off |
| Watermark | "Made with Kinemate", small in a corner. It opens Kinemate's page | On |
| Plays by itself | The cycle runs as soon as the file opens | On |
| Detail | Full, or the simpler 3D model, within 3 mm of the real one | Full |
| Background | As on the Look page, or nothing | As in Look |
| Colours | The customer's own light or dark, or always one of them | The customer's own |

The last four stand under **Advanced**, which is folded at first. The version, the first view and the
file's name belong to one machine. The rest is kept for the next file, in `share` of `settings.json`.

The picture in the window is the customer's own page, small. It holds the simpler model with every
part, so each choice shows at once. It takes no clicks there.

## What is in the file

| Part | What it is | Where it is made |
|---|---|---|
| Player | The program that draws the machine, and its styles. Every file carries its own copy, so an old file keeps working | `apps/web/share-player`, built into `.share-player/` |
| Playback | How the machine stands, moves and looks, as JSON | `playbackOf` in `packages/share` |
| Model | The 3D model, packed with gzip | `modelForSharing` in `packages/share` |
| Room | One photo that lights the machine, only when its light uses one | `readPlayer` in `packages/share` |

`shareMachine` in `packages/share` makes the page from these. `openMachine` in `packages/workspace` reads the
machine first. A teammate may save while it reads, so
it reads twice and tries again until both reads agree.

`saveExport` writes the page under another name first. A save that fails or is stopped leaves nothing,
and the next save clears what a computer that stopped halfway left.

The page itself is `CustomerPage` in `apps/web/src/components/share/`. It uses the web app's own 3D
view, buttons and styles, so both look the same.

## What stays with you

`Playback` in `packages/schema/src/playback.ts` is a list of what goes out. Anything not on the list
stays, also a field that someone adds to `motion.json` or `look.json` later.

These never go into the file:

- the STEP file
- folder paths and the names of people
- why Kinora thinks a part moves, and how sure it is
- approvals, notes and the chat
- when you saved a view, and a background you chose before the one that shows
- see-through parts you did not accept

**Names** are replaced by short codes, in the model and in the playback alike: those of parts, belts,
moving things, stations and steps. Customers' drawing numbers and suppliers often stand in them.

Only two kinds of names go out: the machine's own name with its version, and the names of saved views,
because the customer picks a view by its name.

**Fasteners** you leave out are really gone, shapes and places alike, also one bolt of many that share a
shape. One exception: a fastener on something that moves stays in, hidden, because Kinemate reads where
a thing stops from its size.

The file holds the full shape of every other part, and people can take the shapes out. Share it only
with people who may see the machine.

## What the file may do

The page has a strict security policy. It may run only the player's own program, which it names by its
SHA-256, and it may load nothing from any address. So it can't send anything either. The watermark is a
plain link: it opens only when someone clicks it.

A machine's name is written as plain text, never as HTML, so a name such as `<b>` shows as it is.

## Size and browsers

Measured on a Mac with an Apple M4. The player is about 1.9 MB of every file.

| Machine | Model | Shared file | With Smaller file |
|---|---|---|---|
| Test conveyor | 0.1 MB | 1.9 MB | 1.9 MB |
| Palletizing cell | 5.4 MB | 4.3 MB | 2.7 MB |
| Full line | 17 MB | 11 MB | 5.4 MB |

Writing the full line took 0.5 s. With the network off and no graphics chip, it opened in about 5 s in
Chromium, and the palletizing cell in under 4 s. The test conveyor opened in about 1 s in Chromium, and in under 1.5 s in Firefox and in Safari's engine, also at a phone's size. Real phones,
and the preview inside a mail program, are not checked yet.

Many mail programs refuse a file over about 18 MB. The window says so before you save one.

An iPhone has no full screen for web pages, so that button is not there.

## Changing it

- `node share-player/build.mjs` in `apps/web` builds the player, in about a second. `pnpm dev` and
  `pnpm build` run it first. With `--sizes` it lists what takes the most room.
- The player has styles only for what it uses. A part of the page that makes a style or a program of
  its own is refused by the security policy, so check a saved file's console after adding one. See
  `main.tsx` and `no-eval.ts`.
- To send one more thing out, add it to `Playback` and to `playbackOf`, then to `CustomerPage`.
- When an older player would show a newer file wrong, raise `format` in `Playback`.
- The browser test (`apps/web/e2e/sharing.spec.ts`, area `@sharing`) saves a file, opens it with no
  internet, and looks for private words in it.
