/** The back of a folder, with its tab, and two blank sheets in it while it has no machine (`blank`). */
export const FolderBack = ({ blank }: { blank: boolean }) => (
  <>
    <svg aria-hidden viewBox="0 0 240 178" preserveAspectRatio="none" className="folder-back">
      <path d="M0 14A14 14 0 0 1 14 0H75.5a14 14 0 0 1 9.6 3.8l7.8 7.4a14 14 0 0 0 9.6 3.8H226a14 14 0 0 1 14 14V178H0Z" />
    </svg>
    {blank && <span aria-hidden className="folder-sheets" />}
  </>
);

/** The folder a new workspace gets on Home, small and on the same ground, with its name on the flap as you type it. */
export const FolderPicture = ({ name }: { name: string }) => (
  <div aria-hidden className="dialog-side grid min-h-[212px] place-items-center">
    <div className="folder w-[148px] [--folder-scale:0.64]">
      <FolderBack blank />
      <div className="folder-front">
        <span className="min-w-0 flex-1 truncate text-left text-xs font-semibold tracking-tight">{name.trim() || "\u00a0"}</span>
      </div>
    </div>
  </div>
);
