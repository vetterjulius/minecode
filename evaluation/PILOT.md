# Pilot guide

Goal of the pilot: not a result, but estimates of effort, spread and effect size, and a test of the harness under real conditions. Scope: tasks `t01-support-desk` and `t02-team-polls`, conditions A and B, one tool (Antigravity CLI), 2 runs per cell. Condition C waits until a starter template is chosen. Fall back to another tool (GitHub Copilot, opencode) only if the first one is unstable; record the tool per run and never mix tools within a comparison.

Task reviews (`review.md`) are still pending, so treat pilot data as preliminary.

## Setup once

1. Install Minecode's MCP server for condition B: `pnpm install && pnpm build` in this repository.
2. Use absolute paths in the file below (no `~`, no relative paths): the entries are started without a shell, so `~` is not expanded. If `node` is not found (for example with nvm), use the output of `which node` as `command`. Register it in the shared Antigravity file `~/.gemini/config/mcp_config.json` (only for condition B sessions; remove or set `"disabled": true` for condition A so the agent cannot see it):

```json
{
  "mcpServers": {
    "minecode": {
      "command": "node",
      "args": ["<repo>/composition-engine/apps/mcp-server/dist/main.js"],
      "env": {
        "MINECODE_FEATURES_DIR": "<repo>/composition-engine/features",
        "MINECODE_PROJECT_DIR": "<repo>"
      }
    }
  }
}
```

3. In a fresh Antigravity session, ask the agent which MCP servers it has. In B it must list `minecode`; in A it must not.

## One run

Use an empty directory per run (`runs/<task>-<condition>-<n>/ws`). Do not let the agent see this repository's `evaluation/` folder.

1. Create the record: `pnpm eval new-run --task evaluation/tasks/t01-support-desk --condition B --tool antigravity-cli --model <model shown by the tool> --out runs/t01-B-1/record.json`
2. Print the prompt: `pnpm eval prompt evaluation/tasks/t01-support-desk` and paste exactly that text, nothing else. Condition B adds one sentence to the start: "You have a tool called minecode available." Condition A adds nothing.
3. Let the agent work within the limits in `task.yaml` (turns, minutes). Note turns, minutes and any manual intervention in the record. Do not help with hints.
4. Score: `pnpm eval score runs/t01-B-1/record.json --workspace runs/t01-B-1/ws --build`
5. Acceptance: `pnpm eval acceptance runs/t01-B-1/record.json --workspace runs/t01-B-1/ws --task evaluation/tasks/t01-support-desk`
6. Follow-up: copy `ws` to `ws-before`, print `pnpm eval prompt <task> --follow-up`, paste it in the same session, then
   `pnpm eval follow-up runs/t01-B-1/record.json --before runs/t01-B-1/ws-before --after runs/t01-B-1/ws` and the acceptance command again with `--follow-up`.

## Order and analysis

Interleave over time: A1, B1, A2, B2 per task, not all A then all B (quotas and models change). Afterwards: `pnpm eval validate-records runs && pnpm eval analyze runs --treatment B`.

Look at: acceptance passed, tenant leaks, security findings, turns and minutes, follow-up diff size. With 2 runs per cell the statistics are only descriptive.

## Known limits

- t02 has no way to add a teammate, so only single-member and cross-team isolation is checked.
- The acceptance plane is PostgreSQL plus PostgREST plus a JWT gateway, not full Supabase.
- If the tool refuses to run in a directory outside its workspace, run the harness commands yourself; the harness never needs the tool.
