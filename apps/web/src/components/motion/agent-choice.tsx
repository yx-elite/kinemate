"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { type AiModel, AiModels, DEFAULT_RUN_CHOICE, KNOWN_MODELS, RunEffort, RunModel } from "@kinemate/schema";
import { cn } from "cn";
import { Check, ChevronDown, Shield, ShieldCheck, Signal, SignalHigh, SignalLow, SignalMedium } from "lucide-react";
import { useEffect, useState } from "react";
import { SEGMENT_SM, segment } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, itemClass } from "@/components/ui/dropdown-menu";
import { useKept } from "@/hooks/use-kept";
import { AGENT, ENGINE } from "@/lib/agent";
import { api } from "@/lib/api";
import { modelName } from "@/lib/run-text";

export type AgentChoice = { model: RunModel; effort: RunEffort; ask: boolean };

const EFFORTS: Record<RunEffort, { name: string; icon: typeof Signal }> = {
  low: { name: "Low", icon: SignalLow },
  medium: { name: "Medium", icon: SignalMedium },
  high: { name: "High", icon: SignalHigh },
  xhigh: { name: "Extra", icon: Signal },
  max: { name: "Max", icon: Signal },
};

/** The model list, asked once a page load and shared by every bar. */
const listed: { models?: Promise<AiModel[]> } = {};

/** The models your Claude Code offers. The models Kinemate knows until it answers, or if it can't. */
function useModels(): AiModel[] {
  const [models, setModels] = useState(KNOWN_MODELS);
  useEffect(() => {
    listed.models ??= api.get("ai/models", AiModels).catch(() => {
      listed.models = undefined;
      return KNOWN_MODELS;
    });
    let shown = true;
    void listed.models.then((answer) => shown && setModels(answer));
    return () => {
      shown = false;
    };
  }, []);
  return models;
}

/** The model and effort the next run uses, and whether it asks before each tool, kept on this browser. */
export function useAgentChoice(): [AgentChoice, (change: Partial<AgentChoice>) => void] {
  const [model, keepModel] = useKept("km-agent-model");
  const [effort, keepEffort] = useKept("km-agent-effort");
  const [ask, keepAsk] = useKept("km-agent-ask");
  const choice = {
    model: RunModel.catch(DEFAULT_RUN_CHOICE.model).parse(model),
    effort: RunEffort.catch(DEFAULT_RUN_CHOICE.effort).parse(effort),
    ask: ask === null ? DEFAULT_RUN_CHOICE.ask : ask === "yes",
  };
  return [
    choice,
    (change) => {
      if (change.model) keepModel(change.model);
      if (change.effort) keepEffort(change.effort);
      if (change.ask !== undefined) keepAsk(change.ask ? "yes" : "no");
    },
  ];
}

/** The efforts a model takes: all of them when Claude Code doesn't say. */
const effortsOf = (model: AiModel | undefined) => (model?.efforts.length ? model.efforts : RunEffort.options);

/** The effort, or the nearest below it that the model takes: a smaller model may not take the highest. */
function effortFor(effort: RunEffort, model: AiModel | undefined): RunEffort {
  const takes = effortsOf(model);
  const below = RunEffort.options.slice(0, RunEffort.options.indexOf(effort) + 1).reverse();
  return below.find((option) => takes.includes(option)) ?? takes[0];
}

type MenuProps = { choice: AgentChoice; onChoice: (change: Partial<AgentChoice>) => void; onOpenChange?: (open: boolean) => void };

/**
 * The model and effort of the next run, in the bar: the button says both, and its menu picks them,
 * from the models your Claude Code offers. More effort and a bigger model find more, and cost more.
 */
export function ChoiceMenu({ choice, onChoice, onOpenChange }: MenuProps) {
  const models = useModels();
  const current = models.find((model) => model.id === choice.model);
  const name = current?.name ?? modelName(choice.model);
  const Effort = EFFORTS[choice.effort].icon;
  const pick = (id: string) => onChoice({ model: id, effort: effortFor(choice.effort, models.find((model) => model.id === id)) });
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={<Button type="button" variant="quiet" size="sm" className="min-w-0 gap-1.5 px-2 font-normal text-muted-foreground" aria-label={`Model and effort: ${name}, ${EFFORTS[choice.effort].name}`} />}
      >
        <Effort size={14} className="shrink-0" />
        <span className="truncate">
          {name} · {EFFORTS[choice.effort].name}
        </span>
        <ChevronDown size={12} className="shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-80">
        <p className="px-2 pt-1 pb-1 text-xs text-muted-foreground">Model</p>
        <DropdownMenuRadioGroup aria-label="Model" value={choice.model} onValueChange={pick}>
          {models.map((model) => (
            <DropdownMenuRadioItem key={model.id} value={model.id} closeOnClick className={cn(itemClass, "h-auto py-1.5")}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span>{model.name}</span>
                {model.about && <span className="text-xs text-muted-foreground">{model.about}</span>}
              </span>
              <MenuPrimitive.RadioItemIndicator>
                <Check size={14} />
              </MenuPrimitive.RadioItemIndicator>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <div className="flex h-8 items-center gap-2 px-2 text-[13px]">
          Effort
          <DropdownMenuRadioGroup aria-label="Effort" value={choice.effort} onValueChange={(effort) => onChoice({ effort: effort as RunEffort })} className="track ml-auto flex gap-0.5">
            {effortsOf(current).map((effort) => (
              <DropdownMenuRadioItem key={effort} value={effort} className={cn(segment, SEGMENT_SM, "px-2 text-xs")}>
                {EFFORTS[effort].name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </div>
        <DropdownMenuSeparator />
        <p className="px-2 pt-0.5 pb-1 text-xs leading-relaxed text-muted-foreground">More effort finds more, and costs more. Runs on {ENGINE}.</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const ASKING = {
  no: { name: "Auto", about: `${AGENT} looks at parts and hands in without stopping. Its tools only read and ask.`, icon: Shield },
  yes: { name: "Ask first", about: "You Allow or Deny each tool use before it runs.", icon: ShieldCheck },
} as const;

/** Whether the next run asks you before each tool use, in the bar beside the model. */
export function AskMenu({ choice, onChoice, onOpenChange }: MenuProps) {
  const now = ASKING[choice.ask ? "yes" : "no"];
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger render={<Button type="button" variant="quiet" size="sm" className="shrink-0 gap-1.5 px-2 font-normal text-muted-foreground" aria-label={`Tool use: ${now.name}`} />}>
        <now.icon size={14} />
        {now.name}
        <ChevronDown size={12} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-72">
        <p className="px-2 pt-1 pb-1 text-xs text-muted-foreground">Tool use</p>
        <DropdownMenuRadioGroup aria-label="Tool use" value={choice.ask ? "yes" : "no"} onValueChange={(value) => onChoice({ ask: value === "yes" })}>
          {(["no", "yes"] as const).map((value) => (
            <DropdownMenuRadioItem key={value} value={value} closeOnClick className={cn(itemClass, "h-auto py-1.5")}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span>{ASKING[value].name}</span>
                <span className="text-xs text-muted-foreground">{ASKING[value].about}</span>
              </span>
              <MenuPrimitive.RadioItemIndicator>
                <Check size={14} />
              </MenuPrimitive.RadioItemIndicator>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
