---
title: Triggers
order: 3
summary: Four ways to invoke a registered pipeline — GitHub label, @mention comment, HTTP/curl request, or chat/MCP command.
status: stable
implements:
  workflows: []
  skills: []
  dependencies: ["express"]
  integrations: [github-app]
runWith:
  - "Boot the engine with createServer(config, handlers) and POST to /trigger, /webhook/github, or /webhook/mcp."
tradeoffs:
  - "Label and mention events fire the pipeline natively from each managed repo's own caller workflow, so the engine's /webhook/github endpoint only observes and logs them — it never re-dispatches, avoiding double-fires."
notes:
  - kind: note
    body: "Every trigger source resolves to the same registered pipeline via the registry, so a pipeline can be reachable by any combination of label, mention, HTTP, and chat without changing handler code."
---

## What it does

A pipeline is never invoked by name in code — the engine receives an event, matches it against the registry (`pipelines.yaml`), and runs the resolved pipeline's handler. There are four trigger sources, each normalized into a common `JobPayload` (or handler call) carrying `pipeline`, `action`, `repo`, `requestedBy`, a `source` tag, and a fresh `correlationId`:

- **GitHub label** (`source: "label"`) — applying a configured label to an issue.
- **@mention comment** (`source: "mention"`) — an allowlisted commenter posting a configured mention phrase.
- **HTTP/curl** (`source: "curl"`) — a `POST /trigger` request from any script or tool.
- **Chat/MCP command** (`source: "chat"`) — an MCP `run_pipeline` tool call forwarded to `POST /webhook/mcp`.

## How it works

**Label and mention** flow through GitHub webhooks to `POST /webhook/github` on the Express server (`src/server.ts`), which is guarded by `githubWebhookAuth(config.githubWebhookSecret)` — HMAC signature verification over the raw request body, which the JSON middleware captures via its `verify` hook (`rawBody`). On an `issues` event, `parseLabelEvent` (`src/triggers/github_label.ts`) checks `action === "labeled"` and calls `matchLabel` to resolve the pipeline and action from the label name. On an `issue_comment` event, `parseMentionEvent` (`src/triggers/github_mention.ts`) checks `action === "created"`, resolves via `matchMention`, then rejects any commenter not in the allowlist (`isAllowedMentionAuthor`) before honoring it. Both adapters are observability-only: the actual run is fired by the managed repo's own caller workflow (`on: issues` / `on: issue_comment`), so the engine just logs the matched job rather than re-dispatching it.

**HTTP** hits `POST /trigger`, guarded by `sharedSecretAuth(config.sharedSecret)` middleware, then `handleHttpTrigger` (`src/triggers/http_api.ts`). The zod-validated body names a `pipeline` (or a `httpKind` matched via `matchHttpKind`), an `action`, `requestedBy`, and a free-form `input` bag. The endpoint is generic: it looks up the pipeline's handler and calls `handler.run(...)`, letting the handler's own schema interpret `input`. It maps the result to a status code (`202` dispatched, `502` error, `200` otherwise).

**Chat/MCP** hits `POST /webhook/mcp`, also guarded by `sharedSecretAuth`, handled by `handleChatCommand` (`src/triggers/chat_command.ts`). Its `run_pipeline` tool resolves the pipeline via `matchChatTool` (a `triggers.chat_tool` alias) with a fallback to exact name match, then dispatches through the same `handler.run(...)` path. The MCP server forwards tool calls here so chat-originated requests share one auth/logging/dispatch path with every other trigger.

## Configuration & running

Trigger patterns live per-pipeline in the registry under `triggers`: `labels: { <label>: <action> }`, `mentions: { "<phrase>": <action> }`, `chat_tool: <alias>`, and `http_kind: <slug>`. Boot the engine with `createServer(config, handlers)`; `config` supplies `sharedSecret`, `githubWebhookSecret`, `allowedMentionAuthors`, the GitHub App config, and `registryPath`. For label/mention pipelines, add the thin caller workflow to each target repo (it does the native firing) — the engine's webhook endpoint only records the event. Fire an HTTP trigger with `curl -X POST .../trigger -H "x-orchestrator-secret: <sharedSecret>" -d '{"pipeline":"...","action":"...","requestedBy":"..."}'`.
