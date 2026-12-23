import { useEffect, useRef, useState } from "react";
import type { EdgeFlags, GraphData } from "../types";
import { isPR } from "../utils";
import { prVisibleState, stateChanged, type PRVisibleState } from "../nodeState";

// How long the cards about to change or leave are outlined before the change happens.
export const ATTENTION_MS = 3000;
// A card that leaves the graph, after its outline, fades out over EXIT_FADE_MS.
// Its place then stays empty for EMPTY_HOLD_MS, so the reader sees the gap,
// before the other cards slide into it (MOVE_DURATION_S, in
// useAnimatedPositions). The three together take about three seconds.
export const EXIT_FADE_MS = 1000;
export const EMPTY_HOLD_MS = 600;

const NO_IDS: ReadonlySet<string> = new Set();

function visibleStates(data: GraphData): Map<string, PRVisibleState> {
  const incoming = new Map<string, EdgeFlags>();
  for (const e of data.edges) incoming.set(e.target, e);
  const states = new Map<string, PRVisibleState>();
  for (const node of data.nodes) {
    if (!isPR(node)) continue;
    const flags = incoming.get(node.id);
    states.set(
      node.id,
      prVisibleState(
        node,
        flags && (flags.hasConflict || flags.isMergeable) ? flags : undefined,
      ),
    );
  }
  return states;
}

export interface StagedUpdate {
  // The graph to draw right now.
  data: GraphData;
  // Cards that are about to change state or leave the graph, outlined so the
  // reader sees where to look before it happens.
  attention: ReadonlySet<string>;
  // Cards fading out, after their outline, because the new data no longer has
  // them. They stay on the graph, invisible, while their place is empty.
  exiting: ReadonlySet<string>;
}

// Applies a new version of the graph in steps the reader can follow, instead
// of all at once:
//   1. the cards whose state is about to change, and the cards about to leave
//      the graph, get an outline for ATTENTION_MS;
//   2. the cards that leave fade out, and their places stay empty a moment;
//   3. the new graph goes on screen: the other cards slide into the empty
//      places, changed cards take their new state, new cards fade in.
// A version that changes nothing visible on a card that is already there (only
// new PRs, or details filling in) skips straight to step 3. A version that
// arrives in the middle of the steps starts them again, from the graph that is
// on screen, towards the newest version.
export function useStagedUpdate(next: GraphData): StagedUpdate {
  const [data, setData] = useState(next);
  const [attention, setAttention] = useState<ReadonlySet<string>>(NO_IDS);
  const [exiting, setExiting] = useState<ReadonlySet<string>>(NO_IDS);
  const shownRef = useRef(next);

  useEffect(() => {
    if (next === shownRef.current) return;

    const before = visibleStates(shownRef.current);
    const after = visibleStates(next);
    const nextIds = new Set(next.nodes.map((n) => n.id));
    const leaving = shownRef.current.nodes
      .map((n) => n.id)
      .filter((id) => !nextIds.has(id));
    const marked = new Set(leaving);
    for (const [id, state] of before) {
      const now = after.get(id);
      if (now && stateChanged(state, now)) marked.add(id);
    }

    const commit = () => {
      shownRef.current = next;
      setData(next);
      setAttention(NO_IDS);
      setExiting(NO_IDS);
    };

    if (marked.size === 0) {
      commit();
      return;
    }

    setAttention(marked);
    setExiting(NO_IDS);
    let exitTimer: ReturnType<typeof setTimeout> | undefined;
    const attentionTimer = setTimeout(() => {
      if (leaving.length === 0) {
        commit();
        return;
      }
      setAttention(NO_IDS);
      setExiting(new Set(leaving));
      exitTimer = setTimeout(commit, EXIT_FADE_MS + EMPTY_HOLD_MS);
    }, ATTENTION_MS);

    return () => {
      clearTimeout(attentionTimer);
      clearTimeout(exitTimer);
    };
  }, [next]);

  return { data, attention, exiting };
}
