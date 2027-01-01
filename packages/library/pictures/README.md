# The pictures of the library's machines

Every machine in the Library has one picture, light and dark. They stand side by side, so all follow one rule and look equally big.

1. **Only the machine.** No pallets, racks or people that are not part of it. The floor bolts (`Wedge Anchor`) are hidden by themselves: they would hang under the feet.
2. **Size.** The whole machine fills 80% of the picture's width or 78% of its height, whichever it reaches first. A long machine is lower. That is right.
3. **Place.** It stands in the middle by what you see of it. Its shadow doesn't count. At least 9% of the picture stays free at each side.
4. **Camera.** 22° over the floor, 30° to the left or the right of the machine's front, always with the same lens. Pick the side that shows more. Give another angle only when neither shows what the machine does.
5. **Ground and light.** The same ground, the same squares on the floor and the same sun in each. A square is as big in each picture, not as big in metres.
6. **Files.** 1200 × 750 pixels, WebP, `<id>-light.webp` and `<id>-dark.webp`, with the same camera in both.

## Make them

```sh
pnpm build
node packages/library/pictures/draw.mjs <address of a list.json> <folder> [machine ids]
```

`draw.mjs` opens each machine in a throwaway Kinemate, moves the camera until the machine fits the rule, and measures the finished view. It prints the size and the free room at each side, and ends with an error when a picture breaks the rule.

`machines.json` has a line for each machine:

| Name | What |
| --- | --- |
| `turn` | degrees from the machine's front: `-30` from its left, `30` from its right |
| `hide` | paths of parts that are not the machine |
| `second` | the moment of the cycle to show; left out, the machine is at rest |
| `high` | another height of the camera, in degrees |
| `size`, `aside` | small corrections by eye: `1.05` is 5% bigger, `[0.01, 0]` is 1% to the right |

## Then look

Put the new picture beside the others, light and dark. Numbers can't see everything: a machine that is mostly fence looks smaller than a closed box of the same size. Correct it with `size`, by 5% at most.
