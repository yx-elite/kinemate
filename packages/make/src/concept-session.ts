import type { Making, MakingTool, Picture } from "@kinemate/ai";
import { Concept, ConceptIdea, type MakeNeed, MakeNeed as Need, type MakeState, type RunEffort } from "@kinemate/schema";
import { z } from "zod";
import { changeIdea, checkNeeds, followed, type IdeaChange, ideaSoFar, ideaWords, lookOverIdea, type Mechanism, measuredOf, mechanismOf, needFaults, needWords, NO_IDEA } from "./concept/index.ts";
import { Conversation } from "./conversation.ts";
import { stepWords } from "./kinora/words.ts";
import { joined } from "./plan-change.ts";
import { readAs } from "./read-plan.ts";
import type { Problem } from "./resolve.ts";
import { withKnownSources } from "./sources.ts";
import { listed } from "./told.ts";

/** How often Kinora may hand in one idea before it stays as it is. */
const MOST = 4;
const NO_CONCEPT: Concept = { name: "", needs: [], ideas: [], only: null };

/** One call of `draw_idea`. */
type Drawn = Partial<Omit<ConceptIdea, "id">> & { id?: string; machine?: string; needs?: MakeNeed[]; only?: string; remove?: string[] };

const { id: _, ...IDEA } = ConceptIdea.shape;
const SHAPE: z.ZodRawShape = {
  machine: z.string().min(1).max(40).optional().describe('Once: what the machine is called, such as "Bottle filler".'),
  needs: z.array(Need).max(10).optional().describe("5 to 8 lines of what the machine must do. Later only the new or changed ones."),
  id: ConceptIdea.shape.id.optional().describe('The idea, such as "swing". Left out when you only change needs, or say `only`.'),
  ...Object.fromEntries(Object.entries(IDEA).map(([key, shape]) => [key, shape.optional()])),
  only: Concept.shape.only.unwrap().optional().describe("With one idea: why no other good way is worth showing."),
  remove: z.array(z.string()).max(20).optional().describe("What to take away: the id of a whole idea, or ids and names of entries of this one."),
};

/** The first step of a machine: how it works. One or two ideas as data, which the page draws and moves, and what the engineer asked for. */
export abstract class ConceptSession extends Conversation<MakeState> {
  /** The concept as Kinemate took it in last. The page is a little ahead of it while she writes. */
  protected agreed: Concept | null = null;
  /** As she knows it, so she hears what the engineer changed by hand since. */
  private known = "";

  /** Another value for what the machine must do. The engineer said it now, and each idea goes along as far as it can. */
  setNeed = (id: string, value: string | number) => {
    if (this.state.running || !this.agreed) return;
    const { needs, ideas } = this.agreed;
    const was = needs.find((need) => need.id === id);
    if (!was) return;
    this.agree({ ...this.agreed, needs: needs.map((need) => (need.id === id ? { ...need, value, from: "said" as const } : need)), ideas: typeof value === "number" ? ideas.map((idea) => followed(idea, needs, was, value)) : ideas });
  };

  /** Other sizes for an idea. What can't be drawn with them stays as it was. */
  setIdea = (id: string, sizes: Record<string, number>) => {
    if (this.state.running || !this.agreed) return;
    this.agree({ ...this.agreed, ideas: this.agreed.ideas.map((idea) => (idea.id === id && mechanismOf(idea, sizes).mechanism ? { ...idea, sizes: idea.sizes.map((size) => ({ ...size, value: sizes[size.name] ?? size.value })) } : idea)) });
  };

  protected agree(concept: Concept | null) {
    this.agreed = concept;
    this.change({ concept });
  }

  /** The page draws each line of a sketch from the moment it is written. */
  protected sketching(value: Record<string, unknown>) {
    const sent = value as Drawn;
    const was = this.agreed ?? NO_CONCEPT;
    const needs = joined(was.needs, (sent.needs ?? []).filter((need) => Need.safeParse(need).success)) as MakeNeed[];
    const drawn = sent.id ? ideaSoFar(changeIdea(was.ideas.find(({ id }) => id === sent.id) ?? NO_IDEA(sent.id), sent as IdeaChange)) : null;
    const ideas = drawn ? (joined(was.ideas, [drawn.idea]) as ConceptIdea[]).slice(0, 2) : was.ideas;
    this.change({ concept: { ...was, name: typeof sent.machine === "string" ? sent.machine.slice(0, 40) : was.name, needs, ideas } });
  }

  /** The next turn of the talk about how the machine works. */
  protected async conceptRun(words: string, pictures: Picture[], effort: RunEffort): Promise<Making> {
    const tries = new Map<string, number>();
    // An idea that can't be read yet stays here, so mending it takes only what is wrong.
    const drafts = new Map(this.agreed?.ideas.map((idea) => [idea.id, idea]));
    const draw: MakingTool = {
      name: "draw_idea",
      about: "Draws an idea, or changes one that is there. It holds only what is new or different: each list only its new and changed entries; a cycle comes whole. Kinemate draws it at once before the engineer, moves it, and says what it found.",
      shape: SHAPE,
      run: async (input) => {
        const answer = this.takeIdea(input as Drawn, drafts, tries);
        // What was refused leaves the page again.
        if (this.state.concept !== this.agreed) this.change({ concept: this.agreed });
        return answer;
      },
    };
    const line = this.saysNext(() => "Decide only this, in a few lines. Then draw it with draw_idea: a slider changes every number later.");
    const now = this.known !== JSON.stringify(this.agreed) && this.agreed ? `The concept as it stands now, with what the engineer changed by hand:\n${needWords(this.agreed.needs)}\n${this.agreed.ideas.map((idea) => (this.state.session ? `Idea "${idea.id}": ${[...idea.sizes.map(({ name, value }) => `${name} ${value}`), ...idea.bodies.flatMap(({ id, kind, kg }) => (kind === "product" && kg !== undefined ? [`${id} ${kg} kg`] : []))].join(", ")}` : `Idea: ${JSON.stringify(idea)}`)).join("\n")}\n\n` : "";
    const ended = await this.turn("concept", { instructions: stepWords("concept"), message: now + words, pictures, tools: [draw, line], effort }, () => [...tries.values()].reduce((sum, n) => sum + n, 0));
    this.known = JSON.stringify(this.agreed);
    return ended;
  }

  private takeIdea(sent: Drawn, drafts: Map<string, ConceptIdea>, tries: Map<string, number>): { text: string; failed?: boolean } {
    this.working(null);
    const was = this.agreed ?? NO_CONCEPT;
    const gone = new Set((sent.remove ?? []).filter((id) => id !== sent.id && drafts.has(id)));
    for (const id of gone) drafts.delete(id);
    const needs = readAs(z.array(Need).max(10), joined(was.needs.filter(({ id }) => !sent.remove?.includes(id)), sent.needs ?? []));
    const said: Concept = { name: sent.machine?.slice(0, 40) ?? was.name, needs: needs.data ?? was.needs, ideas: was.ideas.filter(({ id }) => !gone.has(id)), only: sent.only?.slice(0, 200) ?? (sent.id && !was.ideas.some(({ id }) => id === sent.id) ? null : was.only) };
    const wrongNeeds: Problem[] = needs.data ? [] : needs.faults.map(({ about, text }) => ({ about: `needs ${about}`, text }));
    if (!sent.id) {
      this.agree(said);
      return wrongNeeds.length > 0 ? { text: `These lines can't be read:\n${listed(wrongNeeds)}`, failed: true } : { text: "Taken in." };
    }
    if (!drafts.has(sent.id) && drafts.size >= 2) return { text: "There are two ideas already. Put the id of the one that goes in `remove`.", failed: true };
    const { id, machine: _machine, needs: _needs, only: _only, ...change } = sent;
    const draft = changeIdea(drafts.get(id) ?? NO_IDEA(id), { id, ...change });
    drafts.set(id, draft);
    const handed = (tries.get(id) ?? 0) + 1;
    tries.set(id, handed);
    const { idea, mechanism, play, faults } = lookOverIdea(draft);
    if (!idea || !mechanism || !play) {
      // What can be drawn of it stays before the engineer.
      const some = ideaSoFar(draft);
      this.agree(some ? { ...said, ideas: joined(said.ideas, [some.idea]) as ConceptIdea[] } : said);
      return { text: `It can't all be drawn yet:\n${listed([...wrongNeeds, ...faults])}\n\nThe rest is kept. Mend only these with draw_idea.`, failed: true };
    }
    const shown = { ...idea, sizes: withKnownSources(idea.sizes, this.state.sources) };
    drafts.set(id, shown);
    const best = (one: ConceptIdea): ConceptIdea => (idea.best && one.id !== id ? { ...one, best: false } : one);
    this.agree({ ...said, ideas: (joined(said.ideas, [shown]) as ConceptIdea[]).map(best) });
    const open = needFaults(checkNeeds(said.needs, measuredOf(mechanism, play)));
    const wrong = [...wrongNeeds, ...faults, ...open];
    const close = said.ideas.some((one) => one.id !== id) || said.only ? "End your turn with one or two sentences." : "Is there a second good way that works differently? Draw it. If not, say why in `only`.";
    return {
      text: [
        "Drawn.",
        ideaWords(mechanism as Mechanism, play),
        wrong.length > 0 && `Found by the programs:\n${listed(wrong)}`,
        wrong.length === 0 ? `Nothing is in the way. ${close}` : handed >= MOST ? `Leave this idea as it is: the engineer sees what is left. ${close}` : "Mend it with draw_idea, only with what changes.",
      ]
        .filter(Boolean)
        .join("\n\n"),
      failed: wrong.length > 0 && handed < MOST,
    };
  }
}
