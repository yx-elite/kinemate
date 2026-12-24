"use client";

import { type Factory, type FactoryFloor, FACTORY_LIMITS, type FactorySide, type Fill, laidOutBy, type Zone } from "@kinemate/schema";
import { cn } from "cn";
import { ArrowDown, Check, ChevronDown, ChevronLeft, DoorOpen, Hammer, type LucideIcon, SquareDashed, Truck, Warehouse } from "lucide-react";
import { ActionMenu } from "@/components/action-menu";
import { type Choice, Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger, itemClass } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Group, ROW_CHOICES, Row, Setting, Settings, type LookState } from "./parts";
import { MachinePicture, ZonePicture } from "./plan-pictures";

const LEVELS: Choice<string>[] = Array.from({ length: FACTORY_LIMITS.levels.max - FACTORY_LIMITS.levels.min + 1 }, (_, at) => {
  const levels = String(FACTORY_LIMITS.levels.min + at);
  return { value: levels, label: levels };
});

const FILLS: Choice<Fill>[] = [
  { value: "empty", label: "Empty" },
  { value: "half", label: "Half" },
  { value: "full", label: "Full" },
];

const FLOORS: Choice<FactoryFloor>[] = [
  { value: "concrete", label: "Concrete" },
  { value: "epoxy", label: "Epoxy" },
];

/** What can stand on a side: its name in the menu, its short name on the plan, and its icon in the menu. */
const ZONES: Record<Zone, { name: string; short: string; icon: LucideIcon }> = {
  racks: { name: "Racks", short: "Racks", icon: Warehouse },
  benches: { name: "Workbenches", short: "Benches", icon: Hammer },
  dock: { name: "Dock doors", short: "Dock", icon: Truck },
  gate: { name: "Gate", short: "Gate", icon: DoorOpen },
  open: { name: "Empty floor", short: "Empty", icon: SquareDashed },
};

/** The sides on the small plan of the hall, seen from above with the back at the top. */
const PLAN: { side: FactorySide; label: string; at: string }[] = [
  { side: "back", label: "Back", at: "col-start-2 row-start-1 h-16" },
  { side: "left", label: "Left", at: "col-start-1 row-start-2 h-full" },
  { side: "right", label: "Right", at: "col-start-3 row-start-2 h-full" },
  { side: "front", label: "Front", at: "col-start-2 row-start-3 h-16" },
];

/** Whole layouts to start from, in one click: the sides, the floor and the crane. */
const PRESETS: { name: string; icon: LucideIcon; layout: Factory }[] = [
  { name: "Warehouse", icon: Warehouse, layout: { zones: { left: "racks", right: "racks", back: "racks", front: "open" }, floor: "concrete", crane: false } },
  { name: "Assembly", icon: Hammer, layout: { zones: { left: "benches", right: "benches", back: "open", front: "open" }, floor: "epoxy", crane: true } },
  { name: "Dock", icon: Truck, layout: { zones: { left: "racks", right: "racks", back: "dock", front: "open" }, floor: "concrete", crane: false } },
  { name: "Empty hall", icon: SquareDashed, layout: { zones: { left: "open", right: "open", back: "open", front: "open" }, floor: "concrete", crane: false } },
];

type Props = {
  /** What someone chose for the factory. What they leave out shows as Kinemate's own. */
  factory: Factory;
  onChange: (factory: Factory) => void;
  /** Goes back to the scene's settings. */
  onBack: () => void;
  /** Whether changes are saved, for the foot. */
  state: LookState;
};

/** Why the rack settings may be grey. */
const RACKS_ONLY = "For the racks on the plan. Put racks on a side to use it.";

/**
 * The factory around the machine, on a page of its own: how much space is left around the machine,
 * what stands on each side, the racks' levels and how full they are, the floor and the crane. Each
 * change shows at once. While this page is open, round handles on the factory floor move the sides too.
 */
export function FactorySettings({ factory, onChange, onBack, state }: Props) {
  const laid = laidOutBy(factory);
  const set = (change: Factory) => onChange({ ...factory, ...change });
  const racks = Object.values(laid.zones).includes("racks");
  return (
    <Settings state={state} reset="Reset factory" chosen={factory} onReset={() => onChange({})}>
      <Button variant="link" size="sm" className="-mb-1 -ml-2 self-start pl-1.5" onClick={onBack}>
        <ChevronLeft />
        Scene
      </Button>
      <Setting label="Space around machine" value={`${laid.space.toFixed(1)} m`} info="Or drag the round handles on the floor.">
        <Slider label="Space around machine" value={laid.space} min={FACTORY_LIMITS.space.min} max={FACTORY_LIMITS.space.max} step={0.5} onChange={(space) => set({ space })} />
      </Setting>
      {/* The hall first, as one place, then what stands around the machine, then the racks the plan put there. */}
      <Row label="Floor">
        <Segmented size="sm" label="Floor" value={laid.floor} onChange={(floor) => set({ floor })} choices={FLOORS} className={ROW_CHOICES} />
      </Row>
      <Row label="Overhead crane">
        <Switch label="Overhead crane" checked={laid.crane} onChange={(crane) => set({ crane })} />
      </Row>
      <Group label="Layout" info="What stands on each side of the machine. It turns with the machine's front." action={<Presets onPick={set} />}>
        {(labelId) => <Plan labelId={labelId} zones={laid.zones} onZone={(side, zone) => set({ zones: { ...factory.zones, [side]: zone } })} />}
      </Group>
      <Row label="Shelf levels" info={RACKS_ONLY}>
        <Segmented size="sm" label="Shelf levels" value={String(laid.levels)} onChange={(levels) => set({ levels: Number(levels) })} choices={LEVELS} className={ROW_CHOICES} disabled={!racks} />
      </Row>
      <Row label="How full" info={RACKS_ONLY}>
        <Segmented size="sm" label="How full" value={laid.fill} onChange={(fill) => set({ fill })} choices={FILLS} className={ROW_CHOICES} disabled={!racks} />
      </Row>
    </Settings>
  );
}

/** A menu of whole layouts, on the Layout heading. */
function Presets({ onPick }: { onPick: (layout: Factory) => void }) {
  return (
    <ActionMenu
      label="Presets"
      trigger={
        <Button variant="link" size="sm" className="-my-1 -mr-2 pr-2">
          Presets
          <ChevronDown />
        </Button>
      }
      groups={[PRESETS.map(({ name, icon, layout }) => ({ label: name, icon, onSelect: () => onPick(layout) }))]}
    />
  );
}

/** The plan of the hall from above: a drawn machine in the middle, and on each side a button that chooses what stands there. */
function Plan({ labelId, zones, onZone }: { labelId: string; zones: Record<FactorySide, Zone>; onZone: (side: FactorySide, zone: Zone) => void }) {
  return (
    <div role="group" aria-labelledby={labelId} className="grid grid-cols-[72px_minmax(0,1fr)_72px] gap-1.5">
      {PLAN.map(({ side, label, at }) => (
        <SideButton key={side} side={label} zone={zones[side]} className={at} onZone={(zone) => onZone(side, zone)} />
      ))}
      <div className="track col-start-2 row-start-2 grid place-items-center p-2 text-muted-foreground">
        <MachinePicture className="w-full" />
      </div>
      <p className="col-start-2 row-start-4 flex items-center justify-center gap-1 text-xs text-muted-foreground">
        <ArrowDown className="size-3" />
        Machine front
      </p>
    </div>
  );
}

/** One side of the plan: what stands there, and a menu to choose something else. */
function SideButton({ side, zone, className, onZone }: { side: string; zone: Zone; className: string; onZone: (zone: Zone) => void }) {
  const { short } = ZONES[zone];
  const open = zone === "open";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant={open ? "quiet" : "raised"} size="sm" aria-label={`${side}: ${ZONES[zone].name}`} className={cn("h-auto flex-col gap-1 px-1 text-xs", open && "slot-sm text-muted-foreground", className)}>
            {/* A wrapper sets its size: the button gives every icon of its own one size. */}
            <span className={cn("block h-7 w-11 px-0", !open && "text-muted-foreground")}>
              <ZonePicture zone={zone} className="size-full" />
            </span>
            {short}
          </Button>
        }
      />
      <DropdownMenuContent align="center" className="w-auto min-w-40">
        <DropdownMenuRadioGroup value={zone} onValueChange={(next) => onZone(next as Zone)}>
          {(Object.keys(ZONES) as Zone[]).map((choice) => {
            const { name, icon: ChoiceIcon } = ZONES[choice];
            return (
              <DropdownMenuRadioItem key={choice} value={choice} closeOnClick className={cn(itemClass, "group pr-2")}>
                <ChoiceIcon />
                {name}
                <Check className="ml-auto hidden group-data-checked:block" />
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
