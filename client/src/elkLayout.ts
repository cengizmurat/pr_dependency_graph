// Where every card sits on the graph, worked out by ELK (elkjs).
//
// The graph is a forest: base branches at the root, each with the stacks
// opened against it. buildTrees decides the order — the freshest stack first,
// at every level — and ELK's layered algorithm is told to keep that order, so
// the layout only decides the coordinates, never the ranking.
//
// ELK runs in a web worker, so a large graph is laid out without freezing the
// page. The worker script is about 1.5 MB; it is only fetched the first time a
// graph is laid out.

import ELK from "elkjs/lib/elk-api.js";
import type { ELK as ElkInstance, ElkNode, ElkExtendedEdge } from "elkjs/lib/elk-api.js";
import elkWorkerUrl from "elkjs/lib/elk-worker.min.js?url";
import type { GraphData, GraphNode, EdgeFlags, LayoutNode, Orientation } from "./types";
import { SPACING, PR_WIDTH, PR_HEIGHT } from "./constants";
import { buildTrees, flattenTree, nodeWidth, nodeHeight } from "./graphLayout";

// A card with its top-left corner and size, in graph coordinates.
export interface PlacedNode {
  data: GraphNode;
  x: number;
  y: number;
  width: number;
  height: number;
}

// A dependency, from the node it sits on to the node opened on top of it.
export interface PlacedEdge {
  id: string;
  parent: string;
  child: string;
  flags: EdgeFlags;
}

export interface GraphLayout {
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  width: number;
  height: number;
}

// Ids of the invisible nodes that keep a stack's rows to itself; see below.
const PLACEHOLDER_PREFIX = "placeholder:";

let elk: ElkInstance | null = null;

function getElk(): ElkInstance {
  elk ??= new ELK({ workerUrl: elkWorkerUrl });
  return elk;
}

function layoutOptions(orientation: Orientation): Record<string, string> {
  const isH = orientation === "horizontal";
  const { depth, sibling } = SPACING[orientation];
  // The spacing constants are centre to centre for a PR card; ELK wants the
  // gap between two cards.
  const betweenLayers = depth - (isH ? PR_WIDTH : PR_HEIGHT);
  const betweenSiblings = sibling - (isH ? PR_HEIGHT : PR_WIDTH);
  return {
    "elk.algorithm": "layered",
    "elk.direction": isH ? "RIGHT" : "DOWN",
    "elk.layered.spacing.nodeNodeBetweenLayers": String(betweenLayers),
    "elk.spacing.nodeNode": String(betweenSiblings),
    // Keep the order buildTrees gave the nodes and edges: freshest first.
    "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    "elk.layered.crossingMinimization.forceNodeModelOrder": "true",
    // Centre a parent on the PRs stacked on it, like a tree.
    "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
    // One graph rather than one block per base branch, so every base branch
    // sits in the first column (or row) and the stacks line up across them.
    "elk.separateConnectedComponents": "false",
    "elk.padding": "[top=0,left=0,bottom=0,right=0]",
  };
}

export async function layoutGraph(
  data: GraphData,
  orientation: Orientation,
): Promise<GraphLayout> {
  const { roots, edgeFlagsMap } = buildTrees(data);
  const ordered = roots.flatMap(flattenTree);

  const edges: PlacedEdge[] = [];
  const collectEdges = (node: LayoutNode) => {
    for (const child of node.children) {
      const id = `${node.data.id}->${child.data.id}`;
      edges.push({
        id,
        parent: node.data.id,
        child: child.data.id,
        flags: edgeFlagsMap.get(id) ?? {
          hasConflict: false,
          isMergeable: false,
          reviewStatus: null,
        },
      });
      collectEdges(child);
    }
  };
  roots.forEach(collectEdges);

  // ELK packs a layer as tightly as it can, so a short stack would share its
  // rows with the deeper PRs of the stack next to it — and a PR would read as
  // stacked on the card it happens to sit beside. Each stack has to own its
  // rows (its columns, when vertical) all the way across the graph, which is
  // what the old hand-written tree layout did.
  //
  // So every PR that has nothing stacked on it is followed, in each deeper
  // layer, by an invisible placeholder as tall as the PR (as wide, when
  // vertical), chained to it. The placeholders hold the PR's rows; nothing
  // from another stack can be placed beside it. They are dropped from the
  // result.
  const depthOf = new Map<string, number>();
  const measureDepth = (node: LayoutNode, depth: number) => {
    depthOf.set(node.data.id, depth);
    node.children.forEach((c) => measureDepth(c, depth + 1));
  };
  roots.forEach((r) => measureDepth(r, 0));
  const maxDepth = Math.max(0, ...depthOf.values());

  const isH = orientation === "horizontal";
  const elkNodes: ElkNode[] = [];
  const elkEdges: ElkExtendedEdge[] = edges.map((e) => ({
    id: e.id,
    sources: [e.parent],
    targets: [e.child],
  }));
  for (const n of ordered) {
    const width = nodeWidth(n.data);
    const height = nodeHeight(n.data);
    elkNodes.push({ id: n.data.id, width, height });
    if (n.children.length > 0) continue;
    let previous = n.data.id;
    for (let depth = depthOf.get(n.data.id)! + 1; depth <= maxDepth; depth++) {
      const id = `${PLACEHOLDER_PREFIX}${n.data.id}:${depth}`;
      elkNodes.push(isH ? { id, width: 1, height } : { id, width, height: 1 });
      elkEdges.push({ id: `${previous}->${id}`, sources: [previous], targets: [id] });
      previous = id;
    }
  }

  const graph: ElkNode = {
    id: "root",
    layoutOptions: layoutOptions(orientation),
    children: elkNodes,
    edges: elkEdges,
  };

  const result = await getElk().layout(graph);

  const byId = new Map(ordered.map((n) => [n.data.id, n.data]));
  const nodes: PlacedNode[] = (result.children ?? [])
    .filter((c) => byId.has(c.id))
    .map((c) => ({
      data: byId.get(c.id)!,
      x: c.x ?? 0,
      y: c.y ?? 0,
      width: c.width ?? 0,
      height: c.height ?? 0,
    }));

  return {
    nodes,
    edges,
    width: result.width ?? 0,
    height: result.height ?? 0,
  };
}
