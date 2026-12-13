/** `thing` without its field `key`. */
export function without<T extends object, K extends keyof T>(thing: T, key: K): T {
  const rest = { ...thing };
  delete rest[key];
  return rest;
}
