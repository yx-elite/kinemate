import Link from "next/link";
import { Frame } from "@/components/app-shell/frame";
import { PanelBack, PanelBody } from "@/components/app-shell/panel";
import { PageBody } from "@/components/page/page-header";
import { Button } from "@/components/ui/button";

/** The whole page shown when a workspace or module can't be opened: the reason and the way back. */
export function Missing({ title, message }: { title: string; message: string }) {
  return (
    <Frame
      panel={
        <PanelBody>
          <PanelBack href="/">All workspaces</PanelBack>
        </PanelBody>
      }
      crumbs={[{ label: "Workspaces", href: "/" }, { label: "Can't open" }]}
    >
      <PageBody>
        <section role="alert" className="card flex flex-col items-start gap-4 p-card">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
            <p className="text-sm break-words text-muted-foreground">{message}</p>
          </div>
          <Button variant="raised" render={<Link href="/" />} nativeButton={false}>
            Back to all workspaces
          </Button>
        </section>
      </PageBody>
    </Frame>
  );
}
