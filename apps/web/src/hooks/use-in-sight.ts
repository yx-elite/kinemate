"use client";

import { type RefObject, useEffect, useState } from "react";

type SharedObserver = {
  observer: IntersectionObserver;
  listeners: Map<Element, Set<(seen: boolean) => void>>;
  lastSeen: Map<Element, boolean>;
};

/** One shared `IntersectionObserver` per `ahead` margin so a board of hundreds of tiles doesn't allocate hundreds of observers. */
const observers = new Map<number, SharedObserver>();

function watchInSight(element: Element, ahead: number, onSeen: (seen: boolean) => void): () => void {
  let shared = observers.get(ahead);
  if (!shared) {
    const listeners = new Map<Element, Set<(seen: boolean) => void>>();
    const lastSeen = new Map<Element, boolean>();
    // Most pages scroll in a box of their own, and only `scrollMargin` reaches past the edge of one. TypeScript doesn't know it yet.
    const margins = { rootMargin: `${ahead}px`, scrollMargin: `${ahead}px` } as IntersectionObserverInit;
    const observer = new IntersectionObserver((entries) => {
      // Keep the latest entry per target if multiple intersections arrive in one callback batch.
      const latest = new Map<Element, boolean>();
      for (const entry of entries) latest.set(entry.target, entry.isIntersecting);
      for (const [target, seen] of latest) {
        lastSeen.set(target, seen);
        const callbacks = listeners.get(target);
        if (!callbacks) continue;
        for (const callback of callbacks) callback(seen);
      }
    }, margins);
    shared = { observer, listeners, lastSeen };
    observers.set(ahead, shared);
  }
  let callbacks = shared.listeners.get(element);
  if (!callbacks) {
    callbacks = new Set();
    shared.listeners.set(element, callbacks);
    shared.observer.observe(element);
  }
  callbacks.add(onSeen);
  if (shared.lastSeen.has(element)) onSeen(shared.lastSeen.get(element)!);
  return () => {
    const current = observers.get(ahead);
    if (!current) return;
    const set = current.listeners.get(element);
    if (set) {
      set.delete(onSeen);
      if (set.size === 0) {
        current.listeners.delete(element);
        current.lastSeen.delete(element);
        current.observer.unobserve(element);
      }
    }
    if (current.listeners.size === 0) {
      current.observer.disconnect();
      observers.delete(ahead);
    }
  };
}

/**
 * Whether an element shows in the window, or is less than `ahead` pixels from it. `first` is the answer until the
 * browser knows, just after the page is there.
 */
export function useInSight(ref: RefObject<Element | null>, { ahead = 0, first = true } = {}): boolean {
  const [seen, setSeen] = useState(first);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return watchInSight(element, ahead, setSeen);
  }, [ref, ahead]);
  return seen;
}
