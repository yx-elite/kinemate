"use client";

import "katex/dist/katex.min.css";
import type { ComponentProps, ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RefCode, RefMark } from "./ref-mark";
import { MENTION } from "./refs";

/** Only links to the web open, in a new tab. Anything else, such as `javascript:`, stays words. */
const safeLink = (href: string | undefined) => (href && /^https:\/\//i.test(href) ? href : undefined);

type Node = { type: string; value?: string; children?: Node[]; data?: { hName: string; hProperties: Record<string, string> } };
/** Where a "@1" stays as written: code, maths and a link's own words. */
const AS_WRITTEN = new Set(["code", "inlineCode", "math", "inlineMath", "link"]);

/** Turns each "@1" in the words into a `km-ref` element, which shows as that number's mark. */
function remarkRefs() {
  const walk = (node: Node) => {
    node.children = node.children?.flatMap((child) => {
      if (child.type !== "text") {
        if (!AS_WRITTEN.has(child.type)) walk(child);
        return [child];
      }
      // `split` with a group gives words and numbers by turns.
      return (child.value ?? "").split(MENTION).flatMap((part, at): Node[] => (at % 2 === 1 ? [{ type: "kmRef", data: { hName: "km-ref", hProperties: { n: part } } }] : part ? [{ type: "text", value: part }] : []));
    });
  };
  return walk;
}

/**
 * How Kinora's words look: Markdown as Claude writes it (bold, lists, headings, tables, code) and
 * maths in LaTeX (`$…$` and `$$…$$`), in the chat's sizes and the design system's recipes. A "@1"
 * is the mark of the chat's thing number 1. Anything wider than the chat, such as a table, a code
 * block or a long formula, scrolls sideways in its own box, so nothing is cut off. Raw HTML in the
 * words shows as text, never as markup, and a picture as its words, so nothing is loaded from the internet.
 */
export function RichText({ text }: { text: string }) {
  return (
    <div className="rich-text min-w-0 text-(length:--fs-name) leading-relaxed">
      <Markdown remarkPlugins={[remarkGfm, remarkMath, remarkRefs]} rehypePlugins={[rehypeKatex]} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  );
}

/** A box that scrolls sideways when what is in it is wider than the chat. */
function Wide({ children }: { children: ComponentProps<"div">["children"] }) {
  return (
    <ScrollArea className="my-2">
      {children}
    </ScrollArea>
  );
}

const COMPONENTS: Components & { "km-ref": (props: { n?: string }) => ReactNode } = {
  "km-ref": ({ n }) => <RefMark n={Number(n)} />,
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  h1: ({ children }) => <h3 className="mt-3 mb-1 text-[14px] font-semibold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-3 mb-1 text-[14px] font-semibold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-2.5 mb-1 text-(length:--fs-name) font-semibold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-2.5 mb-1 text-(length:--fs-name) font-semibold first:mt-0">{children}</h4>,
  ul: ({ children }) => <ul className="my-1.5 list-disc pl-5 marker:text-muted-foreground">{children}</ul>,
  ol: ({ children }) => <ol className="my-1.5 list-decimal pl-5 marker:text-muted-foreground">{children}</ol>,
  li: ({ children }) => <li className="my-0.5 pl-0.5">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  a: ({ href, children }) => {
    const safe = safeLink(href);
    return safe ? (
      <a href={safe} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
        {children}
      </a>
    ) : (
      <>{children}</>
    );
  },
  // A picture shows its words: what Kinora writes must never make the page load something by itself.
  img: ({ alt }) => <>{alt}</>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground">{children}</blockquote>,
  hr: () => <hr className="my-3 border-t" />,
  // Inline code is a small chip that wraps; a fenced block is a pane that scrolls sideways.
  code: ({ className, children }) => (className ? <code className={className}>{children}</code> : <RefCode>{children}</RefCode>),
  pre: ({ children }) => (
    <Wide>
      <pre className="pane px-3 py-2 font-mono text-[12px] leading-relaxed">{children}</pre>
    </Wide>
  ),
  table: ({ children }) => (
    <Wide>
      <table className="w-max min-w-full border-collapse text-[12px]">{children}</table>
    </Wide>
  ),
  th: ({ children }) => <th className="border-b px-2 py-1 text-left font-medium text-muted-foreground">{children}</th>,
  td: ({ children }) => <td className="border-b px-2 py-1 align-top">{children}</td>,
  // A formula on its own line (KaTeX's `katex-display`) can be wider than the chat.
  span: (props) => {
    const own = { ...props };
    delete own.node;
    return own.className?.split(" ").includes("katex-display") ? (
      <Wide>
        <span {...own} />
      </Wide>
    ) : (
      <span {...own} />
    );
  },
};
