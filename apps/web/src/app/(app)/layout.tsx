import { cookies } from "next/headers";
import { AppShell } from "@/components/app-shell/app-shell";
import { PAGE_COOKIES } from "@/lib/page-cookies";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell panelOpen={(await cookies()).get(PAGE_COOKIES.panel)?.value === "open"}>{children}</AppShell>;
}
