import type { VercelRequest, VercelResponse } from "@vercel/node";
import { BACKEND_VERSION, setVersionHeader } from "./_lib/version.js";

// Tells the client which version is deployed, so a tab that loaded an older
// bundle can reload itself.
export default function handler(req: VercelRequest, res: VercelResponse): void {
  setVersionHeader(res);
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }

  // A cached answer would hide a new deploy, which is the one thing this
  // endpoint exists to show.
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ version: BACKEND_VERSION });
}
