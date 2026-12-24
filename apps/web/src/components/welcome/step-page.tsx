import type { ReactNode } from "react";
import { ErrorNote } from "@/components/error-note";
import { Reveal, Swap } from "@/components/reveal";
import { Button } from "@/components/ui/button";

type Way = { label: string; disabled?: boolean; onClick: () => void };

/** One step of the welcome page: one question, one thing to fill in, the main button once there is something to go on with, and the quiet ways past it. While it saves (`busy`), Back waits. */
export type StepView = { id: string; title: string; text: string; fields: ReactNode; busy: boolean; error?: string; next?: Way; others?: ReactNode };

/** The question and what you fill in. */
export function StepFields({ view: { title, text, fields } }: { view: StepView }) {
  return (
    <>
      <h1 className="font-heading text-2xl leading-[1.2] font-semibold tracking-tight text-balance">{title}</h1>
      <p className="mt-2 line-clamp-2 text-sm leading-6 text-balance wrap-anywhere text-muted-foreground">{text}</p>
      <div className="mt-9">{fields}</div>
    </>
  );
}

/** The main button and the quiet ways past the step. The button stays from step to step: only its words change. */
export function StepFoot({ view: { error, next, others } }: { view: StepView }) {
  return (
    <div className="mt-6">
      <ErrorNote className="mb-4">{error}</ErrorNote>
      <Reveal show={!!next} className="welcome-room">
        {next && (
          <Button size="lg" disabled={next.disabled} className="welcome-go" onClick={next.onClick}>
            <Swap id={next.label} scale={0.96}>
              {next.label}
            </Swap>
          </Button>
        )}
      </Reveal>
      <div className="mt-3 flex min-h-7 flex-wrap justify-center gap-x-1">{others}</div>
    </div>
  );
}

/** A quiet way past a step. The next step's stands in the same place, so the second click of a double-click never counts. */
export function OtherWay({ label, disabled, onClick }: Way) {
  return (
    <Button variant="quiet" size="sm" disabled={disabled} onClick={(event) => event.detail < 2 && onClick()}>
      {label}
    </Button>
  );
}

/** A name as the only thing to fill in: big, in the middle, with no label but the question over it. Enter goes on. */
export function NameForm({ onEnter, children }: { onEnter?: Way; children: ReactNode }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (onEnter && !onEnter.disabled) onEnter.onClick();
      }}
    >
      {children}
    </form>
  );
}
