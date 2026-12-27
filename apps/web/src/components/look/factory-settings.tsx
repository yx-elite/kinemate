"use client";

import { type Factory, type FactoryFloor, FACTORY_LIMITS, type FactorySide, type Fill, laidOutBy, type Zone } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowDown, Check, ChevronDown, ChevronLeft, DoorOpen, Hammer, type LucideIcon, SquareDashed, Truck, Warehouse } from "lucide-react";
import { ActionMenu } from "@/components/action-menu";
import { type Choice, Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger, itemClass } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ColourInput } from "./colour-picker";
import { Group, ROW_CHOICES, Row, Setting, Settings, type LookState } from "./parts";
import { MachinePicture, ZonePicture } from "./plan-pictures";

const LEVELS: Choice<string>[] = Array.from({ length: FACTORY_LIMITS.levels.max - FACTORY_LIMITS.levels.min + 1 }, (_, at) => {
  const levels = String(FACTORY_LIMITS.levels.min + at);
  return { value: levels, label: levels };
});

const fills = (): Choice<Fill>[] => (["empty", "half", "full"] as const).map((value) => ({ value, label: t(`look.factory.fills.${value}`) }));

const floors = (): Choice<FactoryFloor>[] => (["concrete", "epoxy"] as const).map((value) => ({ value, label: t(`look.factory.floors.${value}`) }));

/** What can stand on a side, each with its icon in the menu. */
const ZONES: Record<Zone, LucideIcon> = { racks: Warehouse, benches: Hammer, dock: Truck, gate: DoorOpen, open: SquareDashed };

/** The sides on the small plan of the hall, seen from above with the back at the top. */
const PLAN: { side: FactorySide; at: string }[] = [
  { side: "back", at: "col-start-2 row-start-1 h-16" },
  { side: "left", at: "col-start-1 row-start-2 h-full" },
  { side: "right", at: "col-start-3 row-start-2 h-full" },
  { side: "front", at: "col-start-2 row-start-3 h-16" },
];

/** Whole layouts to start from, in one click: the sides, the floor and the crane. */
const PRESETS = [
  { hall: "warehouse", icon: Warehouse, layout: { zones: { left: "racks", right: "racks", back: "racks", front: "open" }, floor: "concrete", crane: false } },
  { hall: "assembly", icon: Hammer, layout: { zones: { left: "benches", right: "benches", back: "open", front: "open" }, floor: "epoxy", crane: true } },
  { hall: "dock", icon: Truck, layout: { zones: { left: "racks", right: "racks", back: "dock", front: "open" }, floor: "concrete", crane: false } },
  { hall: "empty", icon: SquareDashed, layout: { zones: { left: "open", right: "open", back: "open", front: "open" }, floor: "concrete", crane: false } },
] as const satisfies readonly { hall: string; icon: LucideIcon; layout: Factory }[];

type Props = {
  /** What someone chose for the factory. What they leave out shows as Kinemate's own. */
  factory: Factory;
  onChange: (factory: Factory) => void;
  /** Goes back to the scene's settings. */
  onBack: () => void;
  /** Whether changes are saved, for the foot. */
  state: LookState;
};

/**
 * The factory around the machine, on a page of its own: how much space is left around the machine,
 * what stands on each side, the racks' levels and how full they are, the floor, its colour and the crane. Each
 * change shows at once. While this page is open, round handles on the factory floor move the sides too.
 */
export function FactorySettings({ factory, onChange, onBack, state }: Props) {
  const laid = laidOutBy(factory);
  const set = (change: Factory) => onChange({ ...factory, ...change });
  const racks = Object.values(laid.zones).includes("racks");
  return (
    <Settings state={state} reset={t("look.factory.reset")} chosen={factory} onReset={() => onChange({})}>
      <Button variant="link" size="sm" className="-mb-1 -ml-2 self-start pl-1.5" onClick={onBack}>
        <ChevronLeft />
        {t("look.scene.title")}
      </Button>
      <Setting label={t("look.factory.space")} value={t("common.metres", { value: numberText(laid.space, 1, { minimumFractionDigits: 1 }) })} info={t("look.factory.spaceInfo")}>
        <Slider label={t("look.factory.space")} value={laid.space} min={FACTORY_LIMITS.space.min} max={FACTORY_LIMITS.space.max} step={0.5} onChange={(space) => set({ space })} />
      </Setting>
      {/* The hall first, as one place, then what stands around the machine, then the racks the plan put there. */}
      <Row label={t("look.factory.floor")}>
        <Segmented size="sm" label={t("look.factory.floor")} value={laid.floor} onChange={(floor) => set({ floor })} choices={floors()} className={ROW_CHOICES} />
      </Row>
      <Row label={t("look.factory.floorColour")} info={t("look.factory.epoxyOnly")}>
        <ColourInput label={t("look.factory.floorColour")} value={laid.epoxy} onChange={(epoxy) => set({ epoxy })} disabled={laid.floor !== "epoxy"} />
      </Row>
      <Row label={t("look.factory.crane")}>
        <Switch label={t("look.factory.crane")} checked={laid.crane} onChange={(crane) => set({ crane })} />
      </Row>
      <Group label={t("look.factory.layout")} info={t("look.factory.layoutInfo")} action={<Presets onPick={set} />}>
        {(labelId) => <Plan labelId={labelId} zones={laid.zones} onZone={(side, zone) => set({ zones: { ...factory.zones, [side]: zone } })} />}
      </Group>
      <Row label={t("look.factory.levels")} info={t("look.factory.racksOnly")}>
        <Segmented size="sm" label={t("look.factory.levels")} value={String(laid.levels)} onChange={(levels) => set({ levels: Number(levels) })} choices={LEVELS} className={ROW_CHOICES} disabled={!racks} />
      </Row>
      <Row label={t("look.factory.fill")} info={t("look.factory.racksOnly")}>
        <Segmented size="sm" label={t("look.factory.fill")} value={laid.fill} onChange={(fill) => set({ fill })} choices={fills()} className={ROW_CHOICES} disabled={!racks} />
      </Row>
    </Settings>
  );
}

/** A menu of whole layouts, on the Layout heading. */
function Presets({ onPick }: { onPick: (layout: Factory) => void }) {
  return (
    <ActionMenu
      label={t("look.factory.presets")}
      trigger={
        <Button variant="link" size="sm" className="-my-1 -mr-2 pr-2">
          {t("look.factory.presets")}
          <ChevronDown />
        </Button>
      }
      groups={[PRESETS.map(({ hall, icon, layout }) => ({ label: t(`look.factory.halls.${hall}`), icon, onSelect: () => onPick(layout) }))]}
    />
  );
}

/** The plan of the hall from above: a drawn machine in the middle, and on each side a button that chooses what stands there. */
function Plan({ labelId, zones, onZone }: { labelId: string; zones: Record<FactorySide, Zone>; onZone: (side: FactorySide, zone: Zone) => void }) {
  return (
    <div role="group" aria-labelledby={labelId} className="grid grid-cols-[72px_minmax(0,1fr)_72px] gap-1.5">
      {PLAN.map(({ side, at }) => (
        <SideButton key={side} side={t(`look.factory.sides.${side}`)} zone={zones[side]} className={at} onZone={(zone) => onZone(side, zone)} />
      ))}
      <div className="track col-start-2 row-start-2 grid place-items-center p-2 text-muted-foreground">
        <MachinePicture className="w-full" />
      </div>
      <p className="col-start-2 row-start-4 flex items-center justify-center gap-1 text-xs text-muted-foreground">
        <ArrowDown className="size-3" />
        {t("look.factory.machineFront")}
      </p>
    </div>
  );
}

/** One side of the plan: what stands there, and a menu to choose something else. */
function SideButton({ side, zone, className, onZone }: { side: string; zone: Zone; className: string; onZone: (zone: Zone) => void }) {
  const open = zone === "open";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant={open ? "quiet" : "raised"} size="sm" aria-label={t("shell.chosen", { label: side, choice: t(`look.factory.zones.${zone}`) })} className={cn("h-auto flex-col gap-1 px-1 text-xs", open && "slot-sm text-muted-foreground", className)}>
            {/* A wrapper sets its size: the button gives every icon of its own one size. */}
            <span className={cn("block h-7 w-11 px-0", !open && "text-muted-foreground")}>
              <ZonePicture zone={zone} className="size-full" />
            </span>
            {t(`look.factory.zonesShort.${zone}`)}
          </Button>
        }
      />
      <DropdownMenuContent align="center" className="w-auto min-w-40">
        <DropdownMenuRadioGroup value={zone} onValueChange={(next) => onZone(next as Zone)}>
          {(Object.keys(ZONES) as Zone[]).map((choice) => {
            const ChoiceIcon = ZONES[choice];
            return (
              <DropdownMenuRadioItem key={choice} value={choice} closeOnClick className={cn(itemClass, "group pr-2")}>
                <ChoiceIcon />
                {t(`look.factory.zones.${choice}`)}
                <Check className="ml-auto hidden group-data-checked:block" />
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
