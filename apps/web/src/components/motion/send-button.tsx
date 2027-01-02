import { t } from "@kinemate/words";
import { ArrowUp, Square } from "lucide-react";
import { motion } from "motion/react";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { EASE_FLUID } from "@/lib/glide";

/** The arrow that sends what you wrote, which turns into Stop (`onStop`) while there is nothing to send and Kinora works. */
export function SendButton({ stops, disabled, onStop }: { stops: boolean; disabled: boolean; onStop?: () => void }) {
  return (
    <Tip label={t(stops ? "chat.box.stopAgent" : "chat.box.send")}>
      <Button type={stops ? "button" : "submit"} size="icon-sm" aria-label={t(stops ? "chat.box.stop" : "chat.box.send")} disabled={disabled} onClick={stops ? onStop : undefined} className="relative">
        <motion.span className="absolute inset-0 grid place-items-center" initial={false} animate={stops ? { opacity: 0, scale: 0.5, rotate: 45 } : { opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.22, ease: EASE_FLUID }}>
          <ArrowUp />
        </motion.span>
        <motion.span className="absolute inset-0 grid place-items-center" initial={false} animate={stops ? { opacity: 1, scale: 1, rotate: 0 } : { opacity: 0, scale: 0.5, rotate: -45 }} transition={{ duration: 0.22, ease: EASE_FLUID }}>
          <Square fill="currentColor" strokeWidth={0} />
        </motion.span>
      </Button>
    </Tip>
  );
}
