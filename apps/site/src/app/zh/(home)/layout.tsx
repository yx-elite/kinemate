// The same pages in Chinese.
import { Document } from "../../../page/document.tsx";

/** The first title needs both at once (page/fonts/titles.css). */
const TITLES = [new URL("../../../page/fonts/unbounded-titles.woff2", import.meta.url).href, new URL("../../../page/fonts/noto-titles.woff2", import.meta.url).href];

export default function HomeLayout({ children }: LayoutProps<"/zh">) {
  return (
    <Document language="zh" fonts={TITLES}>
      {children}
    </Document>
  );
}
