import { withPin } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { useSavedChoices } from "@/components/saved-choices";

/** What you pinned (`pinOf`), and a way to pin and unpin. It shows at once; the lists the page was sent with follow once it is saved. */
export function usePins() {
  const { choices, choose } = useSavedChoices();
  const router = useRouter();
  const isPinned = (pin: string) => choices.pinned.includes(pin);
  return {
    isPinned,
    toggle: (id: string) => {
      const pin = { id, on: !isPinned(id) };
      void choose({ pinned: withPin(choices.pinned, pin) }, { pin }).then(() => router.refresh());
    },
  };
}
