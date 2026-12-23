import { useRouter } from "next/navigation";
import { useSavedChoices } from "@/components/saved-choices";

/** What you pinned (`pinOf`), and a way to pin and unpin. It shows at once; the lists the page was sent with follow once it is saved. */
export function usePins() {
  const { choices, choose } = useSavedChoices();
  const router = useRouter();
  const { pinned } = choices;
  return {
    pinned,
    isPinned: (pin: string) => pinned.includes(pin),
    toggle: (pin: string) => void choose({ pinned: pinned.includes(pin) ? pinned.filter((other) => other !== pin) : [...pinned, pin] }).then(() => router.refresh()),
  };
}
