import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Shown in place of a page whose workspace or module can't be opened, with the reason. */
export function Missing({ title, message }: { title: string; message: string }) {
  return (
    <section role="alert" className="flex flex-col items-start gap-3 rounded-xl border bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
        <p className="text-sm break-words text-muted-foreground">{message}</p>
      </div>
      <Button variant="outline" render={<Link href="/" />} nativeButton={false}>
        Back to all workspaces
      </Button>
    </section>
  );
}
