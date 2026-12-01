/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GITHUB_OAUTH_CLIENT_ID?: string;
  /** @deprecated kept for backwards compatibility with the old GitHub-App env var name. */
  readonly VITE_GITHUB_APP_CLIENT_ID?: string;
}

/** Commit SHA of this build on Vercel, or "dev" anywhere else. */
declare const __APP_VERSION__: string;

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
