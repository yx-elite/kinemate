import { describeNotice, NoticePage } from "../../../../page/notice-page.tsx";
import { GUIDES } from "../../../../sections/notice/notices.ts";

const PLACE = { language: "zh", path: "/docs/" } as const;
export const metadata = describeNotice(GUIDES, PLACE);

export default function GuidesPage() {
  return <NoticePage of={GUIDES} {...PLACE} />;
}
