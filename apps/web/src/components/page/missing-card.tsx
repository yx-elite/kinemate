import { t } from "@kinemate/words";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** One card in the middle of a page, in place of what can't be shown: the reason and the way back. */
export function MissingCard({ title, message }: { title: string; message: string }) {
  return (
    // The middle of what a phone's top bar leaves free. In a window too short for the card it starts under the bar, and the page scrolls.
    <div className="page-body absolute inset-x-0 top-band bottom-0 flex px-gutter md:top-0">
      <section role="alert" className="card m-auto flex w-full max-w-110 flex-col items-center gap-5 px-card py-8 text-center">
        <div className="flex max-w-full flex-col gap-1.5 text-balance">
          <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
          <p className="text-sm break-words text-muted-foreground">{message}</p>
        </div>
        <Button variant="raised" render={<Link href="/" />} nativeButton={false}>
          {t("workspace.missing.back")}
        </Button>
      </section>
    </div>
  );
}
