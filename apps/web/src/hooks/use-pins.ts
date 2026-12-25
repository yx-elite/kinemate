import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { notSaved, useSavedChoices } from "@/components/saved-choices";

/**
 * What you pinned (`pinOf`), and a way to pin and unpin. It shows at once; the lists the page was sent with follow once it
 * is saved. A pin that wasn't saved goes back and says why.
 */
export function usePins() {
  const { choices, choose } = useSavedChoices();
  const router = useRouter();
  const isPinned = (pin: string) => Boolean(choices.pinned[pin]);
  return {
    isPinned,
    toggle: (id: string) => {
      const on = !isPinned(id);
      void choose({ pinned: { [id]: on } }, { pin: { id, on } }).then((why) => {
        if (why !== undefined) toast.error(notSaved(why));
        router.refresh();
      });
    },
  };
}
