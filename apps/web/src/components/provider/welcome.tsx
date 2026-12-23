"use client";

import { BrandMoment, Mark } from "@kinemate/design";
import { AppSettings, type Profile } from "@kinemate/schema";
import { MotionConfig, motion, useAnimate } from "motion/react";
import { useRouter } from "next/navigation";
import { type ReactNode, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import { cn } from "cn";
import { BrandName } from "@/components/brand-name";
import { ErrorNote } from "@/components/error-note";
import { type ProfileDraft, ProfileFields, useProfileDraft } from "@/components/profile-fields";
import { FLUID, markWelcomeHandoff, Slide, Swap } from "@/components/reveal";
import { DesktopRow } from "@/components/desktop/desktop-row";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { AGENT } from "@/lib/agent";
import { api } from "@/lib/api";
import { ProviderSetup } from "./provider-setup";

const ease = [0.37, 0, 0.63, 1] as const;

const STEPS = ["profile", "ai"] as const;
type StepName = (typeof STEPS)[number];

const DESCRIPTIONS: Record<StepName, string> = {
  profile: "First, choose how teammates see you. You can change it later in Settings.",
  ai: `Kinemate uses AI to suggest how your machine moves. Pick the AI that runs ${AGENT}.`,
};

/**
 * First, how teammates see you: `user` is your user name and `profile` what you saved before.
 * Then how Kinemate talks to the AI. "Set up later" goes home without choosing.
 */
export function Welcome({ user, profile }: { user: string; profile?: Profile }) {
  const router = useRouter();
  const [{ step, direction }, setStep] = useState<{ step: StepName; direction: 1 | -1 }>({ step: "profile", direction: 1 });
  const [leaving, setLeaving] = useState(false);
  const go = (next: StepName) => setStep({ step: next, direction: STEPS.indexOf(next) > STEPS.indexOf(step) ? 1 : -1 });
  const finish = () => {
    if (leaving) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push("/");
      return;
    }
    markWelcomeHandoff();
    setLeaving(true);
  };
  useEffect(() => {
    if (step === "ai") router.prefetch("/");
  }, [step, router]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => router.push("/"), 260);
    return () => clearTimeout(timer);
  }, [leaving, router]);
  // Kept here, so Back shows the name and face you chose a moment ago.
  const draft = useProfileDraft(user, profile);
  const slot = useRef<HTMLDivElement>(null);
  const { shown, land } = useIntro();
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease }}>
      {/* The page takes the app's own inside colour, so the lifted card stands out from it. */}
      {/* In the desktop app the window's top row lies over the page's colour, bare: no tabs before the app is set up. */}
      <DesktopRow />
      <div className="flex flex-1 flex-col bg-shell desktop:-mt-(--desktop-row) desktop:pt-(--desktop-row)">
        {/* More space below than above, so the page sits a little above the middle, where it looks centred. */}
        <motion.main
          initial={false}
          animate={leaving ? { opacity: 0, scale: 0.98, y: -10 } : { opacity: 1, scale: 1, y: 0 }}
          transition={FLUID}
          className="mx-auto flex w-full max-w-[680px] flex-1 flex-col justify-center px-gutter pt-10 pb-[calc(2.5rem+8vh)] md:pt-12 md:pb-[calc(3rem+12vh)]"
        >
          <header className="mb-8 flex flex-col items-center gap-3 text-center">
            <div ref={slot} className="size-11">
              {shown && <BrandMark size={MARK_SIZE} />}
            </div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: shown ? 1 : 0 }} transition={FLUID} className="flex flex-col items-center gap-3">
              <h1 className="font-heading text-[clamp(24px,3.6vw,32px)] leading-tight font-semibold tracking-tight">
                Welcome to <BrandName />
              </h1>
              <Swap id={step} scale={0.98}>
                <p className="max-w-[44ch] text-sm leading-6 text-balance text-muted-foreground">{DESCRIPTIONS[step]}</p>
              </Swap>
            </motion.div>
          </header>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={shown ? { opacity: 1, y: 0 } : { opacity: 0, y: 16 }} transition={{ ...FLUID, delay: 0.12 }}>
            <StepCount step={step} />
            {/* The card stays while its steps slide through it, and clips them as they go. */}
            <div className="float-tray overflow-hidden">
              <Slide id={step} direction={direction}>
                {step === "profile" ? <ProfileStep draft={draft} onDone={() => go("ai")} /> : <AiStep onBack={() => go("profile")} onFinish={finish} />}
              </Slide>
            </div>
          </motion.div>
        </motion.main>
      </div>
      {!shown && <Flyer slot={slot} onLanded={land} />}
    </MotionConfig>
  );
}

/** The mark's size in the big brand moment. It starts at 1.5 times this, as large as the old intro. */
const INTRO_SIZE = 96;
const MARK_SIZE = 44;
/** The last letter of the word lands at 52% of the brand moment's 7 s loop (`km-brand-letter` in motion.css). */
const LETTERS_IN = 0.52 * 7000;
/** How long the brand moment plays in the middle before the mark moves to its place: the word, then a short look at it. */
const BRAND_TIME = LETTERS_IN + 300;
const GLIDE = { duration: 0.7, ease: [0.65, 0, 0.35, 1] } as const;
const WORD_OUT = { duration: 0.35, ease } as const;

/** Once per page load, set when the intro lands. */
let introPlayed = false;
const subscribeNever = () => () => {};
const skipIntro = () => introPlayed || matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The opening, shown until it lands. Skipped when the computer asks for less motion, and after
 * the first time.
 */
function useIntro() {
  // The first HTML always holds the intro. The skip is read once the page wakes up.
  const skipped = useSyncExternalStore(subscribeNever, skipIntro, () => false);
  const [landed, setLanded] = useState(false);
  const land = () => {
    introPlayed = true;
    setLanded(true);
  };
  return { shown: skipped || landed, land };
}

/** The mark in the theme's colours. */
function BrandMark({ size }: { size: number }) {
  return (
    <>
      <Mark theme="light" size={size} decorative className="dark:hidden" />
      <Mark theme="dark" size={size} decorative className="hidden dark:block" />
    </>
  );
}

const centre = (box: DOMRect) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

/**
 * The brand moment, large in the middle of the empty page: the mark draws, then the word comes out
 * beside it (CSS, so it plays before the page wakes up). Then the word fades back toward the mark
 * while the mark glides and shrinks to `slot` above the heading. The CSS keeps the mark plain and
 * still from here until well after the glide ends, so the plain mark in the slot takes its place.
 */
function Flyer({ slot, onLanded }: { slot: RefObject<HTMLDivElement | null>; onLanded: () => void }) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const [to, setTo] = useState<{ x: number; y: number; scale: number }>();
  useEffect(() => {
    // The theme shows one of the two moments, and less motion shows neither. Its CSS started when
    // the page was drawn, maybe before it woke up.
    const mark = [...scope.current.querySelectorAll(".km-brand-mark")].find((element) => element.getClientRects().length > 0);
    if (!mark) return;
    const playedFor = Number(mark.getAnimations()[0]?.currentTime ?? 0);
    const timer = setTimeout(() => {
      // Move and scale the lockup so the mark inside it, not the lockup's middle, lands on the slot.
      const from = centre(scope.current.getBoundingClientRect());
      const box = mark.getBoundingClientRect();
      const target = slot.current!.getBoundingClientRect();
      const scale = target.width / box.width;
      const markAt = centre(box);
      const slotAt = centre(target);
      setTo({ x: slotAt.x - from.x - scale * (markAt.x - from.x), y: slotAt.y - from.y - scale * (markAt.y - from.y), scale });
      animate(".km-brand-word", { opacity: 0, x: -INTRO_SIZE / 4 }, WORD_OUT);
    }, BRAND_TIME - playedFor);
    return () => clearTimeout(timer);
  }, [animate, scope, slot]);
  return (
    // Flex, not grid: a flex item wider than the screen still sits in the middle, spilling out evenly.
    <div aria-hidden className="pointer-events-none fixed inset-0 flex items-center justify-center motion-reduce:hidden">
      <motion.div ref={scope} initial={false} animate={to ?? { x: 0, y: 0, scale: 1 }} transition={GLIDE} onAnimationComplete={() => to && onLanded()}>
        {/* Smaller on a phone, so the word fits across the screen. */}
        <div className="max-sm:scale-60">
          <div className="dark:hidden">
            <BrandMoment theme="light" markSize={INTRO_SIZE} bare decorative />
          </div>
          <div className="hidden dark:block">
            <BrandMoment theme="dark" markSize={INTRO_SIZE} bare decorative />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/** "Step 1 of 2", and a short bar for each step with the current one filled. */
function StepCount({ step }: { step: StepName }) {
  const current = STEPS.indexOf(step);
  return (
    <div className="mb-3 flex items-center justify-between px-1">
      <p className="text-xs font-medium text-muted-foreground">
        Step {current + 1} of {STEPS.length}
      </p>
      <div aria-hidden className="flex gap-1.5">
        {STEPS.map((name, index) => (
          <span key={name} className={cn("h-1 w-6 rounded-full transition-colors duration-300", index === current ? "bg-foreground" : "bg-foreground/15")} />
        ))}
      </div>
    </div>
  );
}

/** How teammates see you. Skip keeps your user name and a face drawn from it. */
function ProfileStep({ draft, onDone }: { draft: ProfileDraft; onDone: () => void }) {
  const save = useAction();
  return (
    <Tray
      title="How teammates see you"
      body={<ProfileFields draft={draft} />}
      error={save.error}
      skip={{ label: "Skip", disabled: save.pending, onClick: onDone }}
      next={{
        label: "Continue",
        disabled: save.pending,
        onClick: () =>
          save.run(async () => {
            await api.post("settings", AppSettings, { profile: draft.profile });
            return onDone;
          }),
      }}
    />
  );
}

/** The AIs as tabs, and the ticks or the next step of the one you pick. Continue turns on once every tick has passed, and saves that AI. */
function AiStep({ onBack, onFinish }: { onBack: () => void; onFinish: () => void }) {
  // One action for both ways out, so only one runs at a time, and the error is always the last one's.
  const finish = useAction();
  const router = useRouter();
  return (
    <ProviderSetup>
      {(body, { passed, keep }) => (
        <Tray
          body={body}
          error={finish.error}
          back={{ disabled: finish.pending, onClick: onBack }}
          skip={{
            label: "Set up later",
            disabled: finish.pending,
            onClick: () =>
              finish.run(async () => {
                await api.post("provider/later", z.null(), {});
                return onFinish;
              }),
          }}
          next={{
            label: "Continue",
            disabled: !passed || finish.pending,
            onClick: () =>
              finish.run(async () => {
                await keep();
                // The app's frame was drawn before an AI was chosen: draw it again, so the chat's bar knows the AI.
                router.refresh();
                return onFinish;
              }),
          }}
        />
      )}
    </ProviderSetup>
  );
}

type Step = { label: string; disabled: boolean; onClick: () => void };

/**
 * A welcome step inside the lifted card: the sheet, then Back on the left when there is a step
 * before, the quiet way past it, and the main button on the right.
 */
function Tray({ title, body, error, back, skip, next }: { title?: string; body: ReactNode; error?: string; back?: Omit<Step, "label">; skip: Step; next: Step }) {
  return (
    <>
      <section aria-label={title} className="sheet p-card">
        {body}
      </section>
      <div className="flex flex-col-reverse gap-2 px-2 pt-2.5 pb-1.5 sm:flex-row sm:items-center">
        {back && (
          <Button variant="quiet" size="lg" className="sm:-ml-1.5" disabled={back.disabled} onClick={back.onClick}>
            Back
          </Button>
        )}
        <Button variant="quiet" size="lg" className={back ? "sm:ml-auto" : "sm:mr-auto sm:-ml-1.5"} disabled={skip.disabled} onClick={skip.onClick}>
          {skip.label}
        </Button>
        <Button size="lg" disabled={next.disabled} onClick={next.onClick}>
          {next.label}
        </Button>
      </div>
      <ErrorNote className="px-2 pb-1.5 sm:text-right">{error}</ErrorNote>
    </>
  );
}
