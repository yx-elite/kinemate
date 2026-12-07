import { siGithub } from "simple-icons";

/** The GitHub mark from Simple Icons, drawn in the text colour. The link around it carries the name. */
export function GithubMark({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="currentColor" className="shrink-0">
      <path d={siGithub.path} />
    </svg>
  );
}
