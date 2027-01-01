<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## RIVA Continuation Rules

- **Active development branch:** `ai-prototype` (layered on top of `Final Repair.7` / `deployment.7`).
- **Protected branches & PR (do not modify, merge, or force-push):** `main`, `gemini_flash_lite_integration`, `deployment.2` through `deployment.7`, and PR #1 (`qa/root-cause-fixes`).
- **Approvals:** Do not push, merge, deploy, rewrite published Git history, or access credentials without explicit user approval.
- **Package manager & checks:** Use Bun (`bun install --frozen-lockfile`, `bun run dev`, `bun run build`) and `bunx tsc --noEmit`.
- **QA artifacts:** Keep `RIVA_QA/` on disk and ignored via `.gitignore` (do not stage or commit its files or Chrome CDP profiles).
- **Gemini free-tier quota:** Prefer mocked provider tests, local routing/context/security checks, and error/circuit-breaker tests. Never run bulk tests against the live Gemini API.
- **Historical assets:** Do not modify n8n workflows `jsrtESRRDmjoBfcE` or `uP8GT0GZSUiKs0ml`, or overwrite historical KB V3 (`datasets/normalized_institutional_kb_v3.json`).

