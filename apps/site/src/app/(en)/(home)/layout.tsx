// The home page and the pages beside it, in English. The docs get a group and a layout of their own, so no style goes from one to the other.
import { Document } from "../../../page/document.tsx";

export default function HomeLayout({ children }: LayoutProps<"/">) {
  return <Document language="en">{children}</Document>;
}
