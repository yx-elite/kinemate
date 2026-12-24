import { t } from "@kinemate/words";
import { currentPerson, currentProfile } from "@kinemate/workspace";
import type { Metadata } from "next";
import { Welcome } from "@/components/welcome/welcome";

export const generateMetadata = (): Metadata => ({ title: t("welcome.title") });

/** The first page you see. It sits outside the app frame, full screen. */
export default async function WelcomePage() {
  return <Welcome user={currentPerson().user} profile={await currentProfile()} />;
}
