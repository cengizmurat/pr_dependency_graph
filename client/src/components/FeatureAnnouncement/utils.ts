// localStorage key holding the highest feature-announcement version the user
// has already seen. When the key is absent (a brand-new / pre-existing user)
// no announcement is shown; the current version is recorded immediately so
// they are only notified about features released from then on.
export const SEEN_FEATURE_VERSION_KEY = "pr-graph-seen-feature-version";

export interface FeatureAnnouncement {
  version: number;
  title: string;
  description: string;
  date: string;
}

// To announce a newly released feature, prepend an entry whose `version` is
// strictly greater than every existing one. Returning users whose stored
// version is lower see the popup once, after which it is marked as seen.
export const FEATURE_ANNOUNCEMENTS: FeatureAnnouncement[] = [
  {
    version: 19,
    title: "See what changed since you last looked",
    description:
      "The graph now shows what changed when you come back to it. When the PRs refresh while you are on another tab or window, the graph waits. When you come back, the PRs about to change or leave glow for 3 seconds. Then the ones that left fade out, the others move to their new places, and new PRs grow in, each stack from its base up. A refresh no longer changes your zoom or position.",
    date: "2026-12-01",
  },
  {
    version: 18,
    title: "See when the graph was last updated",
    description:
      "Pull requests now refresh every 15 minutes even while the tab is in the background, and a tab left open past midnight keeps finding the new ones. Next to the PR count, the header shows when the list was last updated, such as \"Updated 3 min ago\", and \"Updating…\" while it fetches. If an update fails, the label turns red and shows how old the data on screen is. Hover over it to see the exact time.",
    date: "2026-11-27",
  },
  {
    version: 17,
    title: "See where your CI time goes",
    description:
      "The Workflows tab now opens on \"CI time usage\": every workflow ranked by the runner time its jobs used over the last 24 hours, 7 days or 30 days. Click a workflow to see which of its jobs cost the most, or switch to \"By job\" to rank every job of the repository. The branch filter applies here too.",
    date: "2026-11-09",
  },
  {
    version: 16,
    title: "Team review requests count as yours",
    description:
      "A pull request that asks one of your teams for a review now shows the team on its card, and counts as asking you: the reviewer filter and the \"Requested reviews\" shortcut find it. To count only the PRs that ask you by name, set \"Team review requests\" to \"Ignored\" in Settings. Seeing teams needs a new GitHub permission, so sign out and in again if you signed in before.",
    date: "2026-10-08",
  },
  {
    version: 15,
    title: "PR sizes leave out generated files",
    description:
      "A card's +/− no longer counts files your .gitattributes marks linguist-generated. To turn this off, set \"Generated files\" to \"Counted\" in Settings.",
    date: "2026-09-29",
  },
  {
    version: 14,
    title: "A fresh look for the app",
    description:
      "The tab bar and the PR counter in the header have been rebuilt with animated components, and the loading screens, the workflows list and the Folder churn tab picked up matching pieces. Every animation respects your reduced-motion setting.",
    date: "2026-09-20",
  },
  {
    version: 13,
    title: "Take the filtered-out PRs off the graph",
    description:
      "Settings has a new \"Filtered-out PRs\" row. On \"Faded\", the default, a PR your filters leave out stays drawn and dimmed in the stack it belongs to. Switch it to \"Hidden\" and those PRs come off the graph, so only what matched is laid out — a much smaller graph to read on a busy repository.",
    date: "2026-09-04",
  },
  {
    version: 12,
    title: "Filter pull requests by label",
    description:
      "A new label dropdown in the header narrows the graph to the pull requests carrying the labels you pick. Every label in play is listed with its colour and how many PRs wear it, and picking several keeps the PRs that carry any of them. The choice is kept in the page URL, so a labelled view can be bookmarked or shared.",
    date: "2026-09-04",
  },
  {
    version: 11,
    title: "See which folders change most often",
    description:
      "A new Folder churn tab ranks every folder of the repository by how often it is modified over an interval you pick. Type a path to drill into its subfolders, switch between commits, files and lines, and click a bar to plot that folder over time.",
    date: "2026-08-14",
  },
  {
    version: 10,
    title: "Card age tracks the draft/ready switch",
    description:
      "The time on a pull request card is now how long it has been in its current state, not how long ago it was opened: a PR that sat in draft for three days and was made ready ten minutes ago reads \"10m ago\".",
    date: "2026-08-10",
  },
  {
    version: 9,
    title: "Focus on a stack of PRs, and share it",
    description:
      "The eye button on a pull request card zooms the graph onto that PR and the ones stacked on top of it. You can also share this view to share a specific stack of PRs to your teammates!",
    date: "2026-08-06",
  },
  {
    version: 8,
    title: "GitHub Stacks are recognized",
    description:
      "A pull request in a GitHub stack now shows a stack badge with its layer, such as \"2/3\".",
    date: "2026-08-06",
  },
  {
    version: 7,
    title: "Filter pull requests by reviewer",
    description:
      "A new reviewer dropdown next to the author filter narrows the graph to the pull requests assigned to the reviewers you pick.",
    date: "2026-08-03",
  },
  {
    version: 6,
    title: "Browse GitHub Actions workflows and run timelines",
    description:
      "A new tab bar at the top of the page switches between the PR dependency graph and a Workflows view. Pick a workflow to list its recent runs, then pick a run to see a Gantt-style timeline of every job and step, including time spent waiting for a runner.",
    date: "2026-07-31",
  },
  {
    version: 5,
    title: "Filter pull requests by your review state",
    description:
      "Pick one or more review states (Review requested, Approved, Changes requested, Commented, Dismissed) in the header to narrow the graph to PRs where you are involved as a reviewer. Two shortcut buttons next to the legend jump straight to \"Requested reviews\" or \"My PRs\".",
    date: "2026-07-07",
  },
  {
    version: 4,
    title: "Focus on PRs waiting for your review",
    description:
      "The graph is now split into two tabs: pull requests that have requested your review, and everything else.",
    date: "2026-07-07",
  },
  {
    version: 3,
    title: "Pull requests refresh automatically",
    description:
      "The graph now refreshes on its own every 15 minutes, so open pull requests stay up to date without reloading the page.",
    date: "2026-05-21",
  },
  {
    version: 2,
    title: "Your filters are remembered",
    description:
      "Your author and PR status (Ready/Draft) selections are now kept in the page URL, so they're restored after a refresh and you can bookmark or share a filtered view.",
    date: "2026-05-21",
  },
  {
    version: 1,
    title: "Filter pull requests by status",
    description:
      "Use the new status dropdown in the menu (top right corner) to focus on Ready or Draft pull requests.",
    date: "2026-05-19",
  },
];

export const CURRENT_FEATURE_VERSION = FEATURE_ANNOUNCEMENTS.reduce(
  (max, f) => Math.max(max, f.version),
  0,
);

// Returns the highest feature version the user has acknowledged, or null when
// nothing is stored yet (a first-time / pre-existing user).
export function getSeenFeatureVersion(): number | null {
  try {
    const stored = localStorage.getItem(SEEN_FEATURE_VERSION_KEY);
    if (stored === null) return null;
    const parsed = parseInt(stored, 10);
    return isNaN(parsed) ? null : parsed;
  } catch {
    return null;
  }
}

export function setSeenFeatureVersion(version: number): void {
  try {
    localStorage.setItem(SEEN_FEATURE_VERSION_KEY, String(version));
  } catch {
    // localStorage unavailable (e.g. private mode); notifications won't persist.
  }
}
