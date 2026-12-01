import type { GraphData, GraphNode, PRNode, PRLabel, LayoutNode, EdgeFlags } from "./types";
import { PR_WIDTH, BRANCH_WIDTH, BRANCH_HEIGHT, COLORS } from "./constants";
import { isPR } from "./utils";

const PR_BASE_HEIGHT = 95;
const PR_TITLE_LINE_PX = 17;
const PR_TITLE_CHARS_PER_LINE = 30;
const PR_LABEL_ROW_PX = 22;
const PR_LABEL_CHIP_CHAR_PX = 6;
const PR_LABEL_CHIP_PAD_PX = 14;
const PR_LABEL_CHIP_GAP_PX = 3;
const PR_LABELS_INNER_WIDTH = PR_WIDTH - 30;

function estimateLabelRows(labels: PRLabel[]): number {
  let rowWidth = 0;
  let rows = 1;
  for (const label of labels) {
    const chipWidth = label.name.length * PR_LABEL_CHIP_CHAR_PX + PR_LABEL_CHIP_PAD_PX;
    if (rowWidth === 0) {
      rowWidth = chipWidth;
    } else if (rowWidth + PR_LABEL_CHIP_GAP_PX + chipWidth > PR_LABELS_INNER_WIDTH) {
      rows++;
      rowWidth = chipWidth;
    } else {
      rowWidth += PR_LABEL_CHIP_GAP_PX + chipWidth;
    }
  }
  return rows;
}

function estimatePRHeight(pr: PRNode): number {
  let h = PR_BASE_HEIGHT;
  const titleLines = Math.max(1, Math.ceil(pr.title.length / PR_TITLE_CHARS_PER_LINE));
  h += (titleLines - 1) * PR_TITLE_LINE_PX;
  if (pr.labels.length > 0) {
    h += estimateLabelRows(pr.labels) * PR_LABEL_ROW_PX;
  } else if (pr.details.labels !== "loaded") {
    // One row for the spinner, or the warning, that stands in for the labels.
    h += PR_LABEL_ROW_PX;
  }
  return h;
}

// A PR's own state change, in milliseconds — when it last went ready for
// review or back to draft. Branch nodes have no state of their own and rank
// purely by the pull requests sitting on them.
function stateChangeTime(node: GraphNode): number {
  if (!isPR(node)) return 0;
  const t = Date.parse(node.stateChangedAt);
  return Number.isNaN(t) ? 0 : t;
}

// A subtree — a stack, or a branch node with every stack opened against it —
// paired with what it is ranked by.
interface RankedNode {
  node: LayoutNode;
  // The freshest state change anywhere in the subtree. A stack is as recent as
  // its most recently changed pull request, wherever in the stack that PR sits:
  // a layer going ready for review brings the whole stack forward, rather than
  // leaving it ranked by the PR at the bottom.
  recency: number;
  // Highest PR number in the subtree, the tiebreak when two stacks changed at
  // the same moment — so the order stays stable across refreshes.
  topNumber: number;
}

// Freshest stack first.
function byRecencyDesc(a: RankedNode, b: RankedNode): number {
  const diff = b.recency - a.recency;
  return diff !== 0 ? diff : b.topNumber - a.topNumber;
}

export function buildTrees(data: GraphData): {
  roots: LayoutNode[];
  edgeFlagsMap: Map<string, EdgeFlags>;
} {
  const nodeMap = new Map<string, GraphNode>();
  for (const n of data.nodes) nodeMap.set(n.id, n);

  const childrenOf = new Map<string, string[]>();
  const hasParent = new Set<string>();
  const edgeFlagsMap = new Map<string, EdgeFlags>();

  for (const e of data.edges) {
    const list = childrenOf.get(e.source) ?? [];
    list.push(e.target);
    childrenOf.set(e.source, list);
    hasParent.add(e.target);
    edgeFlagsMap.set(`${e.source}->${e.target}`, {
      hasConflict: e.hasConflict,
      isMergeable: e.isMergeable,
      reviewStatus: e.reviewStatus,
    });
  }

  const roots = data.nodes.filter((n) => !hasParent.has(n.id));

  // Each subtree is ranked by the whole of what it holds, so the sort applies
  // at every level: the stacks opened against a base branch, the branches
  // themselves, and the PRs stacked on one parent are all ordered by their
  // freshest pull request.
  function buildSubtree(id: string): RankedNode {
    const nodeData = nodeMap.get(id)!;
    const children = (childrenOf.get(id) ?? [])
      .filter((cid) => nodeMap.has(cid))
      .map(buildSubtree)
      .sort(byRecencyDesc);

    return {
      node: {
        data: nodeData,
        children: children.map((c) => c.node),
      },
      recency: Math.max(stateChangeTime(nodeData), ...children.map((c) => c.recency)),
      topNumber: Math.max(
        isPR(nodeData) ? nodeData.number : 0,
        ...children.map((c) => c.topNumber),
      ),
    };
  }

  const rankedRoots = roots.map((r) => buildSubtree(r.id)).sort(byRecencyDesc);

  return { roots: rankedRoots.map((r) => r.node), edgeFlagsMap };
}

// Depth-first, so a stack's PRs come out together and in the order
// buildTrees ranked them.
export function flattenTree(node: LayoutNode): LayoutNode[] {
  return [node, ...node.children.flatMap(flattenTree)];
}

export function nodeWidth(d: GraphNode) {
  return isPR(d) ? PR_WIDTH : BRANCH_WIDTH;
}

export function nodeHeight(d: GraphNode) {
  return isPR(d) ? estimatePRHeight(d) : BRANCH_HEIGHT;
}

export function strokeColor(d: GraphNode): string {
  if (!isPR(d)) return COLORS.branch;
  return d.isDraft ? COLORS.draft : COLORS.ready;
}

export function bgColor(d: GraphNode): string {
  if (!isPR(d)) return COLORS.branchBg;
  return d.isDraft ? COLORS.draftBg : COLORS.readyBg;
}
