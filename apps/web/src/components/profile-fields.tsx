"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { avatarPastels } from "@kinemate/design";
import { DISPLAY_NAME_MAX, type Picture, type Profile } from "@kinemate/schema";
import { Shuffle } from "lucide-react";
import { useId, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { NameField } from "@/components/name-field";
import { PersonAvatar, pictureOf } from "@/components/person-avatar";
import { Swap } from "@/components/reveal";
import { still } from "@/components/still-icon";

const ShuffleIcon = still(Shuffle);
const COLOUR_NAMES = ["Rose", "Peach", "Lemon", "Mint", "Aqua", "Sky", "Lilac", "Pink"];

/** What the fields hold while you choose: the name box as typed, and the face. */
type Draft = { name: string; picture: Picture };

/**
 * Only what you changed from the defaults: an empty box or your user name saves no name, and the
 * face drawn from your user name saves no picture, so files keep following your user name.
 */
function profileOf(user: string, { name, picture }: Draft): Profile {
  const trimmed = name.trim();
  const drawn = pictureOf({ user });
  const ownPicture = picture.seed !== drawn.seed || picture.colour !== drawn.colour;
  return { ...(trimmed && trimmed !== user && { name: trimmed }), ...(ownPicture && { picture }) };
}

/**
 * Your name and face as you choose them, starting from what you saved. The name box starts with
 * your user name. `profile` is what to save.
 */
export function useProfileDraft(user: string, saved: Profile | undefined) {
  const start: Draft = { name: saved?.name ?? user, picture: pictureOf({ user, ...saved }) };
  const [draft, setDraft] = useState(start);
  const profile = profileOf(user, draft);
  const changed = JSON.stringify(profile) !== JSON.stringify(profileOf(user, start));
  return { user, draft, setDraft, profile, changed };
}

export type ProfileDraft = ReturnType<typeof useProfileDraft>;

/** The face, Shuffle, the background colours and the name box. The setup step and Settings both show these. */
export function ProfileFields({ draft: { user, draft, setDraft } }: { draft: ProfileDraft }) {
  const { picture } = draft;
  const colourLabel = useId();
  const setPicture = (next: Partial<Picture>) => setDraft({ ...draft, picture: { ...picture, ...next } });
  return (
    // The face and Shuffle sit beside the fields, centred up and down. On a phone they stack.
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
      <div className="flex shrink-0 flex-col items-center gap-3 sm:px-2">
        <Swap id={`${picture.colour}:${picture.seed}`} scale={0.92}>
          <PersonAvatar person={{ user, picture }} alt="Your picture" className="size-26" />
        </Swap>
        <ActionButton type="button" icon={ShuffleIcon} variant="raised" size="sm" onClick={() => setPicture({ seed: crypto.randomUUID().slice(0, 8) })}>
          Shuffle
        </ActionButton>
      </div>
      <div className="flex w-full min-w-0 flex-col gap-4">
        <NameField
          label="Display name"
          value={draft.name}
          onChange={(name) => setDraft({ ...draft, name })}
          placeholder={user}
          maxLength={DISPLAY_NAME_MAX}
          hint="Saved in the shared workspace files, so teammates see your name and picture."
        />
        <div className="grid gap-1.5">
          <span id={colourLabel} className="text-[13px] font-medium">
            Background
          </span>
          <RadioGroup
            aria-labelledby={colourLabel}
            value={picture.colour}
            onValueChange={(colour) => setPicture({ colour: colour as number })}
            className="track flex w-fit max-w-full flex-wrap gap-1.5 p-1.5"
          >
            {avatarPastels.map((pastel, colour) => (
              <Radio.Root
                key={pastel}
                value={colour}
                aria-label={COLOUR_NAMES[colour]}
                style={{ background: `linear-gradient(135deg, ${pastel}, ${avatarPastels[(colour + 1) % avatarPastels.length]})` }}
                className="focus-ring size-7 cursor-pointer rounded-full border border-foreground/10 outline-offset-2 transition-[outline-color] data-checked:outline-2 data-checked:outline-foreground"
              />
            ))}
          </RadioGroup>
        </div>
      </div>
    </div>
  );
}
