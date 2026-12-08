import { z } from "zod";

/** A drawn face: the seed picks the face, and `colour` picks the first of two neighbouring pastels. */
export const Picture = z.object({ seed: z.string().min(1).max(64), colour: z.int().min(0).max(7) });
export type Picture = z.infer<typeof Picture>;

/** The longest display name. */
export const DISPLAY_NAME_MAX = 60;

/**
 * Who did something: the user name and the computer name, which alone decide who it is. `name` and
 * `picture` are how they chose to be shown. Files from before they existed leave them out.
 */
export const Person = z.object({
  user: z.string().min(1),
  computer: z.string().min(1),
  name: z.string().trim().min(1).max(DISPLAY_NAME_MAX).optional(),
  picture: Picture.optional(),
});
export type Person = z.infer<typeof Person>;

/** How you chose to be shown, saved in your settings and copied into every file that names you. */
export const Profile = Person.pick({ name: true, picture: true });
export type Profile = z.infer<typeof Profile>;

/** The name to show for someone: their display name, else their user name. */
export const shownName = (person: Pick<Person, "user" | "name">) => person.name ?? person.user;
