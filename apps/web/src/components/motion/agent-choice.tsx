"use client";

import { type AiModel, DEFAULT_RUN_CHOICE, RunEffort, RunModel } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronDown, type LucideIcon, Shield, ShieldCheck } from "lucide-react";
import { type ReactNode, useState } from "react";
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

/** What a run with several steps of its own does when you pick no effort. `now`: nothing is picked. */
type AutoEffort = { now: boolean; about: string; onAuto: () => void };
type MenuProps = { choice: AgentChoice; onChoice: (change: Partial<AgentChoice>) => void; onOpenChange?: (open: boolean) => void };

/**
 * The model and effort of the next run, in the bar: the button shows the model's provider and
 * says both, and its card picks them from the models your AI offers, by name only. A
 * search finds a model by its name, and pointing at one says what it is for. The effort is a slider over the efforts the model takes, its slats brighter and livelier the
 * more effort. More effort and a bigger model find more, and cost more.
 */
export function ChoiceMenu({ choice, onChoice, onOpenChange, auto, whole }: MenuProps & { auto?: AutoEffort; /** Its words are never cut: what stands beside it makes room. */ whole?: boolean }) {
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
  const shownEffort = auto?.now ? t("chat.model.autoEffort") : effortName(choice.effort);
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) setQuery("");
        onOpenChange?.(open);
      }}
    >
      <PopoverTrigger
        render={<Button type="button" variant="quiet" size="sm" className={cn("gap-1.5 px-1.5 font-normal text-muted-foreground", !whole && "min-w-0 shrink")} aria-label={t("chat.model.chosen", { model: name, effort: shownEffort })} />}
      >
        <ProviderMark kind={mark} />
        {/* With too little room, only the model's name is cut. */}
        <span className="flex min-w-0 whitespace-pre">
          <span className="truncate">{name}</span>
          <span className="shrink-0"> · {shownEffort}</span>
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
            <span className="ml-auto text-muted-foreground">{shownEffort}</span>
          </div>
          {auto && (
            <div className="flex items-center gap-2 px-2 text-xs text-muted-foreground">
              <span className="flex-1">{auto.about}</span>
              {!auto.now && (
                <Button type="button" variant="link" size="sm" className="-mr-2.5 h-4 text-xs" onClick={auto.onAuto}>
                  {t("chat.model.autoEffort")}
                </Button>
              )}
            </div>
          )}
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
export const ASKING = { no: Shield, yes: ShieldCheck } as const;

/** A quiet button of a box you write in, with its icon and words, and the small menu that rises from it. */
export function BoxMenu({ icon: Icon, shown, bare, label, className, menuClassName = "w-72", disabled, onOpenChange, children }: { icon: LucideIcon; shown: string; /** Its icon alone. Left out, a slim box decides. */ bare?: boolean; label: string; className?: string; menuClassName?: string; disabled?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }) {
  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger render={<Button type="button" variant="quiet" size="sm" className={cn("shrink-0 gap-1.5 px-1.5 font-normal text-muted-foreground", className)} disabled={disabled} aria-label={label} data-says={label} />}>
        <Icon size={14} />
        {/* In a slim box its words make room for the model's name; its icon and its tooltip still say it. */}
        <span className={cn("truncate", bare === undefined ? "@max-[20rem]/box:sr-only" : bare && "sr-only")}>{shown}</span>
        <ChevronDown size={12} className={cn("-ml-0.5", bare === undefined ? "@max-[20rem]/box:hidden" : bare && "hidden")} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className={menuClassName}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The title over the rows of such a menu. */
export const BoxMenuTitle = ({ children }: { children: string }) => <p className="px-2 pt-1 pb-1 text-xs text-muted-foreground">{children}</p>;

/** The ways to go on in such a menu, one of which is chosen, each with a line that says what it does or where it is. */
export function Ways<V extends string>({ title, value, ways, onChoose }: { title: string; value: V; ways: readonly { value: V; label: string; about: string }[]; onChoose: (value: V) => void }) {
  return (
    <>
      <BoxMenuTitle>{title}</BoxMenuTitle>
      <DropdownMenuRadioGroup aria-label={title} value={value} onValueChange={(next) => onChoose(next as V)}>
        {ways.map((way) => (
          <DropdownMenuCheckItem key={way.value} value={way.value} className="h-auto py-1.5">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{way.label}</span>
              <span className="text-xs text-muted-foreground">{way.about}</span>
            </span>
          </DropdownMenuCheckItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}

/** Whether the next run asks you before each tool use, in the bar beside the model. */
export function AskMenu({ choice, onChoice, onOpenChange }: MenuProps) {
  const now = choice.ask ? "yes" : "no";
  const ways = (["no", "yes"] as const).map((value) => ({ value, label: t(`chat.tools.choices.${value}`), about: t(`chat.tools.about.${value}`) }));
  return (
    <BoxMenu icon={ASKING[now]} shown={t(`chat.tools.choices.${now}`)} label={t("chat.tools.now", { choice: t(`chat.tools.choices.${now}`) })} onOpenChange={onOpenChange}>
      <Ways title={t("chat.tools.name")} value={now} ways={ways} onChoose={(value) => onChoice({ ask: value === "yes" })} />
    </BoxMenu>
  );
}
