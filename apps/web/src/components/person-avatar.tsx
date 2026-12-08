"use client";

import { createAvatar } from "@dicebear/core";
import * as notionists from "@dicebear/notionists";
import { avatarPastels } from "@kinemate/design";
import { type Person, type Picture, shownName } from "@kinemate/schema";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

const pastels = avatarPastels.map((colour) => colour.slice(1));

/** The same number for the same name on every computer and every visit. */
function hash(text: string) {
  let sum = 0;
  for (const char of text) sum = (Math.imul(sum, 31) + char.codePointAt(0)!) >>> 0;
  return sum;
}

/** Someone's face: the one they chose, else one drawn from their user name. */
export function pictureOf(person: Pick<Person, "user" | "picture">): Picture {
  return person.picture ?? { seed: person.user, colour: hash(person.user) % pastels.length };
}

/** Draws a face here, never fetched. Changing the style is this one edit. */
function draw({ seed, colour }: Picture) {
  return createAvatar(notionists, {
    seed,
    // Two neighbouring pastels, so each person's background is soft and their own.
    backgroundColor: [pastels[colour], pastels[(colour + 1) % pastels.length]],
    backgroundType: ["gradientLinear"],
    backgroundRotation: [135],
  }).toDataUri();
}

const drawn = new Map<string, string>();

function drawOnce(picture: Picture) {
  const key = `${picture.colour}:${picture.seed}`;
  let uri = drawn.get(key);
  if (!uri) drawn.set(key, (uri = draw(picture)));
  return uri;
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
      {person && <AvatarImage src={drawOnce(pictureOf(person))} alt={alt} />}
      <AvatarFallback className="text-[10px] font-medium">{person ? initials(shownName(person)) : "?"}</AvatarFallback>
    </Avatar>
  );
}
