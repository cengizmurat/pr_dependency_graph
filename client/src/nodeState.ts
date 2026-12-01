// What a PR card shows about the PR's state, so a refresh can tell which cards
// changed and the graph can draw the eye to them.
//
// A part that is still loading is left out (undefined) rather than read as a
// value: a PR's reviews coming in for the first time is not a change of state,
// only the card filling in.

import type { EdgeFlags, PRNode } from "./types";
import { prReviewState, type PRReviewState } from "./reviewState";

export interface PRVisibleState {
  draft: boolean;
  review: PRReviewState | undefined;
  conflict: boolean;
  mergeable: boolean;
  behind: boolean | undefined;
}

export function prVisibleState(pr: PRNode, flags: EdgeFlags | undefined): PRVisibleState {
  const reviewsLoaded =
    pr.details.reviews !== "loading" &&
    pr.details.opinionatedReviews !== "loading" &&
    pr.details.reviewRequests !== "loading" &&
    pr.details.teamReviewRequests !== "loading";
  return {
    draft: pr.isDraft,
    review: reviewsLoaded ? prReviewState(pr) : undefined,
    conflict: flags?.hasConflict ?? false,
    mergeable: flags?.isMergeable ?? false,
    behind: pr.behindBy === undefined ? undefined : pr.behindBy > 0,
  };
}

// True when a part both states know about differs.
export function stateChanged(before: PRVisibleState, after: PRVisibleState): boolean {
  return (Object.keys(after) as (keyof PRVisibleState)[]).some(
    (key) =>
      before[key] !== undefined && after[key] !== undefined && before[key] !== after[key],
  );
}
