import { LookPicture, Picture } from "../../shared/look/picture.tsx";

/** The picture of a look, by its name in the media folder. The ray traced one, in its hall, is the same in light and dark. */
export function LookOf({ id, ...rest }: { id: string } & Omit<Parameters<typeof Picture>[0], "name">) {
  const One = id.endsWith("rays") ? Picture : LookPicture;
  return <One name={`look/${id}`} sizes="100vw" {...rest} />;
}
