// The custom React Flow node and edge types the PR graph is drawn with.
//
// A node is the card's frame — background and review-state border — with the
// PR card (or the branch chip) inside. Motion animates it:
//   · fading in when it appears on the graph,
//   · fading back and forth as filters or a focused stack pick PRs out,
//   · a pulse when its state changed since the reader last saw it (moving to
//     draft or ready, a new review state, a conflict, falling behind).
// Moving to a new place is animated by GraphView itself (useAnimatedPositions),
// so the edges follow the cards.

import { memo, useEffect, useState } from "react";
import { Handle, Position, getBezierPath, type Node, type NodeProps, type EdgeProps, type Edge } from "@xyflow/react";
import { motion, useAnimate, useReducedMotion } from "motion/react";
import type { BranchNode, MergeStatus, Orientation, PRNode } from "../types";
import { COLORS } from "../constants";
import { bgColor, strokeColor } from "../graphLayout";
import { prReviewState, PR_REVIEW_STATE_COLOR } from "../reviewState";
import PRCard from "./PRCard";
import BranchCard from "./BranchCard";

// How far the rest of the graph fades back while some of it is picked out —
// by a focused stack, or by the toolbar filters. It stays visible: the picked
// PRs are the point, but the surrounding graph is the context they live in.
export const UNFOCUSED_OPACITY = 0.18;

export const ARROW_MARKER_ID = "pr-graph-arrowhead";

const FADE = { duration: 0.25 };
const APPEAR = { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const };

interface CommonData extends Record<string, unknown> {
  dimmed: boolean;
  // Seconds to wait before fading in, so a graph appearing at once comes in
  // as a short wave rather than all in one frame.
  enterDelay: number;
  orientation: Orientation;
  width: number;
  height: number;
}

export interface PRFlowData extends CommonData {
  pr: PRNode;
  mergeStatus?: MergeStatus;
  // Goes up by one each time the PR's state changes; each new value pulses
  // the card once.
  pulse: number;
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
  pulse?: number;
  children: React.ReactNode;
}

// The card's outline and background, and the animations on it. A click opens
// the PR (or branch): GraphView handles it as React Flow's onNodeClick, which
// is also what lets the cards take pointer events at all.
function NodeFrame({ data, stroke, strokeWidth, fill, pulse = 0, children }: FrameProps) {
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [scope, animateScope] = useAnimate<HTMLDivElement>();

  useEffect(() => {
    if (pulse === 0 || reduceMotion || !scope.current) return;
    const ring = scope.current.querySelector<HTMLElement>("[data-pulse-ring]");
    const controls = [
      animateScope(scope.current, { scale: [1, 1.06, 1] }, { duration: 0.7, ease: "easeInOut", repeat: 1 }),
    ];
    if (ring) {
      controls.push(
        animateScope(
          ring,
          { opacity: [0.9, 0], scale: [1, 1.14] },
          { duration: 0.9, ease: "easeOut", repeat: 2 },
        ),
      );
    }
    return () => controls.forEach((c) => c.stop());
    // Only a new pulse value starts the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulse]);

  const outlineColor = hovered ? COLORS.hover : stroke;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
      animate={{ opacity: data.dimmed ? UNFOCUSED_OPACITY : 1, scale: 1 }}
      transition={{ opacity: { ...FADE, delay: data.enterDelay }, scale: { ...APPEAR, delay: data.enterDelay } }}
      style={{ width: data.width, height: data.height, position: "relative" }}
    >
      <div
        ref={scope}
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
          transition: "outline-color 400ms ease, outline-width 400ms ease",
          cursor: "pointer",
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div
          data-pulse-ring=""
          aria-hidden
          style={{
            position: "absolute",
            inset: -strokeWidth / 2,
            borderRadius: 10,
            border: `3px solid ${stroke}`,
            opacity: 0,
            pointerEvents: "none",
          }}
        />
        {children}
      </div>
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
        pulse={data.pulse}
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
  const reduceMotion = useReducedMotion();
  const [path] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return (
    <motion.path
      className="react-flow__edge-path"
      d={path}
      fill="none"
      // React Flow's own stylesheet colours edge paths; the inline style wins.
      style={{ stroke: COLORS.edge, strokeWidth: 2 }}
      markerEnd={`url(#${ARROW_MARKER_ID})`}
      initial={reduceMotion ? false : { opacity: 0 }}
      // A dependency is picked out only when both of its ends are, so the link
      // coming in from a PR that isn't fades back with it.
      animate={{ opacity: data?.dimmed ? UNFOCUSED_OPACITY : 1 }}
      transition={FADE}
    />
  );
}

export const nodeTypes = { pr: PRFlowNodeView, branch: BranchFlowNodeView };
export const edgeTypes = { dependency: DependencyEdgeView };
