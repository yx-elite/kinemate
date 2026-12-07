import { Upload } from "lucide-react";
import { SectionCard } from "@/components/section-card";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";

const OVERVIEW_SECTIONS = [
  {
    title: "Source files",
    tag: "Part 4",
    button: (
      <>
        <Upload />
        Import STEP
      </>
    ),
    empty: "No STEP file yet. Each import becomes a revision here, such as rev01 model.step.",
  },
  {
    title: "Versions",
    tag: "Part 5",
    button: "Save version",
    empty: "No saved versions yet. A version keeps the model and its motion as they are, such as v001.",
  },
];

/** The module's Overview: its STEP files and its saved versions. Both stay empty until Parts 4 and 5. */
export function ModuleOverview() {
  return (
    <div className="grid gap-stack">
      {OVERVIEW_SECTIONS.map(({ title, tag, button, empty }) => (
        <SectionCard
          key={title}
          ariaLabel={title}
          title={title}
          actions={
            <>
              <Tag>{tag}</Tag>
              <Button variant="raised" size="sm" disabled>
                {button}
              </Button>
            </>
          }
        >
          <p className="p-4 text-sm text-muted-foreground">{empty}</p>
        </SectionCard>
      ))}
    </div>
  );
}
