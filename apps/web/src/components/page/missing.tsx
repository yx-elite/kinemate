import { t } from "@kinemate/words";
import Link from "next/link";
import { Frame } from "@/components/app-shell/frame";
import { Button } from "@/components/ui/button";

/** The whole page shown when there is nothing to open, such as a module that is gone: one card in the middle, with the reason and the way back. */
export function Missing({ title, message }: { title: string; message: string }) {
  return (
    <Frame panel={null} title={t("workspace.missing.title")}>
      {/* The middle of what a phone's top bar leaves free. In a window too short for the card it starts under the bar, and the page scrolls. */}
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
    </Frame>
  );
}

/** An address with no page, such as one with a typo. */
export const NoPage = () => <Missing title={t("workspace.missing.noPage")} message={t("workspace.missing.noPageAbout")} />;
