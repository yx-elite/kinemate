import { act, useRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import { useInSight } from "./use-in-sight";

type ObserverInstance = {
  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
  observed: Set<Element>;
  disconnected: boolean;
};

describe("useInSight", () => {
  let instances: ObserverInstance[];

  beforeEach(() => {
    instances = [];
    class FakeIO {
      instance: ObserverInstance;
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.instance = { callback, options, observed: new Set(), disconnected: false };
        instances.push(this.instance);
      }
      observe(el: Element) {
        this.instance.observed.add(el);
      }
      unobserve(el: Element) {
        this.instance.observed.delete(el);
      }
      disconnect() {
        this.instance.disconnected = true;
        this.instance.observed.clear();
      }
    }
    vi.stubGlobal("IntersectionObserver", FakeIO);
  });

  it("shares one IntersectionObserver per ahead margin and disconnects when all unmount", async () => {
    const page = testPage();
    const seenById = new Map<string, boolean>();
    const fakeEl = (id: string) => ({ id }) as unknown as Element;
    const [elA, elB, elC] = [fakeEl("a"), fakeEl("b"), fakeEl("c")];

    function Box({ id, el, ahead }: { id: string; el: Element; ahead: number }) {
      const ref = useRef<Element | null>(el);
      seenById.set(id, useInSight(ref, { ahead, first: false }));
      return null;
    }

    const renderBoxes = (extra = false) =>
      page.show(
        <>
          <Box key="a" id="a" el={elA} ahead={250} />
          <Box key="b" id="b" el={elB} ahead={250} />
          {extra && <Box key="b2" id="b2" el={elB} ahead={250} />}
          <Box key="c" id="c" el={elC} ahead={0} />
        </>,
      );

    await renderBoxes();

    // a & b share one observer for ahead=250; c gets its own for ahead=0.
    expect(instances).toHaveLength(2);
    expect(instances[0].observed.size).toBe(2);
    expect(instances[1].observed.size).toBe(1);

    await act(async () => {
      instances[0].callback([{ target: elB, isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(seenById.get("a")).toBe(false);
    expect(seenById.get("b")).toBe(true);

    // A second subscriber attaching to the already-observed elB receives its cached visibility immediately.
    await renderBoxes(true);
    expect(seenById.get("b2")).toBe(true);

    // Unmount all boxes -> both shared observers disconnect cleanly.
    await page.show(null);
    expect(instances[0].disconnected).toBe(true);
    expect(instances[1].disconnected).toBe(true);
  });
});
