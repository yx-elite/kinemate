import { describeNotice, NoticePage } from "../../../../../page/notice-page.tsx";
import { MATERIALS } from "../../../../../sections/notice/notices.ts";

const PLACE = { language: "zh", path: "/library/materials/" } as const;
export const metadata = describeNotice(MATERIALS, PLACE);

export default function MaterialsPage() {
  return <NoticePage of={MATERIALS} {...PLACE} />;
}
