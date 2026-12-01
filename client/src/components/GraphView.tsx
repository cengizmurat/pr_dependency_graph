import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import { ReactFlow, ReactFlowProvider, useReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { useReducedMotion } from "motion/react";
import { useQueryClient } from "@tanstack/react-query";
import type { GraphData, PRNode, Orientation, EdgeFlags, FilteredDisplay } from "../types";
import { mergeAndCascade, updatePRBranch } from "../github";
import { collectDescendantPRs, isPR } from "../utils";
import { collectFocusIds } from "../prFocus";
import { restrictGraphToPRs } from "../graph";
import { COLORS } from "../constants";
import { layoutGraph, type GraphLayout } from "../elkLayout";
import { prVisibleState, stateChanged, type PRVisibleState } from "../nodeState";
import { useWatchedValue } from "../hooks/useWatchedValue";
import { useAnimatedPositions, type Point } from "../hooks/useAnimatedPositions";
import {
  nodeTypes,
  edgeTypes,
  ARROW_MARKER_ID,
  type GraphFlowNode,
  type DependencyFlowEdge,
} from "./GraphFlowParts";
import Legend from "./Legend";
import FilterShortcuts from "./FilterShortcuts";

export type { Orientation };

// Blank space kept around the highlighted PRs when the view zooms to them, so
// they don't sit flush against the edge of the graph area.
const HIGHLIGHT_MARGIN = 60;

// A lone PR would otherwise be blown up to fill the whole viewport; past this
// the cards stop growing and just sit in the middle.
const MAX_HIGHLIGHT_SCALE = 1.2;

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3;

// Space kept between the framed area and the edge of the screen, in pixels.
const FIT_PADDING = 40;

const FIT_DURATION_MS = 500;

// When a whole graph appears at once, its cards fade in one after the other,
// this many seconds apart, up to the cap.
const ENTER_STAGGER_S = 0.02;
const ENTER_STAGGER_MAX_S = 0.4;
// A card joining a graph that is already on screen waits for the cards around
// it to start moving out of its way.
const ENTER_LATE_DELAY_S = 0.15;

// The edge flags of each PR — those of the dependency coming into it — when
// they say something (a conflict, or ready to merge).
function mergeFlagsByNode(layout: GraphLayout): Map<string, EdgeFlags> {
  const flags = new Map<string, EdgeFlags>();
  for (const e of layout.edges) {
    if (e.flags.hasConflict || e.flags.isMergeable) flags.set(e.child, e.flags);
  }
  return flags;
}

interface Props {
  data: GraphData;
  orientation: Orientation;
  token: string;
  // PR number the view frames on, together with the PRs stacked on top of it.
  // Null (or a PR that isn't in the graph) shows the whole graph as usual.
  focusPR?: number | null;
  // Asks the page to focus a PR — what the eye badge on a card does. The page
  // puts the PR in the address bar, so the focused view is a link to share.
  onFocusPR?: (prNumber: number | null) => void;
  // PR numbers the toolbar filters keep. Null when no filter is set. The graph
  // draws every PR either way — these are the ones it picks out.
  highlightPRs?: ReadonlySet<number> | null;
  // What to do with the PRs the filters leave out: fade them back where they
  // are (the default), or drop them from the graph so what is left is laid out
  // on its own. Nothing here touches a focused stack — the graph around it is
  // context and stays drawn either way.
  filteredDisplay?: FilteredDisplay;
}

export default function GraphView(props: Props) {
  return (
    <ReactFlowProvider>
      <GraphCanvas {...props} />
    </ReactFlowProvider>
  );
}

// Opens the PR, or the branch, a card stands for. The badges on a card stop
// their own clicks, so this only runs for a click on the card itself.
function openNode(_event: React.MouseEvent, node: GraphFlowNode) {
  const url = node.type === "pr" ? node.data.pr.url : node.data.branch.url;
  window.open(url, "_blank", "noopener");
}

function GraphCanvas({
  data,
  orientation,
  token,
  focusPR = null,
  onFocusPR,
  highlightPRs = null,
  filteredDisplay = "fade",
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion() ?? false;
  const { setViewport } = useReactFlow();
  const [merging, setMerging] = useState<number | null>(null);
  const [updatingPRs, setUpdatingPRs] = useState<Set<number>>(new Set());
  const [currentlyUpdating, setCurrentlyUpdating] = useState<number | null>(null);
  // The PRs as the reader last saw them. A refresh that lands while the
  // window doesn't have focus waits for it, so the cards that appear, move or
  // change state are animated when the reader is back to see it.
  const watchedData = useWatchedValue(data);
  // The graph that actually gets drawn. Normally the whole of it: the filters
  // pick PRs out, they don't decide who is on the graph. With the setting on
  // "hide" they do decide, and the PRs they leave out come off before the
  // layout runs — so what matched is laid out on its own, in a graph no bigger
  // than it needs to be.
  //
  // Merging and updating a branch read the whole graph, below, so a cascade
  // still reaches the dependent PRs that are off screen.
  const shownData = useMemo(
    () =>
      filteredDisplay === "hide" && highlightPRs
        ? restrictGraphToPRs(watchedData, highlightPRs)
        : watchedData,
    [watchedData, highlightPRs, filteredDisplay],
  );

  // Node ids making up the focused stack, or null when nothing is focused (or
  // the focused PR isn't part of this graph). Read from the whole graph, so a
  // stack is the stack whatever the filters are hiding of it.
  const focusIds = useMemo(
    () => (focusPR === null ? null : collectFocusIds(focusPR, watchedData.nodes)),
    [focusPR, watchedData.nodes],
  );

  // Node ids drawn at full strength; everything else fades back. Selections
  // compose — a PR is picked out when it satisfies every one of them, so
  // filtering inside a focused stack narrows that stack rather than reaching
  // back out into the rest of the graph. Null means nothing is selected at
  // all, and the whole graph reads at full strength.
  const highlightIds = useMemo(() => {
    if (!focusIds && !highlightPRs) return null;

    const ids = new Set<string>();
    for (const node of shownData.nodes) {
      if (node.type !== "pr") continue;
      const inFocus = !focusIds || focusIds.has(node.id);
      const inFilter = !highlightPRs || highlightPRs.has(node.number);
      if (inFocus && inFilter) ids.add(node.id);
    }

    // A base-branch node rides along with the PRs opened against it, so a
    // highlighted PR keeps the branch it targets legible. Not while a stack is
    // focused, though: there the branch below the stack is context, not part
    // of it.
    if (!focusIds) {
      const isBranch = new Map(shownData.nodes.map((n) => [n.id, n.type === "branch"]));
      for (const edge of shownData.edges) {
        if (isBranch.get(edge.source) && ids.has(edge.target)) ids.add(edge.source);
      }
    }
    return ids;
  }, [shownData.nodes, shownData.edges, focusIds, highlightPRs]);

  const handleMerge = useCallback(
    async (prNumber: number, prTitle: string) => {
      const prNode = data.nodes.find(
        (n): n is PRNode => n.type === "pr" && n.number === prNumber,
      );
      const dependents = prNode
        ? data.nodes.filter(
            (n): n is PRNode =>
              n.type === "pr" && n.baseBranch === prNode.headBranch,
          )
        : [];

      let msg = `Merge PR #${prNumber} "${prTitle}"?`;
      if (dependents.length > 0) {
        const list = dependents
          .map((d) => `  #${d.number} ${d.title}`)
          .join("\n");
        msg += `\n\nThe following dependent PRs will be retargeted to "${prNode!.baseBranch}" and updated:\n${list}`;
      }

      if (!window.confirm(msg)) return;

      setMerging(prNumber);
      try {
        const result = await mergeAndCascade(
          token,
          data.owner,
          data.repo,
          prNumber,
          data.nodes,
        );
        if (result.errors.length > 0) {
          const errList = result.errors
            .map((e) => `  #${e.number}: ${e.message}`)
            .join("\n");
          alert(`Merged PR #${prNumber}, but some updates failed:\n${errList}`);
        }
        window.location.reload();
      } catch (err) {
        alert(`Merge failed: ${(err as Error).message}`);
        setMerging(null);
      }
    },
    [token, data],
  );

  const handleUpdateBranch = useCallback(
    async (prNumber: number) => {
      const prNode = data.nodes.find(
        (n): n is PRNode => n.type === "pr" && n.number === prNumber,
      );

      // GitHub rejects the update-branch endpoint for any PR in a stack
      // ("Updating a stacked PR's branch via this endpoint is not supported"):
      // a stack is rebased as a unit, and the only ways to ask for that are the
      // Rebase Stack button in the PR's merge box and `gh stack rebase`. Neither
      // has a public API — the REST Stacks endpoints only list, create, extend
      // and dissolve stacks — so say where the rebase can be triggered instead
      // of firing a call that cannot succeed.
      if (prNode?.stack) {
        const { position, size, number } = prNode.stack;
        alert(
          `PR #${prNumber} is layer ${position} of ${size} in stack #${number}.\n\n` +
            `A stack is rebased as a whole, which GitHub only offers from the pull ` +
            `request itself ("Rebase Stack" in the merge box) or from the CLI with ` +
            `"gh stack rebase".`,
        );
        return;
      }

      // The same restriction applies to any stacked PR further down the chain,
      // so those are left out of the cascade rather than failing mid-run.
      const isStacked = (num: number) =>
        !!data.nodes.find(
          (n): n is PRNode => n.type === "pr" && n.number === num,
        )?.stack;
      const graphDescendants = collectDescendantPRs(prNumber, data.nodes);
      const allToUpdate = graphDescendants.filter((n) => !isStacked(n));
      const skipped = graphDescendants.filter(isStacked);

      let msg = `Update PR #${prNumber} with latest changes from base branch?`;
      if (allToUpdate.length > 1) {
        const descendantNums = allToUpdate.slice(1).map((n) => `#${n}`).join(", ");
        msg += `\n\nThe following descending PRs will also be updated: ${descendantNums}`;
      }
      if (skipped.length > 0) {
        const skippedNums = skipped.map((n) => `#${n}`).join(", ");
        msg += `\n\nSkipped, because a stacked PR has to be rebased from its own stack: ${skippedNums}`;
      }
      if (!window.confirm(msg)) return;

      setUpdatingPRs(new Set(allToUpdate));

      const errors: { number: number; message: string }[] = [];
      for (const num of allToUpdate) {
        setCurrentlyUpdating(num);
        const pr = data.nodes.find((n): n is PRNode => n.type === "pr" && n.number === num);
        try {
          await updatePRBranch(token, data.owner, data.repo, num);
          if (pr) {
            queryClient.removeQueries({ queryKey: ["compare", data.owner, data.repo, pr.baseBranch, pr.headBranch] });
          }
        } catch (err) {
          errors.push({ number: num, message: (err as Error).message });
        }
      }
      setCurrentlyUpdating(null);

      queryClient.removeQueries({ queryKey: ["behindBy", data.owner, data.repo] });

      if (errors.length > 0) {
        const errList = errors.map((e) => `  #${e.number}: ${e.message}`).join("\n");
        alert(`Some branch updates failed:\n${errList}`);
      }

      window.location.reload();
    },
    [token, data, queryClient],
  );

  // ELK works asynchronously (in a worker), so the layout is state: the graph
  // on screen stays as it is until the next layout is ready, then moves to it.
  const [layout, setLayout] = useState<GraphLayout | null>(null);
  // Bumped once per state change of a PR: the card pulses on each new value.
  const [pulses, setPulses] = useState<ReadonlyMap<string, number>>(() => new Map());
  // Delays for the cards that are new in the current layout.
  const [enterDelays, setEnterDelays] = useState<ReadonlyMap<string, number>>(() => new Map());
  // What each PR card showed in the previous layout, to tell what changed.
  const lastStates = useRef<Map<string, PRVisibleState>>(new Map());
  const lastIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    layoutGraph(shownData, orientation)
      .then((next) => {
        if (cancelled) return;

        const flags = mergeFlagsByNode(next);
        const states = new Map<string, PRVisibleState>();
        const changed: string[] = [];
        for (const n of next.nodes) {
          if (!isPR(n.data)) continue;
          const state = prVisibleState(n.data, flags.get(n.data.id));
          const before = lastStates.current.get(n.data.id);
          if (before && stateChanged(before, state)) changed.push(n.data.id);
          states.set(n.data.id, state);
        }
        // A PR that leaves the graph (filtered out with the setting on
        // "hide") keeps what it showed, so it isn't taken for new on return.
        for (const [id, state] of lastStates.current) {
          if (!states.has(id)) states.set(id, state);
        }
        lastStates.current = states;

        const firstLayout = lastIds.current.size === 0;
        const delays = new Map<string, number>();
        let index = 0;
        for (const n of next.nodes) {
          if (lastIds.current.has(n.data.id)) continue;
          delays.set(
            n.data.id,
            firstLayout
              ? Math.min(index++ * ENTER_STAGGER_S, ENTER_STAGGER_MAX_S)
              : ENTER_LATE_DELAY_S,
          );
        }
        lastIds.current = new Set(next.nodes.map((n) => n.data.id));

        if (changed.length > 0) {
          setPulses((prev) => {
            const bumped = new Map(prev);
            for (const id of changed) bumped.set(id, (bumped.get(id) ?? 0) + 1);
            return bumped;
          });
        }
        setEnterDelays(delays);
        setLayout(next);
      })
      .catch((err: unknown) => {
        if (!cancelled) console.error("Graph layout failed", err);
      });
    return () => {
      cancelled = true;
    };
  }, [shownData, orientation]);

  const targets = useMemo(
    () =>
      layout
        ? new Map<string, Point>(layout.nodes.map((n) => [n.data.id, { x: n.x, y: n.y }]))
        : null,
    [layout],
  );
  const positions = useAnimatedPositions(targets, reduceMotion);

  // Everything about a node but its position, so a frame of a move only
  // changes the positions.
  const nodeData = useMemo(() => {
    const result = new Map<string, GraphFlowNode>();
    if (!layout) return result;
    const flags = mergeFlagsByNode(layout);
    for (const n of layout.nodes) {
      const common = {
        dimmed: !!highlightIds && !highlightIds.has(n.data.id),
        enterDelay: enterDelays.get(n.data.id) ?? 0,
        orientation,
        width: n.width,
        height: n.height,
      };
      const base = {
        id: n.data.id,
        position: { x: n.x, y: n.y },
        width: n.width,
        height: n.height,
      };
      if (isPR(n.data)) {
        const f = flags.get(n.data.id);
        result.set(n.data.id, {
          ...base,
          type: "pr",
          data: {
            ...common,
            pr: n.data,
            mergeStatus: f ? { hasConflict: f.hasConflict, isMergeable: f.isMergeable } : undefined,
            pulse: pulses.get(n.data.id) ?? 0,
            isMerging: merging === n.data.number,
            isUpdating: updatingPRs.has(n.data.number),
            isCurrentlyUpdating: currentlyUpdating === n.data.number,
            onMerge: handleMerge,
            onUpdateBranch: handleUpdateBranch,
            onFocus: onFocusPR,
          },
        });
      } else {
        result.set(n.data.id, {
          ...base,
          type: "branch",
          data: { ...common, branch: n.data },
        });
      }
    }
    return result;
  }, [
    layout,
    highlightIds,
    enterDelays,
    orientation,
    pulses,
    merging,
    updatingPRs,
    currentlyUpdating,
    handleMerge,
    handleUpdateBranch,
    onFocusPR,
  ]);

  const nodes = useMemo(
    () =>
      [...nodeData.values()].map((n) => {
        const at = positions.get(n.id);
        return at ? { ...n, position: at } : n;
      }),
    [nodeData, positions],
  );

  const edges = useMemo<DependencyFlowEdge[]>(
    () =>
      (layout?.edges ?? []).map((e) => ({
        id: e.id,
        type: "dependency",
        // React Flow draws the arrow at the target, and the arrow points at
        // what the PR is opened against.
        source: e.child,
        target: e.parent,
        data: {
          dimmed:
            !!highlightIds && !(highlightIds.has(e.parent) && highlightIds.has(e.child)),
        },
      })),
    [layout, highlightIds],
  );

  // The area the view frames: whatever is picked out — a focused stack, the
  // PRs a filter keeps, or both — enveloped as a whole. With nothing picked
  // out that is the entire graph.
  const { viewBox, framedSelection } = useMemo(() => {
    if (!layout) return { viewBox: null, framedSelection: false };
    // Only the PR cards are framed. A base-branch chip is a label for what the
    // stack sits on rather than one of the things picked out, and it hangs off
    // to the side of its PRs — including it would stretch the box (and pull
    // the zoom back) for no gain. The resting whole-graph view still counts
    // them, or the chips at the far edge would be cut off.
    //
    // A selection covering everything on screen — which is what filters set to
    // hide leave behind — is nothing to pick out from, so it frames like the
    // resting view, chips included. It is still zoomed as a selection: two
    // cards left over shouldn't be blown up to fill the viewport.
    const nothingDimmed =
      !highlightIds || layout.nodes.every((n) => highlightIds.has(n.data.id));
    const picked =
      highlightIds && !nothingDimmed
        ? layout.nodes.filter((n) => highlightIds.has(n.data.id) && isPR(n.data))
        : layout.nodes;
    // Nothing picked out that the layout actually holds — a filter that keeps
    // nothing, or a highlighted PR the tree builder dropped — still leaves a
    // graph to show, framed whole. It is not a selection, so it is neither
    // zoomed into nor outlined.
    if (picked.length === 0) {
      return {
        viewBox: { x: 0, y: 0, width: layout.width, height: layout.height },
        framedSelection: false,
      };
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of picked) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x + n.width);
      minY = Math.min(minY, n.y);
      maxY = Math.max(maxY, n.y + n.height);
    }
    const margin = highlightIds !== null ? HIGHLIGHT_MARGIN : 0;
    return {
      viewBox: {
        x: minX - margin,
        y: minY - margin,
        width: maxX - minX + margin * 2,
        height: maxY - minY + margin * 2,
      },
      framedSelection: highlightIds !== null,
    };
  }, [layout, highlightIds]);

  // Depending on the four numbers rather than the object keeps the view still
  // across a refresh that leaves the layout where it was, so the graph doesn't
  // jump back to the fitted view under a panned/zoomed reader.
  const viewX = viewBox?.x;
  const viewY = viewBox?.y;
  const viewWidth = viewBox?.width;
  const viewHeight = viewBox?.height;
  const hasFitted = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (
      !container ||
      viewX === undefined ||
      viewY === undefined ||
      !viewWidth ||
      !viewHeight
    ) {
      return;
    }
    const width = container.clientWidth;
    const height = container.clientHeight;
    const scaleX = (width - FIT_PADDING * 2) / viewWidth;
    const scaleY = (height - FIT_PADDING * 2) / viewHeight;
    const scale = Math.max(
      MIN_ZOOM,
      Math.min(scaleX, scaleY, framedSelection ? MAX_HIGHLIGHT_SCALE : MAX_ZOOM),
    );
    const x = (width - viewWidth * scale) / 2 - viewX * scale;
    const y = (height - viewHeight * scale) / 2 - viewY * scale;
    // The first fit is instant: there is nothing on screen to move from.
    const duration = hasFitted.current && !reduceMotion ? FIT_DURATION_MS : 0;
    hasFitted.current = true;
    void setViewport({ x, y, zoom: scale }, { duration });
  }, [viewX, viewY, viewWidth, viewHeight, framedSelection, reduceMotion, setViewport]);

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "var(--color-page-bg)",
      }}
    >
      <div
        // Marks the panels the focus banner shares the top row with, so it can
        // measure them and give way only as far as it has to.
        data-graph-overlay=""
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          zIndex: 10,
          display: "flex",
          alignItems: "flex-start",
          gap: 12,
          pointerEvents: "none",
        }}
      >
        <Legend />
        <FilterShortcuts viewerLogin={data.viewerLogin} />
      </div>

      {/* The arrowhead every dependency edge ends in. */}
      <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
        <defs>
          <marker
            id={ARROW_MARKER_ID}
            viewBox="0 -5 10 10"
            refX={10}
            refY={0}
            markerWidth={8}
            markerHeight={8}
            orient="auto"
          >
            <path d="M0,-5L10,0L0,5" fill={COLORS.edge} />
          </marker>
        </defs>
      </svg>

      <ReactFlow<GraphFlowNode, DependencyFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // A read-only graph: cards open their PR on click, and dragging
        // anywhere — cards included — pans the view.
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        onNodeClick={openNode}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        style={{ background: "transparent" }}
      />
    </div>
  );
}
