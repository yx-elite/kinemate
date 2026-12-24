"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { avatarPastels } from "@kinemate/design";
import { DISPLAY_NAME_MAX, type Picture, type Profile } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Shuffle } from "lucide-react";
import { useId, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { NameField } from "@/components/name-field";
import { PersonAvatar, pictureOf } from "@/components/person-avatar";
import { Swap } from "@/components/reveal";
import { still } from "@/components/still-icon";

const ShuffleIcon = still(Shuffle);
/** The names of `avatarPastels`, in their order. */
const COLOURS = ["rose", "peach", "lemon", "mint", "aqua", "sky", "lilac", "pink"] as const;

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

/** Another face. */
const newSeed = () => crypto.randomUUID().slice(0, 8);

/** The face alone, for a page with room for one thing: click it for another one, in the next colour. */
export function FaceButton({ draft: { user, draft, setDraft } }: { draft: ProfileDraft }) {
  const { seed, colour } = draft.picture;
  return (
    <button type="button" aria-label={t("shell.face.another")} onClick={() => setDraft({ ...draft, picture: { seed: newSeed(), colour: (colour + 1) % avatarPastels.length } })} className="focus-ring relative block cursor-pointer rounded-full outline-offset-4">
      <Swap id={`${colour}:${seed}`} scale={0.92}>
        <PersonAvatar person={{ user, picture: draft.picture }} alt={t("shell.face.yours")} className="size-28" />
      </Swap>
      <span aria-hidden className="knob absolute right-0 bottom-0 grid size-8 place-items-center rounded-full text-(--km-carbon)">
        <Shuffle size={14} />
      </span>
    </button>
  );
}

/** The face, Shuffle, the background colours and the name box, for Settings. */
export function ProfileFields({ draft: { user, draft, setDraft } }: { draft: ProfileDraft }) {
  const { picture } = draft;
  const colourLabel = useId();
  const setPicture = (next: Partial<Picture>) => setDraft({ ...draft, picture: { ...picture, ...next } });
  return (
    // The face and Shuffle sit beside the fields, centred up and down. On a phone they stack.
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
      <div className="flex shrink-0 flex-col items-center gap-3 sm:px-2">
        <Swap id={`${picture.colour}:${picture.seed}`} scale={0.92}>
          <PersonAvatar person={{ user, picture }} alt={t("shell.face.yours")} className="size-26" />
        </Swap>
        <ActionButton type="button" icon={ShuffleIcon} variant="raised" size="sm" onClick={() => setPicture({ seed: newSeed() })}>
          {t("shell.face.shuffle")}
        </ActionButton>
      </div>
      <div className="flex w-full min-w-0 flex-col gap-4">
        <NameField
          label={t("shell.face.name")}
          value={draft.name}
          onChange={(name) => setDraft({ ...draft, name })}
          placeholder={user}
          maxLength={DISPLAY_NAME_MAX}
          hint={t("shell.face.nameHint")}
        />
        <div className="grid gap-1.5">
          <span id={colourLabel} className="text-[13px] font-medium">
            {t("shell.face.background")}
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
                aria-label={t(`shell.face.colours.${COLOURS[colour]}`)}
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
