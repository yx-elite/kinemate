import { type AskedKinora, AskedNews, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { useEffect, useState } from "react";
import { z } from "zod";
import { useAgentChoice } from "@/components/motion/agent-choice";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

/** How long the page waits before it asks again after the helper didn't answer. */
const RETRY_MS = 2000;

const same = (a: UpdateQuestion, b: UpdateQuestion) => JSON.stringify(a) === JSON.stringify(b);

/** A question you just sent, until the helper's news holds it, or why it couldn't be asked. */
type Sent = { question: UpdateQuestion; startedAt: string; failed?: string };

/** What Kinora was asked about the update to `to` and what she said, and the ways to ask her and to stop her. A reload keeps it all. With no `to` there is nothing to ask: the page only looks. */
export function useAsks(workspaceId: string, moduleId: string, to: string | null, answers: UpdateAnswers) {
  const [choice] = useAgentChoice();
  const [asked, setAsked] = useState<AskedKinora[]>([]);
  const [sent, setSent] = useState<Sent>();
  const [again, setAgain] = useState(0);
  const route = moduleApi(workspaceId, moduleId, `revisions/${to}/update/ask`);
  // Another window of yours may have asked her meanwhile.
  useEffect(() => {
    const look = () => setAgain((was) => was + 1);
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, []);
  // Only while she works on one is there news to wait for.
  useEffect(() => {
    if (!to) return;
    const stop = new AbortController();
    void (async () => {
      let after: number | undefined;
      while (!stop.signal.aborted) {
        const found = await api.get(`${route}${after === undefined ? "" : `?wait=1&after=${after}`}`, AskedNews, stop.signal).catch(() => undefined);
        if (stop.signal.aborted) return;
        if (!found) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
          continue;
        }
        after = found.news;
        setAsked(found.asked);
        if (!found.asked.some(({ reply }) => !reply)) return;
      }
    })();
    return () => stop.abort();
  }, [route, to, again]);

  const working = sent && !sent.failed ? sent : asked.find(({ reply }) => !reply);
  return {
    /** What there is to show for a question as it is now. A reply to it from before another answer changed it doesn't count. */
    about(question: UpdateQuestion): AskedKinora | Sent | undefined {
      if (sent && same(sent.question, question)) return sent;
      return asked.find((one) => same(one.question, question));
    },
    /** Whether she works on another question than this one: she takes one at a time. */
    elsewhere: (question: UpdateQuestion) => working !== undefined && working.question.id !== question.id,
    async ask(question: UpdateQuestion) {
      const mine: Sent = { question, startedAt: new Date().toISOString() };
      setSent(mine);
      try {
        await api.post(route, z.unknown(), { window: windowId(), question: question.id, answers, ...choice });
        const news = await api.get(route, AskedNews).catch(() => undefined);
        if (news) setAsked(news.asked);
        setSent(undefined);
        setAgain((was) => was + 1);
      } catch (error) {
        // She may have started, with only the answer lost on its way: then the news says so.
        const news = await api.get(route, AskedNews).catch(() => undefined);
        if (news?.asked.some((one) => !one.reply && same(one.question, question))) {
          setAsked(news.asked);
          setSent(undefined);
          return setAgain((was) => was + 1);
        }
        setSent({ ...mine, failed: (error as Error).message });
      }
    },
    /** Stops her on a question. */
    stop: (question: UpdateQuestion) => void api.delete(route, { window: windowId(), question: question.id }).catch(() => undefined),
  };
}
