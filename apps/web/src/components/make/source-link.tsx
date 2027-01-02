import { t } from "@kinemate/words";
import { ExternalLink } from "lucide-react";

/** The web page a number comes from, as a small link beside it. Nothing when it comes from no page. */
export function SourceLink({ url }: { url: string | undefined }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" aria-label={t("make.plan.source", { site: siteOf(url) })} data-says={t("make.plan.source", { site: siteOf(url) })} className="focus-ring relative shrink-0 text-muted-foreground hover:text-foreground">
      <ExternalLink size={12} />
    </a>
  );
}

const siteOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
