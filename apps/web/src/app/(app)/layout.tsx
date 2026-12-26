import { cookies } from "next/headers";
import { AppShell } from "@/components/app-shell/app-shell";
import { PAGE_COOKIES } from "@/lib/page-cookies";
import { sideWidthOf } from "@/lib/side-width";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const kept = await cookies();
  return (
    <AppShell panelOpen={kept.get(PAGE_COOKIES.panel)?.value === "open"} startWidth={sideWidthOf(kept.get(PAGE_COOKIES.panelWidth)?.value)}>
      {children}
    </AppShell>
  );
}
