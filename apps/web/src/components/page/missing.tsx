import Link from "next/link";
import { Frame } from "@/components/app-shell/frame";
import { Button } from "@/components/ui/button";

/** The whole page shown when there is nothing to open, such as a module that is gone: one card in the middle, with the reason and the way back. */
export function Missing({ title, message }: { title: string; message: string }) {
  return (
    <Frame panel={null} title="Can't open">
      <div className="page-body absolute inset-0 m-auto h-fit max-w-126 px-gutter">
        <section role="alert" className="card flex flex-col items-center gap-5 px-card py-8 text-center">
          <div className="flex max-w-full flex-col gap-1.5 text-balance">
            <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
            <p className="text-sm break-words text-muted-foreground">{message}</p>
          </div>
          <Button variant="raised" render={<Link href="/" />} nativeButton={false}>
            Back to all workspaces
          </Button>
        </section>
      </div>
    </Frame>
  );
}

/** An address with no page, such as one with a typo. */
export const NoPage = () => <Missing title="There is no page here" message="The address may have a typo, or be from another version of Kinemate." />;
