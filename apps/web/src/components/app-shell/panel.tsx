"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import { useIconHover } from "@/components/animated-icon";
import { type NavItem, panelFor } from "./nav";

const row =
  "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted aria-[current=page]:bg-surface dark:aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:ring-1 aria-[current=page]:ring-border";

function PanelRow({ item, current }: { item: NavItem; current: boolean }) {
  const { icon: Icon, label, href, action } = item;
  const { ref, hover } = useIconHover();
  const content = (
    <>
      <span
        className={cn(
          "grid size-[26px] shrink-0 place-items-center rounded-lg [&_svg]:size-[15px]",
          action ? "bg-muted text-foreground" : "bg-carbon text-lime",
        )}
      >
        <Icon ref={ref} size={15} />
      </span>
      <span className="truncate">{label}</span>
      {!href && <span className="ml-auto rounded-md border px-1.5 font-mono text-[10.5px] text-muted-foreground">Soon</span>}
    </>
  );
  if (!href) {
    return (
      <div aria-disabled className={cn(row, "pointer-events-none text-muted-foreground")}>
        {content}
      </div>
    );
  }
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={row} {...hover}>
      {content}
    </Link>
  );
}

export function Panel({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { title, items } = panelFor(pathname);
  return (
    <div className="flex h-full w-[248px] flex-col gap-0.5 px-2.5 py-3.5" onClick={onNavigate}>
      <h2 className="px-1.5 pb-3 font-heading text-[17px] font-semibold tracking-tight">{title}</h2>
      {items.map((item) => (
        <PanelRow key={item.label} item={item} current={item.href === pathname} />
      ))}
    </div>
  );
}
