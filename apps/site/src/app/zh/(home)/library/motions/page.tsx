import { describeNotice, NoticePage } from "../../../../../page/notice-page.tsx";
import { MOTIONS } from "../../../../../sections/notice/notices.ts";

const PLACE = { language: "zh", path: "/library/motions/" } as const;
export const metadata = describeNotice(MOTIONS, PLACE);

export default function MotionsPage() {
  return <NoticePage of={MOTIONS} {...PLACE} />;
}
