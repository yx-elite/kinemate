"use client";

import { AppSettings, DISPLAY_NAME_MAX, type Profile } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowLeft } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { cn } from "cn";
import { DesktopRow } from "@/components/desktop/desktop-row";
import { FaceButton, type ProfileDraft, useProfileDraft } from "@/components/profile-fields";
import { ProviderPicks, useProviderSetup } from "@/components/provider/provider-setup";
import { FLUID, markWelcomeHandoff, Slide } from "@/components/reveal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { lessMotion } from "@/lib/glide";
import { useSample } from "@/components/guide/use-sample";
import { machineView, useFirstMachine } from "./first-machine";
import { Opening, useOpening } from "./opening";
import { NameForm, OtherWay, StepFields, StepFoot, type StepView } from "./step-page";
import { WelcomePicture } from "./welcome-picture";

const STEPS = ["you", "ai", "machine"] as const;
export type StepName = (typeof STEPS)[number];

/**
 * The first start: one panel in the middle of the window, with three short steps beside a machine that runs: how your team sees you (`user` is your user name and
 * `profile` what you saved before), the AI that runs Kinora, and your first STEP file, which opens in the app. Every step
 * has a way past it.
 */
export function Welcome({ user, profile }: { user: string; profile?: Profile }) {
  const router = useRouter();
  const [{ step, direction }, setStep] = useState<{ step: StepName; direction: 1 | -1 }>({ step: "you", direction: 1 });
  const go = (next: StepName) => setStep({ step: next, direction: STEPS.indexOf(next) > STEPS.indexOf(step) ? 1 : -1 });
  // Naming the workspace is the second half of the last step, so it comes in from the right, and Back gives the file back.
  const pick = (file: File) => {
    setStep({ step, direction: 1 });
    machine.choose(file);
  };
  const back = () => {
    if (step !== "machine" || !machine.file) return go(STEPS[STEPS.indexOf(step) - 1]);
    setStep({ step, direction: -1 });
    machine.drop();
  };
  // All kept here, so Back shows what you chose a moment ago, and the picture shows it as you choose.
  const draft = useProfileDraft(user, profile);
  const ai = useProviderSetup(step === "ai");
  const machine = useFirstMachine();
  const sample = useSample(step === "machine");
  const slot = useRef<HTMLSpanElement>(null);
  const { shown, land } = useOpening();

  // Where to go once the page has faded out.
  const [leaving, setLeaving] = useState<string>();
  const leave = (href: string) => {
    if (leaving) return;
    if (lessMotion()) {
      router.push(href);
      return;
    }
    markWelcomeHandoff();
    setLeaving(href);
  };
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => router.push(leaving), 260);
    return () => clearTimeout(timer);
  }, [leaving, router]);
  useEffect(() => {
    if (step === "machine") router.prefetch("/");
  }, [step, router]);

  const views: Record<StepName, StepView> = {
    you: useYou(draft, () => go("ai")),
    ai: useAi(ai, () => go("machine")),
    machine: machineView(machine, sample, pick, leave),
  };
  const view = views[step];
  return (
    <MotionConfig reducedMotion="user" transition={FLUID}>
      {/* In the desktop app the window's top row lies over the page's colour, bare: no tabs before the app is set up. */}
      <DesktopRow />
      <motion.main initial={false} animate={leaving ? { opacity: 0, scale: 0.99 } : { opacity: 1, scale: 1 }} className="welcome">
        <div data-shown={shown || undefined} className="welcome-panel">
          <WelcomePicture step={step} shown={shown} slot={slot} />
          <section aria-label={view.title} className="welcome-side">
            {step !== "you" && (
              <Button variant="quiet" size="icon-sm" aria-label={t("common.back")} className="welcome-back" disabled={view.busy} onClick={back}>
                <ArrowLeft />
              </Button>
            )}
            <ScrollArea fade className="flex-1" viewportClassName="overflow-x-clip">
              <div className="welcome-column">
                <Slide id={view.id} direction={direction}>
                  <StepFields view={view} />
                </Slide>
                <StepFoot view={view} />
              </div>
            </ScrollArea>
            <StepBars step={step} />
          </section>
        </div>
      </motion.main>
      {!shown && <Opening slot={slot} onLanded={land} />}
    </MotionConfig>
  );
}

/** How far you are: a short bar for each step, with those you reached filled. */
function StepBars({ step }: { step: StepName }) {
  const current = STEPS.indexOf(step);
  return (
    <div role="img" aria-label={t("welcome.progress", { step: current + 1, steps: STEPS.length })} className="welcome-bars">
      {STEPS.map((name, index) => (
        <span key={name} className={cn("h-1 w-6 rounded-full transition-colors duration-300", index <= current ? "bg-foreground" : "bg-foreground/15")} />
      ))}
    </div>
  );
}

/** How your team sees you. Skip keeps your user name and a face drawn from it. */
function useYou(draft: ProfileDraft, onDone: () => void): StepView {
  const save = useAction();
  const next = {
    label: t("welcome.next"),
    disabled: save.pending,
    onClick: () =>
      save.run(async () => {
        await api.post("settings", AppSettings, { profile: draft.profile });
        return onDone;
      }),
  };
  return {
    id: "you",
    title: t("welcome.you.title"),
    text: t("welcome.you.text"),
    fields: (
      <div className="flex flex-col items-center gap-7">
        <FaceButton draft={draft} />
        <div className="w-full">
          <NameForm onEnter={next}>
            <Input aria-label={t("welcome.you.name")} value={draft.draft.name} onChange={(event) => draft.setDraft({ ...draft.draft, name: event.target.value })} placeholder={draft.user} maxLength={DISPLAY_NAME_MAX} autoComplete="off" spellCheck={false} className="welcome-name" />
          </NameForm>
        </div>
      </div>
    ),
    busy: save.pending,
    error: save.error,
    next,
    others: <OtherWay label={t("welcome.you.skip")} disabled={save.pending} onClick={onDone} />,
  };
}

/** Every AI and whether it is ready here. Continue turns on once every tick of the one you picked has passed, and saves it. */
function useAi(setup: ReturnType<typeof useProviderSetup>, onDone: () => void): StepView {
  // One action for both ways on, so only one runs at a time, and the error is always the last one's.
  const save = useAction();
  const router = useRouter();
  return {
    id: "ai",
    title: t("welcome.ai.title"),
    text: t("welcome.ai.text"),
    fields: <ProviderPicks setup={setup} saving={save.pending} />,
    busy: save.pending,
    error: save.error,
    next: {
      label: t("welcome.next"),
      disabled: !setup.passed || save.pending,
      onClick: () =>
        save.run(async () => {
          await setup.keep();
          // The app's frame was drawn before an AI was chosen: draw it again, so the chat's bar knows the AI.
          router.refresh();
          return onDone;
        }),
    },
    others: (
      <OtherWay
        label={t("welcome.ai.later")}
        disabled={save.pending}
        onClick={() =>
          save.run(async () => {
            await api.post("provider/later", z.null(), {});
            return onDone;
          })
        }
      />
    ),
  };
}
