"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * On every page: after the browser's Back or Forward, the page is asked from the helper again. Next.js keeps
 * each page you leave and would draw it as it was first sent, without what was saved since, and the next change
 * would then save the old list over the newer one. Emptied here before Next.js hears of the Back (`capture`),
 * that memory is never drawn: as after a click on a link, the page you leave stays until the new one is there.
 * A page the browser itself kept whole (`persisted`), as after a visit to another website, is asked again too.
 */
export function FreshOnBack() {
  const router = useRouter();
  useEffect(() => {
    const ask = () => router.refresh();
    const shown = (event: PageTransitionEvent) => event.persisted && ask();
    window.addEventListener("popstate", ask, { capture: true });
    window.addEventListener("pageshow", shown, { capture: true });
    return () => {
      window.removeEventListener("popstate", ask, { capture: true });
      window.removeEventListener("pageshow", shown, { capture: true });
    };
  }, [router]);
  return null;
}
