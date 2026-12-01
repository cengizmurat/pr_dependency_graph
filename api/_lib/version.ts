import type { VercelResponse } from "@vercel/node";

// The version of the code this function runs. Vercel sets the commit SHA at
// build time and at runtime, and the client bundle bakes in the same value
// (see client/vite.config.ts), so the two can be compared. Outside Vercel
// there is no SHA, and "dev" tells the client to skip the comparison.
export const BACKEND_VERSION = process.env.VERCEL_GIT_COMMIT_SHA || "dev";

export const VERSION_HEADER = "X-App-Version";

export function setVersionHeader(res: VercelResponse): void {
  res.setHeader(VERSION_HEADER, BACKEND_VERSION);
}
