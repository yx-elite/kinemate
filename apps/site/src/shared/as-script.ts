const written = (one: unknown) => (typeof one === "function" ? one.toString() : JSON.stringify(one));
/** A function as a script in the page itself, which runs before the page's own code is there. It may use nothing from outside itself but what it is given. */
export const asScript = <Given extends unknown[]>(go: (...given: Given) => void, ...given: Given) => `(${written(go)})(${given.map(written).join(",")})`;
