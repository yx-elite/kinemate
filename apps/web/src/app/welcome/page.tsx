import type { Metadata } from "next";
import { Welcome } from "@/components/provider/welcome";

export const metadata: Metadata = { title: "Welcome · Kinemate" };

/** The first page you see. It sits outside the app frame, full screen. */
export default function WelcomePage() {
  return <Welcome />;
}
