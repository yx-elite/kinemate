import { sameContents, type Tour, TOUR_NAME_MAX, type Tours, toursOf } from "@kinemate/schema";
import { t } from "@kinemate/words";

/** The name of a tour on screen, also of one nobody named. */
export const tourName = ({ name }: Pick<Tour, "name">) => name ?? t("tour.name");

/** What `nameOf` gives for the first number from `number` on that none of `tours` has in its name yet. */
function freeName(tours: Tours, number: number, nameOf: (number: number) => string): string {
  const taken = new Set(tours.map(tourName));
  while (taken.has(nameOf(number))) number++;
  return nameOf(number);
}

/** The name of a new tour, such as "Tour 2". */
export const newTourName = (tours: Tours) => freeName(tours, 2, (number) => t("tour.newName", { number }));

/** The name of a copy of `tour`: "Customer film 2" of "Customer film", and "Customer film 3" of that one. A longer number belongs to the name, such as a year. */
export function copyName(tour: Pick<Tour, "name">, tours: Tours): string {
  const name = tourName(tour);
  const counted = / \d{1,2}$/.exec(name);
  const base = name.slice(0, counted?.index);
  return freeName(tours, Number(counted?.[0] ?? 1) + 1, (number) => `${base.slice(0, TOUR_NAME_MAX - ` ${number}`.length)} ${number}`);
}

/** `tours` with `change` made to the one of the id `id`. */
export const changeTour = (tours: Tours, id: string, change: Partial<Tour>): Tours => tours.map((tour) => (tour.id === id ? { ...tour, ...change } : tour));

/** `tours` as look.json keeps them: not at all while there is only the one a module starts with, as it was. */
export const keptTours = (tours: Tours): Tours | undefined => (sameContents(tours, toursOf({})) ? undefined : tours);
