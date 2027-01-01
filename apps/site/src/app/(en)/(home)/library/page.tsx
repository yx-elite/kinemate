import { describeLibrary, LibraryPage } from "../../../../page/library-page.tsx";

export const metadata = describeLibrary("en");

export default function Library() {
  return <LibraryPage language="en" />;
}
