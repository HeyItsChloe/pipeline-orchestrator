---
title: MCP Integration
order: 4
summary: Exposes an MCP server so any chat/agent client can list and invoke registered pipelines as tools over Streamable HTTP.
status: stable
implements:
  workflows: []
  skills: []
  dependencies: ["@modelcontextprotocol/sdk"]
  integrations: [mcp]
runWith:
  - "Mounted automatically by createServer at /mcp; point any MCP-capable chat client at that endpoint with the shared secret."
tradeoffs:
  - "Every MCP tool call is forwarded to POST /webhook/mcp rather than executed in-process, so chat requests share one auth/logging/dispatch path with all other triggers at the cost of an extra local hop."
notes:
  - kind: tip
    body: "run_pipeline never changes when a new pipeline is registered — action and input are interpreted entirely by that pipeline's own handler."
---

## What it does

The engine ships an MCP (Model Context Protocol) server (`src/integrations/mcp_server.ts`) built on `@modelcontextprotocol/sdk`, letting any MCP-capable chat or agent client discover and drive the orchestrator as a set of tools. It exposes five tools:

- **`run_pipeline`** — the single generic dispatch tool. Runs a registered pipeline by name (or by its `triggers.chat_tool` alias), passing `action` plus a free-form `input` payload that the pipeline's own handler interprets. It never needs to change when a new pipeline is registered.
- **`create_ticket`** — files a new issue on a registered app repo.
- **`check_status`** — reads the status of a job/ticket by `repo` + `issueNumber`.
- **`request_approval`** — applies the `approved` label (or equivalent) to advance a ticket to implementation.
- **`scaffold_pipeline`** — onboards a new pipeline: writes its skill file, registry entry, and (for github-actions pipelines) caller workflow.

Each tool's input is declared with a zod schema so the chat client sees typed parameters.

## How it works

`buildMcpServer(config)` constructs an `McpServer` and registers the five tools; every tool handler simply forwards its arguments to the orchestrator via `callOrchestrator`, which POSTs `{ tool, ...args }` to `${orchestratorUrl}/webhook/mcp` with the `x-orchestrator-secret` header, and wraps the JSON response as MCP text content. `mountMcpHttp(app, "/mcp", config)` mounts the server on the engine's own Express app: on each request it creates a fresh `McpServer` and a `StreamableHTTPServerTransport` (stateless — `sessionIdGenerator: undefined`), connects them, and hands the request to the transport, closing it when the response closes. In `src/server.ts` the `/mcp` route is guarded by `sharedSecretAuth` before `mountMcpHttp` is called.

The forwarding target, `POST /webhook/mcp`, is handled by `handleChatCommand` (`src/triggers/chat_command.ts`). It validates the tool call with a zod discriminated union keyed on `tool`, then switches: `create_ticket`, `check_status`, and `request_approval` operate on GitHub directly using an installation token (`getInstallationToken`, `createTicket`, `getIssue`, `labelIssue`); `run_pipeline` resolves the pipeline via `matchChatTool` (falling back to an exact name match), looks up its handler, and calls `handler.run(...)` with `source: "chat"`; `scaffold_pipeline` delegates to `scaffoldPipeline` when scaffolding is configured (otherwise returns `501`). This routing means a chat command reaches a pipeline run through exactly the same auth, correlation-id logging, and handler-dispatch path as an HTTP or webhook trigger.

## Configuration & running

MCP is mounted automatically by `createServer` — no extra wiring. The bridge is configured with `orchestratorUrl` (`http://localhost:<port>`) and the deployment's `sharedSecret`. Point any MCP client at the `/mcp` endpoint and supply the shared secret. `scaffold_pipeline` is only functional when `config.scaffold` is set (control-repo owner, name, and branch); otherwise the tool returns "scaffolding not configured on this deployment." Because `run_pipeline` dispatches by registry name/alias, adding a new pipeline to `pipelines.yaml` makes it invokable from chat immediately, with no change to the MCP server.
