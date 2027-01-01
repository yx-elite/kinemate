import type { ReactNode } from "react";
import "./calm-section.css";

type Props = {
  /** Its place in an address, and the class of its own styles. */
  id: string;
  name: string;
  title: string;
  /** What stands under the title. */
  words?: ReactNode;
  /** What lies behind everything. */
  behind?: ReactNode;
  children: ReactNode;
};
/** A section of one window: its title with a few words, and the thing it is about (calm-section.ts moves them). */
export const CalmSection = ({ id, name, title, words, behind, children }: Props) => (
  <section className={`calm-section ${name}`} id={id}>
    {behind}
    <div className="calm-words">
      <h2 className="section-title">{title}</h2>
      {words}
    </div>
    {children}
  </section>
);
