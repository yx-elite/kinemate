import { describeLibrary, LibraryPage } from "../../../../page/library-page.tsx";

export const metadata = describeLibrary("zh");

export default function Library() {
  return <LibraryPage language="zh" />;
}
