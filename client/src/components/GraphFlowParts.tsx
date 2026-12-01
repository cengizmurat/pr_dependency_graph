// The custom React Flow node and edge types the PR graph is drawn with.
//
// A node is the card's frame — background and review-state border — with the
// PR card (or the branch chip) inside. Motion animates it:
//   · appearing: it grows out from the card it is stacked on, slowly enough to
//     be seen, and a stack comes in one layer after the other (GraphView sets
//     the delays);
//   · fading back and forth as filters or a focused stack pick PRs out;
//   · glowing for a few seconds before its state changes or it leaves the
//     graph, then fading out if it leaves (useStagedUpdate sets the steps).
// Moving to a new place is animated by GraphView itself (useAnimatedPositions),
// so the edges follow the cards.

import { memo, useState } from "react";
import { Handle, Position, getBezierPath, type Node, type NodeProps, type EdgeProps, type Edge } from "@xyflow/react";
import { AnimatePresence, motion } from "motion/react";
import type { BranchNode, MergeStatus, Orientation, PRNode } from "../types";
import { COLORS } from "../constants";
import { bgColor, strokeColor } from "../graphLayout";
import { prReviewState, PR_REVIEW_STATE_COLOR } from "../reviewState";
import { EXIT_FADE_MS } from "../hooks/useStagedUpdate";
import PRCard from "./PRCard";
import BranchCard from "./BranchCard";

// How far the rest of the graph fades back while some of it is picked out —
// by a focused stack, or by the toolbar filters. It stays visible: the picked
// PRs are the point, but the surrounding graph is the context they live in.
export const UNFOCUSED_OPACITY = 0.18;

export const ARROW_MARKER_ID = "pr-graph-arrowhead";

const FADE = { duration: 0.4 };
// A card leaving the graph fades out slowly enough to watch it go.
const EXIT_FADE = { duration: EXIT_FADE_MS / 1000, ease: "easeInOut" } as const;
const EASE_OUT = [0.22, 1, 0.36, 1] as const;
// How long a card takes to appear, and its edge after it.
export const APPEAR_S = 1.1;
// How far a new card starts back towards the card it is stacked on.
const APPEAR_OFFSET_PX = 90;
// One beat of the glow; it repeats until the change happens.
const GLOW_BEAT_S = 1;
const GLOW_COLOR = COLORS.hover;

interface CommonData extends Record<string, unknown> {
  dimmed: boolean;
  // Seconds to wait before appearing, so a stack comes in layer by layer.
  enterDelay: number;
  // About to change state or leave the graph: the card glows.
  attention: boolean;
  // Leaving the graph: the card fades out.
  exiting: boolean;
  orientation: Orientation;
  width: number;
  height: number;
}

export interface PRFlowData extends CommonData {
  pr: PRNode;
  mergeStatus?: MergeStatus;
  isMerging: boolean;
  isUpdating: boolean;
  isCurrentlyUpdating: boolean;
  onMerge: (prNumber: number, prTitle: string) => void;
  onUpdateBranch: (prNumber: number) => void;
  onFocus?: (prNumber: number) => void;
}

export interface BranchFlowData extends CommonData {
  branch: BranchNode;
}

export type PRFlowNode = Node<PRFlowData, "pr">;
export type BranchFlowNode = Node<BranchFlowData, "branch">;
export type GraphFlowNode = PRFlowNode | BranchFlowNode;

export interface DependencyEdgeData extends Record<string, unknown> {
  dimmed: boolean;
  // Seconds to wait before appearing: the edge comes in with the PR it leads
  // from.
  enterDelay: number;
  exiting: boolean;
}
export type DependencyFlowEdge = Edge<DependencyEdgeData, "dependency">;

// An edge runs from a PR to what it is opened against, with the arrow at that
// end. So a node sends its edge from the side facing its parent, and takes in
// the edges of the PRs stacked on it on the side facing them.
function handleSides(orientation: Orientation) {
  return orientation === "horizontal"
    ? { out: Position.Left, in: Position.Right }
    : { out: Position.Top, in: Position.Bottom };
}

const hiddenHandle: React.CSSProperties = {
  opacity: 0,
  pointerEvents: "none",
  width: 1,
  height: 1,
  minWidth: 0,
  minHeight: 0,
  border: "none",
};

function Handles({ orientation }: { orientation: Orientation }) {
  const sides = handleSides(orientation);
  return (
    <>
      <Handle type="source" position={sides.out} isConnectable={false} style={hiddenHandle} />
      <Handle type="target" position={sides.in} isConnectable={false} style={hiddenHandle} />
    </>
  );
}

interface FrameProps {
  data: CommonData;
  stroke: string;
  strokeWidth: number;
  fill: string;
  children: React.ReactNode;
}

// The card's outline and background, and the animations on it. A click opens
// the PR (or branch): GraphView handles it as React Flow's onNodeClick, which
// is also what lets the cards take pointer events at all.
//
// Two layers, so each animation keeps its own timing: the outer one appears
// (once, after its delay), the inner one fades with the filters and fades out
// when the card leaves (at once, whenever they change).
function NodeFrame({ data, stroke, strokeWidth, fill, children }: FrameProps) {
  const [hovered, setHovered] = useState(false);
  const outlineColor = hovered ? COLORS.hover : stroke;
  const offset =
    data.orientation === "horizontal"
      ? { x: -APPEAR_OFFSET_PX, y: 0 }
      : { x: 0, y: -APPEAR_OFFSET_PX };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.6, ...offset }}
      animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
      transition={{ duration: APPEAR_S, ease: EASE_OUT, delay: data.enterDelay }}
      style={{ width: data.width, height: data.height, position: "relative" }}
    >
      <motion.div
        animate={{
          opacity: data.exiting ? 0 : data.dimmed ? UNFOCUSED_OPACITY : 1,
          scale: data.exiting ? 0.8 : 1,
        }}
        transition={data.exiting ? EXIT_FADE : FADE}
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          // Gone from sight while its place stays empty, so not clickable.
          pointerEvents: data.exiting ? "none" : undefined,
        }}
      >
        <AnimatePresence>
          {data.attention && (
            <motion.div
              key="glow"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: [0.3, 1, 0.3], scale: [1, 1.05, 1] }}
              exit={{ opacity: 0, transition: { duration: 0.3 } }}
              transition={{ duration: GLOW_BEAT_S, ease: "easeInOut", repeat: Infinity }}
              style={{
                position: "absolute",
                inset: -8,
                borderRadius: 14,
                border: `3px solid ${GLOW_COLOR}`,
                boxShadow: `0 0 28px 10px ${GLOW_COLOR}`,
                pointerEvents: "none",
              }}
            />
          )}
        </AnimatePresence>
        <div
          title="Open PR"
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: 8,
            background: fill,
            // An outline pulled half its width inwards sits on the card's edge,
            // like the SVG stroke the cards used to have.
            outline: `${strokeWidth}px solid ${outlineColor}`,
            outlineOffset: -strokeWidth / 2,
            transition:
              "outline-color 900ms ease, outline-width 900ms ease, background-color 900ms ease",
            cursor: "pointer",
          }}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          {children}
        </div>
      </motion.div>
    </motion.div>
  );
}

// The card itself only re-renders when what it shows changes — not on every
// frame of a move, when the node's position is all that changes.
const PRCardMemo = memo(PRCard);

export const PRFlowNodeView = memo(function PRFlowNodeView({ data }: NodeProps<PRFlowNode>) {
  const { pr } = data;
  // Every PR carries a review state, so its border always shows it.
  const reviewState = prReviewState(pr);
  return (
    <>
      <Handles orientation={data.orientation} />
      <NodeFrame
        data={data}
        stroke={PR_REVIEW_STATE_COLOR[reviewState]}
        // Thick border for the states worth noticing. "No review requested"
        // stays hairline: every PR has a state now, so emphasising all of
        // them would emphasise none of them.
        strokeWidth={reviewState !== "none" ? 5 : 1.5}
        fill={bgColor(pr)}
      >
        <PRCardMemo
          pr={pr}
          mergeStatus={data.mergeStatus}
          isMerging={data.isMerging}
          isUpdating={data.isUpdating}
          isCurrentlyUpdating={data.isCurrentlyUpdating}
          onMerge={data.onMerge}
          onUpdateBranch={data.onUpdateBranch}
          onFocus={data.onFocus}
          orientation={data.orientation}
        />
      </NodeFrame>
    </>
  );
});

export const BranchFlowNodeView = memo(function BranchFlowNodeView({ data }: NodeProps<BranchFlowNode>) {
  return (
    <>
      <Handles orientation={data.orientation} />
      <NodeFrame
        data={data}
        stroke={strokeColor(data.branch)}
        strokeWidth={1.5}
        fill={bgColor(data.branch)}
      >
        <BranchCard branch={data.branch} />
      </NodeFrame>
    </>
  );
});

export function DependencyEdgeView({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<DependencyFlowEdge>) {
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return (
    // As with the cards: the group appears once, after its delay; the path
    // fades with the filters and fades out with a card that leaves.
    <motion.g
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: APPEAR_S, ease: EASE_OUT, delay: data?.enterDelay ?? 0 }}
    >
      <motion.path
        className="react-flow__edge-path"
        d={path}
        fill="none"
        // React Flow's own stylesheet colours edge paths; the inline style wins.
        style={{ stroke: COLORS.edge, strokeWidth: 2 }}
        markerEnd={`url(#${ARROW_MARKER_ID})`}
        initial={false}
        // A dependency is picked out only when both of its ends are, so the
        // link coming in from a PR that isn't fades back with it.
        animate={{ opacity: data?.exiting ? 0 : data?.dimmed ? UNFOCUSED_OPACITY : 1 }}
        transition={data?.exiting ? EXIT_FADE : FADE}
      />
    </motion.g>
  );
}

export const nodeTypes = { pr: PRFlowNodeView, branch: BranchFlowNodeView };
export const edgeTypes = { dependency: DependencyEdgeView };
