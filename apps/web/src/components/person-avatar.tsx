"use client";

import { createAvatar } from "@dicebear/core";
import * as notionists from "@dicebear/notionists";
import { avatarPastels } from "@kinemate/design";
import type { Person } from "@kinemate/schema";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

const pastels = avatarPastels.map((colour) => colour.slice(1));

/** The same number for the same name on every computer and every visit. */
function hash(text: string) {
  let sum = 0;
  for (const char of text) sum = (Math.imul(sum, 31) + char.codePointAt(0)!) >>> 0;
  return sum;
}

/** The picture for someone with no photo, drawn here from their user name and never fetched. Changing the style is this one edit. */
function defaultPicture(seed: string) {
  const first = hash(seed) % pastels.length;
  return createAvatar(notionists, {
    seed,
    // Two neighbouring pastels, so each person's background is soft and their own.
    backgroundColor: [pastels[first], pastels[(first + 1) % pastels.length]],
    backgroundType: ["gradientLinear"],
    backgroundRotation: [135],
  }).toDataUri();
}

const pictures = new Map<string, string>();

function pictureOf(seed: string) {
  let picture = pictures.get(seed);
  if (!picture) pictures.set(seed, (picture = defaultPicture(seed)));
  return picture;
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
export function PersonAvatar({ person, alt = "", className }: { person: Person | null; alt?: string; className?: string }) {
  return (
    <Avatar className={className}>
      {person && <AvatarImage src={pictureOf(person.user)} alt={alt} />}
      <AvatarFallback className="text-[10px] font-medium">{person ? initials(person.user) : "?"}</AvatarFallback>
    </Avatar>
  );
}
