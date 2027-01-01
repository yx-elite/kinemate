import { Document } from "../page/document.tsx";
import { describeNotice } from "../page/notice-page.tsx";
import { SidePage } from "../page/side-page.tsx";
import { AlsoIn, Notice } from "../sections/notice/notice.tsx";
import { NOT_FOUND } from "../sections/notice/notices.ts";
import { inLanguage } from "../shared/language/language.ts";

export const metadata = describeNotice(NOT_FOUND, { language: "en" });

/** One page for every address that leads nowhere, so it speaks both languages. */
export default function NotFound() {
  return (
    <Document language="en">
      <SidePage language="en" path="/" line={false}>
        <Notice of={inLanguage("en", NOT_FOUND)}>
          <AlsoIn language="zh" of={NOT_FOUND} />
        </Notice>
      </SidePage>
    </Document>
  );
}
