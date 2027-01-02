import type { Expr } from "@kinemate/schema";

/** What a sum of the plan may call. Angles are degrees. */
const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  sqrt: Math.sqrt,
  round: (x, step = 1) => Math.round(x / step) * step,
  ceil: (x, step = 1) => Math.ceil(x / step) * step,
  floor: (x, step = 1) => Math.floor(x / step) * step,
  sin: (x) => Math.sin((x * Math.PI) / 180),
  cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180),
};

const TOKEN = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)|([a-z][a-z0-9_]*)|(\*\*|[-+*/^(),]))/iy;

/**
 * Works out a sum such as "table_w / 2 - 20". A little reader of our own: a plan's sums never run as code.
 * `sizeOf` gives the value of a name, and hears every name that is read.
 */
export function workOut(expr: Expr, sizeOf: (name: string) => number): number {
  if (typeof expr === "number") return expr;
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  const text = expr.trim();
  while (TOKEN.lastIndex < text.length) {
    const from = TOKEN.lastIndex;
    const found = TOKEN.exec(text);
    if (!found) throw new Error(`can't read "${text.slice(from).trim()}" in "${expr}"`);
    tokens.push((found[1] ?? found[2] ?? found[3])!);
  }
  let at = 0;
  const take = (sign: string) => tokens[at] === sign && ++at > 0;
  const need = (sign: string) => {
    if (!take(sign)) throw new Error(`"${expr}" misses "${sign}"`);
  };
  const sum = (): number => {
    let value = product();
    for (;;) {
      if (take("+")) value += product();
      else if (take("-")) value -= product();
      else return value;
    }
  };
  const product = (): number => {
    let value = sign();
    for (;;) {
      if (take("*")) value *= sign();
      else if (take("/")) value /= sign();
      else return value;
    }
  };
  const sign = (): number => (take("-") ? -sign() : take("+") ? sign() : power());
  const power = (): number => {
    const base = one();
    return take("^") || take("**") ? base ** sign() : base;
  };
  const one = (): number => {
    if (take("(")) {
      const inside = sum();
      need(")");
      return inside;
    }
    const token = tokens[at++];
    if (token === undefined) throw new Error(`"${expr}" stops too early`);
    if (/^[\d.]/.test(token)) return Number(token);
    if (take("(")) {
      const call = Object.hasOwn(FUNCTIONS, token) ? FUNCTIONS[token] : undefined;
      if (!call) throw new Error(`"${token}" is no function a sum may use`);
      const args = [sum()];
      while (take(",")) args.push(sum());
      need(")");
      return call(...args);
    }
    if (token === "pi") return Math.PI;
    if (/^[a-z]/.test(token)) return sizeOf(token);
    throw new Error(`can't read "${token}" in "${expr}"`);
  };
  const value = sum();
  if (at < tokens.length) throw new Error(`can't read "${tokens.slice(at).join(" ")}" in "${expr}"`);
  if (!Number.isFinite(value)) throw new Error(`"${expr}" gives no number`);
  // 0.1 + 0.2 shall read 0.3 on a drawing.
  return Number(value.toFixed(6));
}
