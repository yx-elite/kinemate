"use client";

import { Finish, type MaterialChoice, type Materials } from "@kinemate/schema";
import { FINISHES, type FoundMaterials, type UsedMaterial } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { Skel } from "@/components/skel";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { GLIDE } from "@/lib/glide";
import { colourName } from "@/lib/colour-name";
import { type PartCopies, sourceOf } from "./part-copies";
import { ColourRow, Group, Settings, type TileChoice, Tiles, type LookState } from "./parts";

/** What a material shows as: its finish, and the colour it is drawn in. */
type Shown = { finish: Finish; colour: string };

/** `colour` mixed with `other`, `share` percent of the way to it. */
const mix = (colour: string, other: string, share: number) => `color-mix(in oklab, ${colour}, ${other} ${share}%)`;

/** A lit ball in `colour`, its light brighter and tighter when `shiny`. */
const ball = (colour: string, shiny: boolean) =>
  `radial-gradient(circle at 30% 25%, ${mix(colour, "var(--km-paper)", shiny ? 70 : 30)}, ${colour} ${shiny ? 35 : 55}%, ${mix(colour, "var(--km-carbon)", shiny ? 45 : 25)})`;

/** One raised bar of tread plate, with its shadow, its body and the light on its top, in white and black only. */
const TREAD_BAR = "M-4.2 0Q0-1.9 4.2 0Q0 1.9-4.2 0Z";
const treadBar = (x: number, y: number, turn: number) =>
  `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="${TREAD_BAR}" transform="translate(.55 .55)" fill="black" fill-opacity=".38"/><path d="${TREAD_BAR}" fill="white" fill-opacity=".22"/><path d="${TREAD_BAR}" transform="translate(-.35 -.35) scale(.82 .5)" fill="white" fill-opacity=".55"/></g>`;
/** One square of tread plate: four bars, each turned against its neighbours. Laid over the metal's colour, so it suits any colour. */
const TREAD = `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">${treadBar(5, 5, 45)}${treadBar(15, 5, -45)}${treadBar(5, 15, -45)}${treadBar(15, 15, 45)}</svg>`)}')`;
/** A band of light across brushed metal. */
const sheen = `linear-gradient(115deg, transparent 35%, ${mix("var(--km-paper)", "transparent", 55)} 50%, transparent 65%)`;

/**
 * A small picture of a finish in `colour`: a lit ball, its light brighter and tighter on metal. Glass
 * is a see-through tint, darker toward its edge, with pale streaks of light across it. Checker plate
 * is shiny metal with rows of small raised bars, each turned against its neighbours, three squares
 * across. A light beam glows from the
 * top and fades as it falls.
 */
function finishPicture({ finish, colour }: Shown): CSSProperties {
  if (finish === "glass") {
    return {
      background: [
        `linear-gradient(135deg, transparent 30%, ${mix("var(--km-paper)", "transparent", 25)} 30% 38%, transparent 38% 46%, ${mix("var(--km-paper)", "transparent", 45)} 46% 50%, transparent 50%)`,
        `radial-gradient(circle at 30% 25%, ${mix(colour, "transparent", 75)}, ${mix(mix(colour, "var(--km-carbon)", 30), "transparent", 35)})`,
      ].join(", "),
    };
  }
  if (finish === "checker-plate") {
    return { backgroundImage: [TREAD, sheen, ball(colour, true)].join(", "), backgroundSize: "33.333% 33.333%, 100% 100%, 100% 100%" };
  }
  if (finish === "light-beam") {
    return {
      background: `radial-gradient(ellipse 30% 95% at 50% 0%, ${mix(colour, "var(--km-paper)", 55)}, ${colour} 35%, transparent 100%), linear-gradient(${mix(colour, "var(--km-carbon)", 75)}, var(--km-carbon))`,
    };
  }
  return { background: ball(colour, FINISHES[finish].metal > 0.5) };
}

/** Paint and plastic come in any colour. A metal, rubber, glass and a light beam have a colour of their own, which can be changed. */
const anyColour = (finish: Finish) => FINISHES[finish].colour === undefined;

/** How a choice shows on a part of CAD colour `cad`. */
const shownBy = (choice: MaterialChoice, cad: string): Shown => ({ finish: choice.finish, colour: choice.colour ?? FINISHES[choice.finish].colour ?? cad });

/** The same materials without the empty lists, so a file with no choices left has none. */
function tidy({ byColour, byPart }: Materials): Materials {
  return { ...(byColour && Object.keys(byColour).length > 0 && { byColour }), ...(byPart && Object.keys(byPart).length > 0 && { byPart }) };
}

/** `list` without the keys `drop` names. */
const without = (list: Record<string, MaterialChoice> | undefined, drop: (key: string) => boolean) => Object.fromEntries(Object.entries(list ?? {}).filter(([key]) => !drop(key)));

/**
 * `list` with each of `keys` set to `choice`, or without them for null, and without the other keys `drop`
 * names. A choice made again moves to the end, as the 3D view draws the one chosen last.
 */
const withChoice = (list: Record<string, MaterialChoice> | undefined, keys: readonly string[], choice: MaterialChoice | null, drop = (other: string) => keys.includes(other)) => ({
  ...without(list, drop),
  ...(choice && Object.fromEntries(keys.map((key) => [key, choice]))),
});

type Props = {
  /** The materials someone chose. What they leave out, the CAD colour decides. */
  materials: Materials;
  onChange: (materials: Materials) => void;
  /** The CAD colours of the machine and of the selected parts, once the 3D view found them. */
  found?: FoundMaterials;
  /** The paths of the selected parts and sub-assemblies, none inside another. */
  selected: readonly string[];
  /** What stands for several of them, such as "6 parts". */
  selectedName: string;
  /** The copies of each part, from the parts tree. */
  copies: PartCopies;
  /** Hears the paths of the parts in the material under the pointer, to mark them in the 3D view, or none. */
  onPoint: (paths: readonly string[]) => void;
  /** Whether changes are saved, for the foot. */
  state: LookState;
};

const NO_PATHS: readonly string[] = [];

/** How long the name is on each loading row. Each row starts its sweep 12 px after the one above, so the light leans. */
const SKELETON_NAMES = [128, 104, 116, 92, 136, 100];

/** The list while the 3D view finds the materials: the shape of real rows, so nothing jumps when they come. */
function MaterialsSkeleton() {
  return (
    <div aria-busy aria-label={t("look.materials.finding")} className="flex flex-col">
      {SKELETON_NAMES.map((length, row) => (
        <div key={length} aria-hidden className="flex h-10 items-center gap-2.5">
          <Skel at={12 + row * 12} corner="md" className="size-6" />
          <Skel at={46 + row * 12} className="h-2.5" style={{ width: length }} />
          <Skel at={250 + row * 12} corner="md" className="ml-auto h-4.5 w-7" />
          <span className="size-4" />
        </div>
      ))}
    </div>
  );
}

/**
 * What the machine's parts are made of. With nothing selected, it lists the CAD colours the machine
 * uses, each named by its colour and the material Kinemate guessed from it, with how many parts
 * have it. Pointing at one marks its parts in the 3D view. A change applies to every part of that
 * colour. With a part selected, a change applies to that part and every copy of it, which the 3D
 * view always draws alike. The choice is saved under the copy it was made on, and replaces one
 * made on another copy. With several selected, one change applies to them all.
 */
export function MaterialsSettings({ materials, onChange, found, selected, selectedName, copies, onPoint, state }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  // The list goes when a part is selected or the tab changes: nothing stays marked after it.
  useEffect(() => () => onPoint(NO_PATHS), [selected, onPoint]);
  const used = found?.used ?? [];
  const byColour = materials.byColour ?? {};
  /** How a part of CAD colour `cad` shows when nobody chose for the part itself. */
  const colourShows = (cad: string, entry?: UsedMaterial): Shown => {
    const choice = byColour[cad];
    if (choice) return shownBy(choice, cad);
    const auto = entry ?? used.find(({ colour }) => colour === cad);
    return auto ? { finish: auto.auto, colour: auto.autoColour } : { finish: "paint", colour: cad };
  };

  /** The selected ones, one for each design: a choice on it holds for its copies too. */
  const designs = useMemo(() => [...new Map(selected.map((path) => [copies.of(path)[0], path])).values()], [copies, selected]);
  // With parts selected, Reset takes back only the choices for those, their copies and the parts inside them.
  const mine = useMemo(() => (designs.length === 0 ? undefined : copies.about(designs)), [copies, designs]);
  return (
    <Settings
      state={state}
      reset={t(!mine ? "look.materials.reset" : selected.length > 1 ? "look.materials.resetParts" : "look.materials.resetPart")}
      chosen={mine ? without(materials.byPart, (key) => !mine(key)) : materials}
      onReset={() => onChange(mine ? tidy({ ...materials, byPart: without(materials.byPart, mine) }) : {})}
    >
      {designs.length === 0 ? (
        <Group label={t("look.materials.title")} info={t("look.materials.info")}>
          {(labelId) =>
            used.length === 0 ? (
              <MaterialsSkeleton />
            ) : (
              <ul aria-labelledby={labelId} className="-mx-1.5 flex flex-col">
                {used.map((entry) => {
                  const choice = byColour[entry.colour];
                  const shown = colourShows(entry.colour, entry);
                  const expanded = open === entry.colour;
                  const point = () => onPoint(entry.paths);
                  return (
                    <li key={entry.colour} className="flex flex-col">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : entry.colour)}
                        onPointerEnter={point}
                        onPointerLeave={() => onPoint(NO_PATHS)}
                        onFocus={(event) => event.currentTarget.matches(":focus-visible") && point()}
                        onBlur={() => onPoint(NO_PATHS)}
                        className="group focus-ring item flex h-10 w-full items-center gap-2.5 px-1.5 text-left text-[13px]"
                      >
                        <span aria-hidden style={finishPicture(shown)} className="tile shrink-0 border" />
                        <span className="min-w-0 flex-1 truncate">
                          {t(`look.materials.named.${shown.finish}`, { colour: colourName(choice?.colour ?? entry.colour) })}
                          <span className="ml-1.5 hidden text-[11px] text-muted-foreground uppercase group-hover:inline group-focus-visible:inline tabular-nums">{entry.colour}</span>
                        </span>
                        {choice && (
                          <span title={t("look.materials.changed")} className="size-1.5 shrink-0 rounded-full bg-foreground">
                            <span className="sr-only">{t("look.materials.changed")}</span>
                          </span>
                        )}
                        <Tag className="shrink-0 tabular-nums">
                          <span className="sr-only">{t("counts.parts", { count: entry.parts })}</span>
                          <span aria-hidden>{numberText(entry.parts)}</span>
                        </Tag>
                        <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", GLIDE, expanded && "rotate-90")} />
                      </button>
                      {expanded && (
                        <div className="px-1.5 pt-2 pb-3">
                          <Editor
                            shown={shown}
                            chosen={choice}
                            cad={entry.colour}
                            guessed={t("look.materials.guessed")}
                            onChoose={(next) => onChange(tidy({ ...materials, byColour: withChoice(materials.byColour, [entry.colour], next) }))}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          }
        </Group>
      ) : (
        <PartMaterial
          paths={designs}
          several={selected.length > 1 ? selectedName : null}
          copies={copies}
          coloursOf={(path) => found?.selected.get(path) ?? []}
          materials={materials}
          colourShows={colourShows}
          onChoose={(next) => {
            const all = new Set(designs.flatMap((path) => copies.of(path)));
            onChange(tidy({ ...materials, byPart: withChoice(materials.byPart, designs, next, (key) => all.has(key)) }));
          }}
        />
      )}
    </Settings>
  );
}

/**
 * The material of the selected part: a choice made on it or a copy, the choice of a sub-assembly
 * that holds it or a copy, or its colour's. For parts of several designs (`paths`), or `several` copies
 * chosen together, it shows the material only when they all have the same one.
 */
function PartMaterial({
  paths,
  several,
  copies: all,
  coloursOf,
  materials,
  colourShows,
  onChoose,
}: {
  paths: readonly string[];
  /** What stands for several parts, such as "6 parts", or null for one. */
  several: string | null;
  copies: PartCopies;
  /** The CAD colours of one of `paths`. */
  coloursOf: (path: string) => readonly string[];
  materials: Materials;
  colourShows: (cad: string) => Shown;
  onChoose: (choice: MaterialChoice | null) => void;
}) {
  const found = paths.map((one) => {
    const colours = coloursOf(one);
    const cad = colours.length === 1 ? colours[0] : undefined;
    const { own, around } = sourceOf(materials.byPart ?? {}, all.of(one), all.isPart(one));
    const choice = own ?? around?.choice;
    const shown: Partial<Shown> = choice ? { finish: choice.finish, colour: choice.colour ?? FINISHES[choice.finish].colour ?? cad } : cad ? colourShows(cad) : {};
    return { own, around, shown, cad };
  });
  const [path] = paths;
  const copies = all.of(path);
  const [{ around }] = found;
  // The one CAD colour they all have, if any.
  const cad = found.every((one) => one.cad === found[0].cad) ? found[0].cad : undefined;
  const alike = found.every(({ shown }) => shown.finish === found[0].shown.finish && shown.colour === found[0].shown.colour);
  const shown = alike ? found[0].shown : {};
  const own = alike && found.every((one) => one.own) ? found[0].own : undefined;
  let from = t(cad ? "look.materials.from.colour" : "look.materials.from.colours");
  if (several !== null) from = own ? t("look.materials.from.these") : "";
  else if (own) from = copies.length > 1 ? t("look.materials.from.copies", { count: copies.length }) : t("look.materials.from.chosen");
  // A sub-assembly that holds another copy, not this one, is named, so you know where to reset it.
  else if (around) from = path.startsWith(`${around.path}/`) ? t("look.materials.from.assembly") : t("look.materials.from.named", { assembly: around.path.split("/").at(-1)! });
  return (
    <>
      <Group label={t(several === null ? "look.materials.selected" : "look.materials.selectedParts")} info={t(several === null ? "look.materials.selectedInfo" : "look.materials.selectedPartsInfo")}>
        {() => (
          // The track's 11 px corner is the picture's 6 px corner plus the 5 px around it. The picture is as tall as the two lines of words, 36 px, so those 5 px are the same above, below and on the left.
          <div className="track flex items-center gap-2.5 p-[5px] pr-3">
            <span aria-hidden style={{ ...(shown.finish && shown.colour ? finishPicture(shown as Shown) : { background: "var(--km-hover)" }), width: 36, height: 36 }} className="tile shrink-0 border" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] leading-5 font-medium">{several ?? path.split("/").at(-1)}</span>
              <span className="truncate text-xs leading-4 text-muted-foreground">{shown.finish ? [t(`look.materials.finishes.${shown.finish}`), from].filter(Boolean).join(" · ") : t(several === null ? "look.materials.several" : "look.materials.different")}</span>
            </span>
          </div>
        )}
      </Group>
      <Editor shown={shown} chosen={own} cad={cad} onChoose={onChoose} />
    </>
  );
}

/**
 * The finish and colour of one material. `shown` is how it shows now, `chosen` the choice made for
 * it if any. `cad` is the CAD colour that paint and plastic keep when nobody gave another. `guessed`
 * says where it comes from when nobody chose; without it, the part's card above says so.
 */
function Editor({
  shown: { finish: current, colour: now },
  chosen,
  cad,
  guessed,
  onChoose,
}: {
  shown: Partial<Shown>;
  chosen?: MaterialChoice;
  cad?: string;
  guessed?: string;
  onChoose: (choice: MaterialChoice | null) => void;
}) {
  /** The colour paint and plastic would take: the one shown when it is paint or plastic now, else the CAD colour. */
  const paint = (current && anyColour(current) ? now : undefined) ?? cad ?? "var(--km-stone)";
  const finishes: TileChoice<Finish>[] = Finish.options.map((finish) => ({
    value: finish,
    label: t(`look.materials.finishes.${finish}`),
    picture: finishPicture({ finish, colour: FINISHES[finish].colour ?? paint }),
  }));
  const choose = (finish: Finish) => onChoose({ finish, ...(chosen?.colour && anyColour(finish) && anyColour(chosen.finish) && { colour: chosen.colour }) });
  return (
    <div className="flex flex-col gap-3">
      <Group label={t("look.materials.finish")}>{(labelId) => <Tiles labelId={labelId} value={current ?? null} onChange={choose} choices={finishes} />}</Group>
      {current && <ColourRow label={t("look.materials.colour")} value={now} onChange={(colour) => onChoose({ finish: current, colour })} />}
      {(chosen || guessed) && (
        <div className="flex h-8 items-center justify-between gap-2 text-xs text-muted-foreground">
          {chosen ? t("look.materials.byHand") : guessed}
          {chosen && (
            <Button variant="quiet" size="sm" className="-mr-2.5 shrink-0" onClick={() => onChoose(null)}>
              {t("look.materials.clear")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
