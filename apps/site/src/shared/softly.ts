/** Numbers that run after the ones they are told, quick at first and then softly. `draw` hears each new place. `ms` is how late they are.
    Gives back how to tell them. With `again` it draws once more, in the next picture, also where they stand already: for what else `draw` looks at. */
export function softly<Many extends number[]>(start: Many, draw: (...seen: Many) => void, ms = 90) {
  let goal = start,
    runs = false,
    last = 0;
  const seen = [...start] as Many;
  const tick = (now: number) => {
    const share = 1 - Math.exp(-Math.min(now - last, 64) / ms);
    last = now;
    runs = false;
    goal.forEach((to, i) => {
      const left = to - seen[i],
        there = Math.abs(left) < 0.0015;
      seen[i] = there ? to : seen[i] + left * share;
      runs ||= !there;
    });
    draw(...seen);
    if (runs) requestAnimationFrame(tick);
  };
  return (next: Many, atOnce = false, again = false) => {
    goal = next;
    if (atOnce) {
      next.forEach((to, i) => (seen[i] = to));
      draw(...seen);
    } else if (!runs && (again || next.some((to, i) => to !== seen[i]))) {
      runs = true;
      last = performance.now();
      requestAnimationFrame(tick);
    }
  };
}
