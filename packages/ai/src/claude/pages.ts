export type Source = { title: string; url: string };
/** What the web took: how many searches, how long she waited for them and the pages, and how much text came back. */
export type Searched = { searches: number; seconds: number; letters: number };

/** Searches in one run. She decides if she needs any, and has to use each answer well. */
export const MOST_SEARCHES = 3;

/** The web in one run: how often it was asked, what came back, and which pages she may open. */
export class Pages {
  readonly searched: Searched = { searches: 0, seconds: 0, letters: 0 };
  private readonly known = new Set<string>();
  private readonly open = new Map<string, number>();
  /** Her calls of the web, and whether each was a search: a page she reads can't name others to open. */
  private readonly own = new Map<string, boolean>();

  /** Why she can't have it, or nothing. Only a page that a search gave back may be opened. */
  refuse(tool: string, input: Record<string, unknown>): string | null {
    if (tool !== "WebSearch") return this.known.has(String(input.url)) ? null : "Only pages that one of your searches gave back can be opened.";
    if (this.searched.searches >= MOST_SEARCHES) return `You had ${MOST_SEARCHES} searches, and that is the most in one step. Go on with what you know, and say in the notes what is a guess.`;
    this.searched.searches++;
    return null;
  }

  began(id: string, search: boolean) {
    this.open.set(id, performance.now());
    this.own.set(id, search);
  }

  ended(id: string): boolean {
    const from = this.open.get(id);
    if (from === undefined) return false;
    this.open.delete(id);
    this.searched.seconds += (performance.now() - from) / 1000;
    return true;
  }

  read(id: string, content: unknown): Source[] {
    if (!this.own.has(id)) return [];
    const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((part: { text?: string }) => part.text ?? "").join("\n") : "";
    this.searched.letters += text.length;
    const found = this.own.get(id) ? sourcesIn(text) : [];
    for (const { url } of found) this.known.add(url);
    return found;
  }
}

/** The pages a web search gave back: Claude Code lists them as JSON in its answer. */
function sourcesIn(text: string): Source[] {
  const list = /Links: (\[[\s\S]*?\])\s*(?:\n|$)/.exec(text)?.[1];
  try {
    return list ? (JSON.parse(list) as Source[]).filter(({ url, title }) => /^https?:\/\//.test(url) && title) : [];
  } catch {
    return [];
  }
}
