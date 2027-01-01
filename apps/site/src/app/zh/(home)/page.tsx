import { describeHome, HomePage } from "../../../page/home-page.tsx";

export const metadata = describeHome("zh");

export default function Home() {
  return <HomePage language="zh" />;
}
