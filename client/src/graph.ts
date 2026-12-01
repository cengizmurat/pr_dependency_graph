import type { GraphQLPullRequest, GraphData, GraphNode, GraphEdge, BranchNode, EdgeReviewStatus } from "./types";

function branchNode(name: string, owner: string, repo: string): BranchNode {
  return {
    type: "branch",
    id: `branch-${name}`,
    name,
    url: `https://github.com/${owner}/${repo}/tree/${name}`,
  };
}

function reviewStatusFromDecision(
  reviewDecision: string | null,
): EdgeReviewStatus {
  if (reviewDecision === "CHANGES_REQUESTED") return "changes_requested";
  if (reviewDecision === "APPROVED") return "approved";
  return null;
}

// The graph is drawn in stack order rather than in the order the PRs arrive
// in; that ordering needs the stacks assembled, so it lives in buildTrees.
export function buildDependencyGraph(
  prs: GraphQLPullRequest[],
  owner: string,
  repo: string,
): GraphData {
  const headBranchToPR = new Map<string, GraphQLPullRequest>();
  for (const pr of prs) {
    if (pr.headRefName !== pr.baseRefName) {
      headBranchToPR.set(pr.headRefName, pr);
    }
  }

  const nodes: GraphNode[] = prs.map((pr) => ({
    type: "pr" as const,
    id: `pr-${pr.number}`,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    author: pr.authorLogin,
    avatarUrl: pr.authorAvatarUrl,
    baseBranch: pr.baseRefName,
    headBranch: pr.headRefName,
    isDraft: pr.isDraft,
    labels: pr.labels,
    createdAt: pr.createdAt,
    stateChangedAt: pr.stateChangedAt,
    additions: pr.additions,
    deletions: pr.deletions,
    reviewers: pr.reviewers,
    reviewDecision: pr.reviewDecision,
    commentCount: pr.commentCount,
    details: pr.details,
    stack: pr.stack,
  }));

  const edges: GraphEdge[] = [];
  const branchNodes = new Map<string, GraphNode>();

  for (const pr of prs) {
    const hasConflict = pr.mergeable === "CONFLICTING";
    const isMergeable = pr.mergeStateStatus === "CLEAN";
    const reviewStatus = reviewStatusFromDecision(pr.reviewDecision);
    const dependency = headBranchToPR.get(pr.baseRefName);
    if (dependency && dependency.number !== pr.number) {
      edges.push({
        source: `pr-${dependency.number}`,
        target: `pr-${pr.number}`,
        hasConflict,
        isMergeable,
        reviewStatus,
      });
    } else {
      const branchId = `branch-${pr.baseRefName}`;
      if (!branchNodes.has(branchId)) {
        branchNodes.set(branchId, branchNode(pr.baseRefName, owner, repo));
      }
      edges.push({
        source: branchId,
        target: `pr-${pr.number}`,
        hasConflict,
        isMergeable,
        reviewStatus,
      });
    }
  }

  nodes.push(...branchNodes.values());

  return { nodes, edges, owner, repo };
}

// The graph with only the given pull requests left on it — what the "Filtered
// out PRs: Hidden" setting draws, so the PRs a filter kept are laid out on
// their own rather than faded in place among the ones it dropped.
//
// A dependency leaves with either of its ends. A kept PR whose parent PR was
// dropped is hung on a chip for the branch it is opened against instead, so it
// still says what it targets. This matters most for a long-lived branch like
// `staging`: while a "staging → main" release PR is open, the PRs opened
// against `staging` are stacked on that release PR, and when a filter drops it
// (an author filter, say, since a bot usually opens it) they would otherwise
// lose their base branch and float free at the start of the graph.
//
// Keeping nothing would leave an empty page to look at, so a set that matches
// no PR on the graph gives the graph back whole.
export function restrictGraphToPRs(
  data: GraphData,
  prNumbers: ReadonlySet<number>,
): GraphData {
  const kept = new Set<string>();
  for (const node of data.nodes) {
    if (node.type === "pr" && prNumbers.has(node.number)) kept.add(node.id);
  }
  if (kept.size === 0) return data;

  const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
  const branches = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  for (const edge of data.edges) {
    if (!kept.has(edge.target)) continue;
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target || target.type !== "pr") continue;

    if (source.type === "branch") {
      branches.set(source.id, source);
      edges.push(edge);
    } else if (kept.has(source.id)) {
      edges.push(edge);
    } else {
      const branch =
        nodeById.get(`branch-${target.baseBranch}`) ??
        branchNode(target.baseBranch, data.owner, data.repo);
      branches.set(branch.id, branch);
      edges.push({ ...edge, source: branch.id });
    }
  }

  return {
    ...data,
    nodes: [
      ...data.nodes.filter((n) => n.type === "pr" && kept.has(n.id)),
      ...branches.values(),
    ],
    edges,
  };
}
