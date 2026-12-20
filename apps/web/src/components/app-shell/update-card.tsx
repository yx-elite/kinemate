"use client";

import { ArrowDownToLine } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { restartToUpdate, useUpdateReady } from "@/lib/desktop";
import { GLIDE } from "@/lib/glide";

/**
 * At the foot of the side panel, above the AI usage: a new version is downloaded, and Restart
 * installs it. Only the desktop app shows it. A version that comes while you work rises in once.
 * Where the panel is hidden, the dot on your face in the rail says the same.
 */
export function UpdateCard() {
  const { version, arrived, restarting } = useUpdateReady();
  if (!version) return null;
  return <Card version={version} arrived={arrived} restarting={restarting} />;
}

/** The notice rose in already, so a card drawn again, such as in the phone's drawer, is simply there. */
let risen = false;

function Card({ version, arrived, restarting }: { version: string; arrived: boolean; restarting: boolean }) {
  const [rises] = useState(arrived && !risen);
  useEffect(() => {
    risen = true;
  }, []);
  return (
    <section
      aria-label="Update ready"
      className={cn("panel-card mx-2 mb-2 flex shrink-0 items-center gap-2.5 p-3", rises && cn("transition-[translate,opacity] starting:translate-y-2 starting:opacity-0", GLIDE))}
    >
      <span className="tile-lg">
        <ArrowDownToLine aria-hidden size={18} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col justify-center leading-[18px]">
        <span className="truncate text-[13px] font-medium">Update ready</span>
        <span className="truncate text-xs text-muted-foreground">Kinemate {version}</span>
      </div>
      <Button variant="raised" size="sm" disabled={restarting} onClick={() => void restartToUpdate()}>
        Restart
      </Button>
    </section>
  );
}
