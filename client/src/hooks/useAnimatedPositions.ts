import { useEffect, useRef, useState } from "react";
import { animate } from "motion";

export interface Point {
  x: number;
  y: number;
}

// Long enough to follow a card to its new place.
export const MOVE_DURATION_S = 1.4;
// Ease in and out, so the whole move is visible rather than a jump followed by
// a long settle.
const MOVE_EASE = [0.45, 0, 0.25, 1] as const;

// Node positions that glide to a new layout rather than jump to it.
//
// The positions themselves are animated, not a transform on the card, so React
// Flow redraws the edges from the moving cards and the arrows stay attached.
// A node that wasn't on the graph before starts at its place (it fades in on
// its own); a node that left simply drops out. When a new layout arrives in the
// middle of a move, the next move starts from wherever the cards are.
export function useAnimatedPositions(
  targets: ReadonlyMap<string, Point> | null,
): ReadonlyMap<string, Point> {
  const [shown, setShown] = useState<ReadonlyMap<string, Point>>(() => new Map());
  const shownRef = useRef(shown);

  useEffect(() => {
    if (!targets) return;
    const from = shownRef.current;
    const commit = (next: ReadonlyMap<string, Point>) => {
      shownRef.current = next;
      setShown(next);
    };

    const moving: [string, Point, Point][] = [];
    for (const [id, to] of targets) {
      const start = from.get(id);
      if (start && (start.x !== to.x || start.y !== to.y)) moving.push([id, start, to]);
    }
    if (moving.length === 0) {
      commit(targets);
      return;
    }

    const controls = animate(0, 1, {
      duration: MOVE_DURATION_S,
      ease: MOVE_EASE,
      onUpdate: (t) => {
        const next = new Map(targets);
        for (const [id, start, to] of moving) {
          next.set(id, {
            x: start.x + (to.x - start.x) * t,
            y: start.y + (to.y - start.y) * t,
          });
        }
        commit(next);
      },
    });
    return () => controls.stop();
  }, [targets]);

  return shown;
}
