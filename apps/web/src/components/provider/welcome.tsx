"use client";

import { Mark } from "@kinemate/design";
import { MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { ErrorNote } from "@/components/error-note";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { ProviderSetup } from "./provider-setup";

const ease = [0.37, 0, 0.63, 1] as const;

/** Choose how Kinemate talks to the AI. "Set up later" goes home without choosing. */
export function Welcome() {
  const router = useRouter();
  const later = useAction();
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.25, ease }}>
      {/* The page takes the app's own inside colour, so the lifted card stands out from it. */}
      <div className="flex flex-1 flex-col bg-shell">
        {/* More space below than above, so the page sits a little above the middle, where it looks centred. */}
        <main className="mx-auto flex w-full max-w-[680px] flex-1 flex-col justify-center px-gutter pt-10 pb-[calc(2.5rem+8vh)] md:pt-12 md:pb-[calc(3rem+12vh)]">
          <header className="mb-8 flex flex-col items-center gap-3 text-center">
            <Mark theme="light" size={44} decorative className="dark:hidden" />
            <Mark theme="dark" size={44} decorative className="hidden dark:block" />
            <h1 className="font-heading text-[clamp(24px,3.6vw,32px)] leading-tight font-semibold tracking-tight">Welcome to Kinemate</h1>
            <p className="max-w-[44ch] text-sm leading-6 text-balance text-muted-foreground">
              Kinemate uses AI to suggest how your machine moves. Choose how it talks to the AI.
            </p>
          </header>
          <ProviderSetup>
            {(body, { passed }) => (
              <div className="flex flex-col gap-2">
                <div className="float-tray">
                  <div className="sheet p-card">{body}</div>
                  <div className="flex flex-col-reverse gap-2 px-2 pt-2.5 pb-1.5 sm:flex-row sm:items-center sm:justify-between">
                    <Button
                      variant="quiet"
                      size="lg"
                      className="sm:-ml-1.5"
                      disabled={later.pending}
                      onClick={() =>
                        later.run(async () => {
                          await api.post("provider/later", z.null(), {});
                          return () => router.push("/");
                        })
                      }
                    >
                      Set up later
                    </Button>
                    <Button size="lg" disabled={!passed} onClick={() => router.push("/")}>
                      Continue
                    </Button>
                  </div>
                </div>
                <ErrorNote className="sm:text-right">{later.error}</ErrorNote>
              </div>
            )}
          </ProviderSetup>
        </main>
      </div>
    </MotionConfig>
  );
}
