import { Mark } from "@kinemate/design";

/** Kinemate's mark in the theme's colours. */
export function BrandMark({ size }: { size: number }) {
  return (
    <>
      <Mark theme="light" size={size} decorative className="shrink-0 dark:hidden" />
      <Mark theme="dark" size={size} decorative className="hidden shrink-0 dark:block" />
    </>
  );
}

/** The name Kinemate where it stands as a title: in the logo's font. Every other title is in the main font. It is a wide font, so it is drawn a little smaller than the words round it. */
export function BrandName() {
  return <span className="font-display text-[0.88em] font-semibold tracking-[-0.02em]">Kinemate</span>;
}
