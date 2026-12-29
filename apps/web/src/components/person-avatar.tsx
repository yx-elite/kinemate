"use client";

import { avatarPastels } from "@kinemate/design";
import { type Person, type Picture, shownName } from "@kinemate/schema";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { hash } from "@/lib/hash";

/** Someone's face: the one they chose, else one drawn from their user name. */
export function pictureOf(person: Pick<Person, "user" | "picture">): Picture {
  return person.picture ?? { seed: person.user, colour: hash(person.user) % avatarPastels.length };
}

/** Where the helper draws this face as an immutable SVG, keeping `@dicebear/notionists` off the client. */
export function avatarHref({ seed, colour }: Picture): string {
  const safe = ((colour % avatarPastels.length) + avatarPastels.length) % avatarPastels.length;
  return `/api/avatar?seed=${encodeURIComponent(seed)}&colour=${safe}`;
}

/** "Muhammad Hafiz" gives "MH", "ali" gives "A". */
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

/** Someone's round face. `person` is null when nobody can tell who it is. `alt` names the face when no name stands beside it. */
export function PersonAvatar({ person, alt = "", className }: { person: Pick<Person, "user" | "name" | "picture"> | null; alt?: string; className?: string }) {
  return (
    <Avatar className={className}>
      {person && <AvatarImage src={avatarHref(pictureOf(person))} alt={alt} />}
      <AvatarFallback className="text-[10px] font-medium">{person ? initials(shownName(person)) : "?"}</AvatarFallback>
    </Avatar>
  );
}
