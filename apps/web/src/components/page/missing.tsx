import { t } from "@kinemate/words";
import { Frame } from "@/components/app-shell/frame";
import { MissingCard } from "./missing-card";

/** The whole page shown when there is nothing to open, such as a module that is gone. */
export function Missing({ title, message, newer }: { title: string; message: string; newer?: boolean }) {
  return (
    <Frame panel={null} title={t("workspace.missing.title")}>
      <MissingCard title={title} message={message} newer={newer} />
    </Frame>
  );
}

/** An address with no page, such as one with a typo. */
export const NoPage = () => <Missing title={t("workspace.missing.noPage")} message={t("workspace.missing.noPageAbout")} />;
