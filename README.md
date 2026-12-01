# PR Dependency Graph

A React application that visualizes pull request dependency graphs for GitHub repositories. It detects stacked PRs (where one PR's base branch is another PR's head branch) and draws them as an interactive directed acyclic graph with React Flow.

![Example](./example.svg)

## Quick Start

### Docker

```bash
docker compose up
# Open http://localhost:8000
```

### Bash

```bash
cd client
npm install
npm run dev
# Open http://localhost:5173
```

Go to your browser, sign in with GitHub (or paste a personal access token in the Advanced section), then enter a repository in `owner/repo` format.

## UI Components

The tab bar, the rolling PR count in the header, the announcement pager, the
loading orbs, the workflows list and the folder on the churn tab are built
from [Rare UI](https://rareui.com) components (MIT, by
Swami Malode). They are copied into `client/src/components/ui/` the shadcn
way, so the code is part of this repository: the Next.js imports are swapped
for react-router, and every colour they paint with resolves to the app's own
theme variables through the `@theme` block in `client/src/index.css`, so the
components follow the light/dark switch like the rest of the page. Tailwind
CSS v4 and Motion were added for them; the rest of the app keeps its inline
styles. Every animation in these components honours `prefers-reduced-motion`.

| Component | Where it is used |
| --- | --- |
| Gooey Nav | The Pull requests / Workflows / Folder churn tab bar |
| Animated Counter | The `N of M open PRs` count, the churn stat tiles and the fetch progress |
| Step Player | The pager of the new-feature popup |
| Matrix Orb | The loading state of the graph and of the sign-in callback |
| Fluid Orb | The home page |
| Hook Sidebar | The workflows list, with a run list opening under the selected workflow |
| Folder Component | The churn tab before anything has been fetched |

New announcements go in `client/src/components/FeatureAnnouncement/utils.ts`;
returning users see each unread one once, as a popup.

## How It Works

1. Sign in with GitHub via the OAuth App web flow (or paste a personal access token under "Advanced").
2. Enter a GitHub `owner/repo`.
3. The app fetches all open PRs directly from the GitHub GraphQL API.
4. Stacked PR dependencies are detected: if PR-B's base branch matches PR-A's head branch, PR-B depends on PR-A.
5. PRs belonging to a native GitHub stack also carry their stack membership, read from the `stack` and `stackEntry` fields on the GraphQL `PullRequest` type. A stack badge on the card shows the PR's layer, e.g. `2/3`. GitHub rejects the update-branch endpoint for a stacked PR — a stack is rebased as a whole, and only the PR's own "Rebase Stack" button or `gh stack rebase` can ask for that — so the update badge opens the pull request instead. Repositories without GitHub's stacked pull requests are unaffected: the fields are dropped from the query and the branch heuristic above still applies.
6. The graph is laid out by elkjs and drawn with React Flow, with clickable PR nodes. See [How the Graph Is Drawn](#how-the-graph-is-drawn).
7. Teams asked for a review show on the card next to the people. A PR that asks a team counts as asking each member of it, so the reviewer filter and the "Requested reviews" shortcut find it for them. To count only the people asked by name, set "Team review requests" to "Ignored" in Settings. Reading teams needs the `read:org` scope: the sign-in asks for it, and a personal access token needs it too. Without it the teams are left out and everything else still works. If you signed in before this change, sign out and in again to grant it.

## How the Graph Is Drawn

Three libraries share the work:

| Library | What it does |
| --- | --- |
| [React Flow](https://reactflow.dev) (`@xyflow/react`) | The canvas: pan, zoom, and the PR cards and branch chips as custom nodes. A card is read-only: a click opens the PR, and a drag anywhere, cards included, pans the view. |
| [elkjs](https://github.com/kieler/elkjs) | Places the nodes, with ELK's layered algorithm. The order of the stacks (freshest first) is still decided by the app; ELK is told to keep it and only decides the coordinates. It runs in a web worker, loaded the first time a graph is drawn. |
| [Motion](https://motion.dev) | Animates the nodes, slowly enough to follow. A new stack grows from its base: the PR opened against the base branch first, then each PR stacked on it. Cards glide to their new place when the layout changes, and fade back and forth with the filters. |

The graph shows what changed when you are there to see it. A refresh that
lands while the window does not have focus (the 15-minute refresh in a
background tab, or a window behind another one) is held back until the window
gets focus. Then it plays in steps:

1. The cards about to change state (draft or ready, a new review state, a
   conflict, falling behind) or to leave the graph glow for 3 seconds.
2. The cards that leave fade out, and their places stay empty for a moment.
3. The other cards slide into the empty places, the changed cards take their
   new state, and new cards grow in, stack by stack.

From the fade-out to the end of the slide, a removal takes about 3 seconds.

A refresh never changes the zoom or the position you chose. The view zooms to
fit only on the first load, and when you change the filters, the focused PR,
the orientation or the filtered-out setting.

These animations always run: unlike the Rare UI components, the graph does
not follow `prefers-reduced-motion`.

## Folder Churn Counts Commits, Not Lines

The Folder churn tab answers how *often* an area of the repository changes. A
folder is modified by a commit when any file under it appears in that commit's
diff, and it counts **once** for that commit however deep the change sat or how
many of its files moved. Nested directories fold into the folder being listed:
inside `src/`, a commit touching both `src/mastra/tools` and `src/mastra/db`
counts once for `mastra`.

Type a path to drill in — `src/` lists the folders under `src`, `src/mastra/`
goes deeper, and an empty box means the repository root. `src`, `/src`, `./src/`
and `src//` all name the same folder, and a leading dot is kept, so `.github` is
a folder like any other. Files sitting directly in the folder rather than in a
subfolder get their own bucket, `(root files)` at the root and `(direct files)`
deeper down. A folder that no longer exists at the branch tip is badged `GONE`
rather than hidden — it was real churn at the time.

The box completes from every directory the history knows about, listed
top-down rather than as one flat alphabet: shallowest folders first, and within
each level the ones still at the branch tip ahead of the ones that only live in
the history, which are marked `(gone)`. Picking one fills in its plain path —
the marker is a label, never part of what you typed.

Two folder views are not a breakdown of each other. A change to
`src/mastra/tools/x.ts` counts for `src` at the root and for `mastra` inside
`src/`; they overlap rather than partition, and they are not meant to add up.
The trend chart is a set of separate lines for the same reason: one commit
touches several folders, so stacking them would draw a total that does not
exist. A colour belongs to a folder from the moment it joins the chart until it
leaves it, so changing the interval, branch, measure or bucket size never
repaints a line that is already drawn.

Merge commits are skipped: their file changes are already attributed to the
commits they bring in, so counting both would double every folder they pass
through. Renames are counted as a change to the folder the file left as well as
the one it joined.

### Nothing Is Read Until You Ask

The tab never fetches on its own. Under the controls sits a button saying
exactly what pressing it will cost — `Fetch 48 commits` — with the count beside
it, and until it is pressed not a single commit has been read.

That count is re-derived whenever an input that changes it is touched. It costs
one GraphQL request: the history query reports a `totalCount` for the branch,
interval and folder in one go. A second, bounded pass in the background walks
the commit list and subtracts what the cache already holds, so the button
settles on the number of requests that will actually reach GitHub rather than
the number of commits in the window. Where a window is all cache, it opens on
its own — there is nothing to ask about.

The estimate is weighed against what is left of the hourly budget, shown beside
it: how many requests remain of the limit, when the window resets and how long
that is. The first reading comes from `GET /rate_limit`, an endpoint that is
itself free. After that the counter follows the fetch request by request,
because every REST response states the budget it was charged against — so
watching it move costs nothing. It is picked out in a warning colour whenever
what remains cannot cover what is pending, and the same figure sits next to the
progress bar while commits are being read.

Once running, the charts are built from whatever has arrived, growing as
commits land, with a progress strip above them saying how much is still to
come. If the budget runs out mid-fetch, the reading stops there rather than
retrying into a wall an hour wide, and everything read so far stays on screen.

### A Folder Narrows the Fetch, Not Just the View

The folder box scopes the history query itself. GitHub's `history` connection
takes a `path`, so asking about `client/src/hooks` reads the commits that
touched that folder rather than every commit in the repository — on this
repository that is 3 requests instead of 48, and the saving grows with the size
of the repository relative to the folder.

The filter carries git's own path-filtering semantics, which simplify history
rather than walking every ancestor: where a merge is TREESAME to one parent,
git follows only that parent. A merge-heavy history can therefore report
slightly fewer commits for a path than `git log --full-history` would. Both
agree on ordinary histories, and a scoped view is self-consistent either way.

### Where the numbers come from

GitHub's GraphQL API has no field for the files a commit touched — `Commit`
carries additions, deletions and a changed-file count, but no diff — so the file
list comes from `GET /repos/{owner}/{repo}/commits/{sha}`, one request per
commit. GraphQL does the cheap half: the branch list, and the history query
above.

Nothing is ever fetched twice. A commit's diff cannot change, so the interned
per-commit records are kept in IndexedDB keyed by SHA, written incrementally as
they arrive and flushed when the page is hidden, so even an interrupted run
keeps what it read. The cache is per repository rather than per branch or
interval, so widening a window, switching branches or coming back tomorrow costs
only the commits that are genuinely new — and picking up after a rate-limit
reset fetches only the remainder. Commit dates are stored as days since the unix
epoch, so switching branches does not invalidate a selected date range, and
every folder prefix, time bucket and measure is recomputed in the browser
without refetching. (Where IndexedDB is unavailable, a capped `localStorage`
cache stands in.)

## Card Age Is Time in the Current State

The `x ago` on a pull request card is how long the PR has been draft or ready,
not how long ago it was opened. It comes from the PR's latest "ready for review"
or "convert to draft" timeline event, falling back to the creation time for a PR
that never switched — so a pull request that sat in draft for three days and was
made ready ten minutes ago reads `10m ago`. Hovering the age gives both dates.

The graph orders its cards by that same timestamp, freshest first. A stack is
ranked by its most recently changed pull request wherever in the stack that PR
sits, not by the one at the bottom: a top layer going ready for review brings
the whole stack forward. The rule applies at every level — the stacks opened
against a base branch, the base branches themselves, and the PRs stacked on one
parent. Stacks that changed at the same moment fall back to PR number, so the
order holds still across the automatic refresh.

## Filters Highlight, They Don't Hide

The author, reviewer, label, status and review-state filters — and the shortcut
buttons beside the legend — never take pull requests off the graph. Every open
PR in the date range stays drawn, with its dependencies intact; the ones a
filter keeps are shown at full strength and the rest fade back. So narrowing to
one author still shows their PRs in the context of the stacks they sit in, and
the header reads `2 of 5 open PRs`.

The author, reviewer and label menus each keep a pull request that matches any
one of the values picked in them, so adding a second value widens that filter.
Different menus narrow each other, though: an author and a label together mean
that author's PRs carrying that label. Every menu lists what picking each of its
values would actually leave on screen, counted with the other filters already
applied — the label menu is built from the labels the loaded PRs carry, not from
the repository's whole label list, so a label nobody has used never appears.

Focusing a PR works the same way and composes with the filters: a PR is picked
out when it satisfies both, so filtering inside a focused stack narrows that
stack instead of reaching back out into the rest of the graph.

### Unless You Ask Them To

Settings carries a **Filtered-out PRs** row with two values. `Faded` is the
behaviour above, and the default. `Hidden` takes the PRs a filter leaves out
off the graph rather than dimming them: only what matched is laid out, so the
graph is as small as the filter has made it — which is the point on a busy
repository, where the stacks around a match are not what you came to look at.
The choice is remembered in the browser, like the other Settings rows.

Hiding drops a dependency along with either of its ends, so a PR whose parent
was filtered out is drawn on its own rather than under a card that is no longer
there. The base branch chips below the PRs that stayed are kept — a PR still
has to say what it is opened against — and a filter that matches nothing gives
the whole graph back instead of an empty page. Focusing is untouched by the
setting: the graph around a focused stack is context, and it fades either way.

### Shortcut Links Resolve to Whoever Opens Them

A shortcut can be linked to by name alone —
`https://<host>/owner/repo?shortcut=requested` or `?shortcut=mine` — without
spelling out the filters behind it. Those depend on who is looking, so the app
fills them in once it knows: `requested` becomes the reviewer set to you plus
`reviewState=REQUESTED`, `mine` becomes the author set to you. The address bar
is rewritten to the full filter set and the shortcut button lights up, exactly
as if it had been clicked.

Following such a link without being signed in sends you to the home page to
authorize, and back to the link afterwards — filters intact, resolved to your
account rather than the sharer's.

## Sharing a Stack of PRs

Every pull request card carries an eye badge that focuses the graph on that PR
and the PRs stacked on top of it: the stack is framed and the rest of the graph
fades back, and the page address becomes `https://<host>/owner/repo?pr=123`.
The banner above the graph names the focused PR, offers to copy that link so it
can be shared, and leads back to the full view. Opening the link elsewhere
reproduces the same focused view.

The same view can be reached without a link: paste a pull request URL
(`https://github.com/owner/repo/pull/123`) or type `owner/repo#123` into the
repository box on the home page.

Links are deliberately free of filters, so the recipient sees the stack rather
than the sharer's narrowed view. If the focused PR was opened before the
reader's default date range, the range is widened to the day it was opened so
the stack still loads; a PR that is closed, outside the reader's filters or
nonexistent is reported in the banner instead.

## Open Tabs Pick Up a New Deploy

The API reports which version is deployed: `GET /api/version` returns
`{ "version": "<commit SHA>" }`, and every API response carries the same value
in an `X-App-Version` header. The client bundle is built with the same commit
SHA, so the two can be compared.

An open tab asks for the version when it loads, every five minutes, and when it
comes back into view. If the versions differ, the tab reloads:

- right away on load, or when the viewer returns to the tab;
- otherwise when the viewer next switches away, so the page does not change
  while they are reading it.

Each new version gets one reload per tab. If the reload still brings back a
bundle that does not match, the tab stays as it is rather than reloading again.
Outside Vercel there is no commit SHA, both sides report `dev`, and the check is
off.
