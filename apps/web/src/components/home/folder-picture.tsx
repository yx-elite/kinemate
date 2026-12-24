/** The back of a folder, with its tab. */
export const FolderBack = () => (
  <svg aria-hidden viewBox="0 0 240 178" preserveAspectRatio="none" className="folder-back">
    <path d="M0 16A16 16 0 0 1 16 0H74a16 16 0 0 1 11 4.5l7 6.5a16 16 0 0 0 11 4H224a16 16 0 0 1 16 16V178H0Z" />
  </svg>
);

/** The folder a new workspace gets on Home, small and on the same ground, with its name on the flap as you type it. */
export const FolderPicture = ({ name }: { name: string }) => (
  <div aria-hidden className="dialog-side grid min-h-[212px] place-items-center">
    <div className="folder w-[148px] [--folder-scale:0.64]">
      <FolderBack />
      <span className="folder-paper">
        <span className="studio aspect-[16/10]" />
      </span>
      <div className="folder-front">
        <span className="min-w-0 flex-1 truncate text-left text-xs font-semibold tracking-tight">{name.trim() || "\u00a0"}</span>
      </div>
    </div>
  </div>
);
