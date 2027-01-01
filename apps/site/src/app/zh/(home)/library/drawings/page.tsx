import { describeNotice, NoticePage } from "../../../../../page/notice-page.tsx";
import { DRAWINGS } from "../../../../../sections/notice/notices.ts";

const PLACE = { language: "zh", path: "/library/drawings/" } as const;
export const metadata = describeNotice(DRAWINGS, PLACE);

export default function DrawingsPage() {
  return <NoticePage of={DRAWINGS} {...PLACE} />;
}
