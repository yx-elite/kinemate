import { describeHome, HomePage } from "../../../page/home-page.tsx";

export const metadata = describeHome("en");

export default function Home() {
  return <HomePage language="en" />;
}
