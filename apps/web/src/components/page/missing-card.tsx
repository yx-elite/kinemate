import { t } from "@kinemate/words";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { UpdateButton } from "@/components/update-button";

/** One card in the middle of a page, in place of what can't be shown: the reason, the way back, if it may work a second time, Try again, and if only a newer Kinemate can show it (`newer`), the way to that one. */
export function MissingCard({ title, message, retry, newer }: { title: string; message: string; retry?: () => void; newer?: boolean }) {
  return (
    // The middle of what a phone's top bar leaves free. In a window too short for the card it starts under the bar, and the page scrolls.
    <div className="page-body absolute inset-x-0 top-band bottom-0 flex px-gutter md:top-0">
      <section role="alert" className="card m-auto flex w-full max-w-110 flex-col items-center gap-5 px-card py-8 text-center">
        <div className="flex max-w-full flex-col gap-1.5 text-balance">
          <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
          <p className="text-sm break-words text-muted-foreground">{message}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="raised" render={<Link href="/" />} nativeButton={false}>
            {t("workspace.missing.back")}
          </Button>
          {newer && <UpdateButton size="default" />}
          {retry && <Button onClick={retry}>{t("common.tryAgain")}</Button>}
        </div>
      </section>
    </div>
  );
}
