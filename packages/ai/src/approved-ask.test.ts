import { ApprovedAsk } from "@kinemate/schema";
import { setLocale } from "@kinemate/words";
import { afterEach, describe, expect, it } from "vitest";
import { approvedQuestion } from "./approved-ask.ts";

const STOPPER = { do: "move", name: "Stopper 1", turns: false, to: 25 } as const;
const why = "The pallet is light.";

/** The question for `step` with `changes`, as the tool box's file holds them. */
const asks = (step: unknown, changes: unknown[]) => approvedQuestion(ApprovedAsk.parse({ step, changes, why }));

describe("the question to change an approved step", () => {
  afterEach(() => setLocale("en"));

  it("names the step as the timeline does, and says each change from what to what", () => {
    expect(asks(STOPPER, [{ what: "time", from: 1, to: 0.3 }])).toBe('Kinora asks to change a step you approved, "Stopper 1 to 25 mm": time 1 s → 0.3 s. The pallet is light.');
    expect(
      asks(STOPPER, [
        { what: "to", from: 25, to: 30 },
        { what: "profile", from: null, to: { speedUp: 0.3, slowDown: 0.2 } },
        { what: "travel", from: 25, to: 30 },
        { what: "axis", from: [0, 1, 0], to: [0, 0, 1] },
      ]),
    ).toContain(": move to 25 mm → 30 mm, profile smooth → custom (30% accelerating, 20% decelerating), its group's travel 25 mm → 30 mm, its group's axis (0, 1, 0) → (0, 0, 1). ");
    expect(asks({ do: "move", name: "Arm", turns: true, to: 90 }, [{ what: "to", from: 90, to: 45 }])).toContain('"Arm to 90°": move to 90° → 45°.');
  });

  it("says how soft the corners of your own profile get", () => {
    const own = { speedUp: 0.3, slowDown: 0.2 };
    expect(asks(STOPPER, [{ what: "profile", from: own, to: { ...own, soft: 0.5 } }])).toContain(": profile custom (30% accelerating, 20% decelerating) → custom (30% accelerating, 20% decelerating, 50% S-curve). ");
  });

  it("says what a belt's run and a carried thing's pass would do, and that a step would go", () => {
    expect(asks({ do: "run", name: "Top belt" }, [{ what: "to", from: null, to: "Station 1" }])).toContain('"Top belt runs": go to nothing → Station 1.');
    expect(asks({ do: "pass", name: "Pallet 1", to: "ground", onto: false, at: "Station 1" }, [{ what: "to", from: "ground", to: "Lift" }])).toContain('"Pallet 1 is set down at Station 1": who holds it the ground → Lift.');
    expect(asks({ do: "pass", name: "Carton 1", to: "Pallet 1", onto: true }, [])).toContain('"Carton 1 goes onto Pallet 1": remove it.');
    expect(asks({ do: "pass", name: "Pallet 1", to: "away", onto: false }, [])).toBe('Kinora asks to change a step you approved, "Pallet 1 leaves": remove it. The pallet is light.');
  });

  it("is in the person's language, with the machine's names and Kinora's reason as they are", () => {
    setLocale("en-XA");
    const said = asks(STOPPER, [{ what: "time", from: 1, to: 0.3 }]);
    expect(said).toContain("Stopper 1");
    expect(said).toContain(why);
    expect(said).not.toContain("asks to change a step");
  });
});
