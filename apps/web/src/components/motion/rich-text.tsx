"use client";

import "katex/dist/katex.min.css";
import type { ComponentProps } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { ScrollArea } from "@/components/ui/scroll-area";

/** Only links to the web open, in a new tab. Anything else, such as `javascript:`, stays words. */
const safeLink = (href: string | undefined) => (href && /^https:\/\//i.test(href) ? href : undefined);

/**
 * How Kinora's words look: Markdown as Claude writes it (bold, lists, headings, tables, code) and
 * maths in LaTeX (`$…$` and `$$…$$`), in the chat's sizes and the design system's recipes. Anything
 * wider than the chat, such as a table, a code block or a long formula, scrolls sideways in its own
 * box, so nothing is cut off. Raw HTML in the words shows as text, never as markup.
 */
export function RichText({ text }: { text: string }) {
  return (
    <div className="rich-text min-w-0 text-[13px] leading-relaxed">
      <Markdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={COMPONENTS}>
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

const COMPONENTS: Components = {
  p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
  h1: ({ children }) => <h3 className="mt-3 mb-1 text-[14px] font-semibold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-3 mb-1 text-[14px] font-semibold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-2.5 mb-1 text-[13px] font-semibold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-2.5 mb-1 text-[13px] font-semibold first:mt-0">{children}</h4>,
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
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground">{children}</blockquote>,
  hr: () => <hr className="my-3 border-t" />,
  // Inline code is a small chip that wraps; a fenced block is a pane that scrolls sideways.
  code: ({ className, children }) => (className ? <code className={className}>{children}</code> : <code className="code">{children}</code>),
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
