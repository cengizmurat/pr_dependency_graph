import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    // The same value the API reports from /api/version (api/_lib/version.ts).
    // When they differ, a newer deploy is live and the tab reloads itself.
    __APP_VERSION__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || "dev"),
  },
  resolve: {
    alias: {
      // The Rare UI components import their helper as "@/lib/utils", the
      // shadcn convention, so the alias is kept rather than rewriting them.
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
