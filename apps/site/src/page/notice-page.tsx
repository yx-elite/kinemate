import { Notice } from "../sections/notice/notice.tsx";
import type { NoticeWords } from "../sections/notice/notices.ts";
import { inLanguage, type Place } from "../shared/language/language.ts";
import { describe } from "./metadata.ts";
import { SidePage } from "./side-page.tsx";

/** A page with one notice on it, and what its head says. */
export const NoticePage = ({ of, ...place }: Place & { of: NoticeWords }) => (
  <SidePage {...place}>
    <Notice of={inLanguage(place.language, of)} />
  </SidePage>
);
export function describeNotice(of: NoticeWords, place: Pick<Place, "language"> & Partial<Place>) {
  const { title, about } = inLanguage(place.language, of);
  return describe({ title: `${title} | Kinemate`, about, ...place, lists: false });
}
