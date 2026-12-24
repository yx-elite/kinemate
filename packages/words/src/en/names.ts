/** Why a name or a note someone typed can't be used. A name also names a folder or a file, on macOS and Windows. */
export const names = {
  empty: "Type a name.",
  tooLong: "A name can have at most {{most}} characters.",
  characters: `A name can't use these characters: < > : " / \\ | ? *`,
  control: "A name can't use control characters.",
  startsWithDot: "A name can't start with a dot.",
  endsWithDot: "A name can't end with a dot. Windows doesn't allow it.",
  keptByWindows: 'Windows keeps the name "{{name}}" for itself. Choose another name.',
  needsLetter: "A module name needs at least one letter or number.",
  // A note is one line someone writes beside a saved version, such as "Before the gripper change".
  noteEmpty: "A note can't be empty.",
  noteTooLong: "A note is at most {{most}} characters.",
  noteOneLine: "A note is one line.",
} as const;
