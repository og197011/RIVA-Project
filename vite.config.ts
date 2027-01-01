// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const previewBranch = process.env["BRANCH"] ?? "";
const previewLabel =
  previewBranch === "ai-prototype" || previewBranch === "riva-ai-version-2"
    ? "RIVA AI Version 2"
    : previewBranch === "deployment.7"
      ? "Deployment.7 — RIVA Final Repair.7"
      : previewBranch === "deployment.6"
        ? "Deployment.6 — RIVA Final Repair.6"
        : previewBranch === "deployment.5"
          ? "Deployment.5 — RIVA Final Repair.5"
          : previewBranch === "deployment.4"
            ? "Deployment.4 — RIVA Final Repair.4"
            : previewBranch === "deployment.3"
              ? "Deployment.3 — RIVA Final Repair.3"
              : previewBranch === "deployment.2"
                ? "Deployment.2 — RIVA Final Repair.2"
                : "";

export default defineConfig({
  vite: {
    define: {
      "import.meta.env.VITE_RIVA_PREVIEW_LABEL": JSON.stringify(previewLabel),
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
