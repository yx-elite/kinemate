"use client";

import { type AiModel, DEFAULT_RUN_CHOICE, RunEffort, RunModel } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronDown, Shield, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { infoOf, modelFor } from "@/components/provider/providers";
import { useModelList, useModels } from "@/components/provider/use-providers";
import { ProviderMark } from "@/components/provider-mark";
import { useSavedChoices } from "@/components/saved-choices";
import { SearchField } from "@/components/search-field";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger, itemClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Slider } from "@/components/ui/slider";
import { useKept } from "@/hooks/use-kept";
import { ENGINES } from "@/lib/agent";
import { modelName } from "@/lib/run-text";
import { EffortSlats } from "./effort-slats";

/** No model: the AI's own default, when it can't list its models. */
export type AgentChoice = { model?: RunModel; effort: RunEffort; ask: boolean };

const effortName = (effort: RunEffort) => t(`chat.model.efforts.${effort}`);

/**
 * The model and effort the next run uses, and whether it asks before each tool. The model is the one
 * saved in settings.json for the AI you use, which Settings › AI shows too: each AI has its own
 * models, so each keeps its own. The effort and asking are kept on this browser.
 */
export function useAgentChoice(): [AgentChoice, (change: Partial<AgentChoice>) => void] {
  const { choices, chooseModel, provider } = useSavedChoices();
  const models = useModels(provider);
  // A model picked before Kinemate kept it in settings.json was Claude's.
  const [before] = useKept("km-agent-model");
  const [effort, keepEffort] = useKept("km-agent-effort");
  const [ask, keepAsk] = useKept("km-agent-ask");
  const claude = !provider || ENGINES[provider] === "Claude";
  const model = modelFor((provider && choices.models[provider]) ?? (claude ? RunModel.safeParse(before).data : undefined), models, provider ?? "claude-code");
  const choice = {
    model,
    // The model may change elsewhere, such as in Settings or with another AI, so the effort always fits the model in use.
    effort: effortFor(RunEffort.catch(DEFAULT_RUN_CHOICE.effort).parse(effort), models.find((listed) => listed.id === model)),
    ask: ask === null ? DEFAULT_RUN_CHOICE.ask : ask === "yes",
  };
  return [
    choice,
    (change) => {
      if (change.model && provider) chooseModel(provider, change.model);
      if (change.effort) keepEffort(change.effort);
      if (change.ask !== undefined) keepAsk(change.ask ? "yes" : "no");
    },
  ];
}

/** The efforts a model takes: all of them when the AI doesn't say. */
const effortsOf = (model: AiModel | undefined) => (model?.efforts.length ? model.efforts : RunEffort.options);

/** The effort, or the nearest below it that the model takes: a smaller model may not take the highest. */
function effortFor(effort: RunEffort, model: AiModel | undefined): RunEffort {
  const takes = effortsOf(model);
  const below = RunEffort.options.slice(0, RunEffort.options.indexOf(effort) + 1).reverse();
  return below.find((option) => takes.includes(option)) ?? takes[0];
}

type MenuProps = { choice: AgentChoice; onChoice: (change: Partial<AgentChoice>) => void; onOpenChange?: (open: boolean) => void };

/**
 * The model and effort of the next run, in the bar: the button shows the model's provider and
 * says both, and its card picks them from the models your AI offers, by name only. A
 * search finds a model by its name, and pointing at one says what it is for. The effort is a slider over the efforts the model takes, its slats brighter and livelier the
 * more effort. More effort and a bigger model find more, and cost more.
 */
export function ChoiceMenu({ choice, onChoice, onOpenChange }: MenuProps) {
  const { provider } = useSavedChoices();
  const { models, asked } = useModelList(provider);
  // Until an AI is chosen, the models are Claude's.
  const mark = provider ?? "claude-code";
  // An AI Kinemate knows no models of shows none until it answered: then it lists them, or has none.
  const asking = models.length === 0 && !asked;
  const [query, setQuery] = useState("");
  const current = models.find((model) => model.id === choice.model);
  const name = current?.name ?? (choice.model ? modelName(choice.model) : t("chat.model.default"));
  const pick = (id: string) => onChoice({ model: id, effort: effortFor(choice.effort, models.find((model) => model.id === id)) });
  const words = query.trim().toLowerCase();
  const found = words ? models.filter((model) => model.name.toLowerCase().includes(words)) : models;
  const efforts = effortsOf(current);
  const at = Math.max(0, efforts.indexOf(choice.effort));
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) setQuery("");
        onOpenChange?.(open);
      }}
    >
      <PopoverTrigger
        render={<Button type="button" variant="quiet" size="sm" className="min-w-0 shrink gap-1.5 px-1.5 font-normal text-muted-foreground" aria-label={t("chat.model.chosen", { model: name, effort: effortName(choice.effort) })} />}
      >
        <ProviderMark kind={mark} />
        {/* With too little room, only the model's name is cut. */}
        <span className="flex min-w-0 whitespace-pre">
          <span className="truncate">{name}</span>
          <span className="shrink-0"> · {effortName(choice.effort)}</span>
        </span>
        <ChevronDown size={12} className="-ml-0.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={8} aria-label={t("chat.model.both")} className="w-80 gap-0 p-0">
        {/* Every box in the card (the search, the chosen model, the slider) keeps 8 px from its edge,
            and every word 16 px, so they line up. */}
        <div className="flex flex-col gap-2 px-2 pt-2.5 pb-2.5">
          <p className="px-2 text-xs text-muted-foreground">{t("chat.model.name")}</p>
          {models.length > 0 && <SearchField label={t("chat.model.search")} value={query} onChange={setQuery} />}
        </div>
        {/* Five models show at once; the rest scroll, or the search finds them. */}
        <ScrollArea className="max-h-40 border-t" fade>
          <div role="radiogroup" aria-label={t("chat.model.name")} className="flex flex-col gap-0.5 px-2 py-1.5">
            {found.map((model) => (
              <button
                key={model.id}
                type="button"
                role="radio"
                aria-checked={model.id === choice.model}
                data-checked={model.id === choice.model ? "" : undefined}
                data-says={model.about}
                className={cn(itemClass, "w-full text-left")}
                onClick={() => pick(model.id)}
              >
                <ProviderMark kind={mark} />
                <span className="min-w-0 flex-1 truncate">{model.name}</span>
                {model.id === choice.model && <Check size={14} />}
              </button>
            ))}
            {found.length === 0 && (
              <p className="px-2 py-1.5 text-[13px] text-muted-foreground">
                {asking ? t("chat.model.asking", { ai: infoOf(mark).name }) : models.length === 0 ? t("chat.model.usesDefault") : t("chat.model.none", { words: query.trim() })}
              </p>
            )}
          </div>
        </ScrollArea>
        <div className="flex flex-col gap-2 border-t px-2 pt-2.5 pb-3">
          <div className="flex items-center px-2 text-[13px]">
            {t("chat.model.effort")}
            <span className="ml-auto text-muted-foreground">{effortName(choice.effort)}</span>
          </div>
          <Slider
            label={t("chat.model.effort")}
            min={0}
            max={Math.max(1, efforts.length - 1)}
            step={1}
            value={at}
            onChange={(index) => onChoice({ effort: efforts[index] ?? choice.effort })}
            valueText={(index) => effortName(efforts[index] ?? choice.effort)}
            disabled={efforts.length < 2}
            bed={<EffortSlats level={RunEffort.options.indexOf(choice.effort) / (RunEffort.options.length - 1)} filled={efforts.length < 2 ? 1 : at / (efforts.length - 1)} />}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Whether the next run asks first, with its icon. */
const ASKING = { no: Shield, yes: ShieldCheck } as const;

/** Whether the next run asks you before each tool use, in the bar beside the model. */
export function AskMenu({ choice, onChoice, onOpenChange }: MenuProps) {
  const now = choice.ask ? "yes" : "no";
  const Icon = ASKING[now];
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger render={<Button type="button" variant="quiet" size="sm" className="shrink-0 gap-1.5 px-1.5 font-normal text-muted-foreground" aria-label={t("chat.tools.now", { choice: t(`chat.tools.choices.${now}`) })} />}>
        <Icon size={14} />
        {t(`chat.tools.choices.${now}`)}
        <ChevronDown size={12} className="-ml-0.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-72">
        <p className="px-2 pt-1 pb-1 text-xs text-muted-foreground">{t("chat.tools.name")}</p>
        <DropdownMenuRadioGroup aria-label={t("chat.tools.name")} value={now} onValueChange={(value) => onChoice({ ask: value === "yes" })}>
          {(["no", "yes"] as const).map((value) => (
            <DropdownMenuCheckItem key={value} value={value} className="h-auto py-1.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <span>{t(`chat.tools.choices.${value}`)}</span>
                <span className="text-xs text-muted-foreground">{t(`chat.tools.about.${value}`)}</span>
              </span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
