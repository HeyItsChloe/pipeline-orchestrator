---
title: Custom Handlers & Library Use
order: 5
summary: Use the engine as a library — install the npm package, implement PipelineHandler, and register your handler beside the shipped dev-ticket-pipeline at boot.
status: stable
implements:
  workflows: [publish]
  skills: []
  dependencies: ["@heyitschloe/pipeline-orchestrator"]
  integrations: []
runWith:
  - "npm install @heyitschloe/pipeline-orchestrator, then import createServer in your own bootstrap file"
tradeoffs:
  - "You own and maintain the bootstrap file, config wiring, and process lifecycle that the clone-and-run entrypoint would otherwise hand you."
notes:
  - kind: tip
    body: "createServer builds the Express app but never calls .listen() — your bootstrap decides when and how to start it."
---

## What it does

The orchestrator is published to npm as `@heyitschloe/pipeline-orchestrator`,
so you can consume it as a library instead of cloning and running it
standalone. You install the package, implement the `PipelineHandler`
interface for whatever automation you want, and register your handler
alongside the shipped `dev-ticket-pipeline` handler when you boot the
engine. No fork, no patch, no change to the engine itself — the engine is
generic (`src/types.ts`) and treats a pipeline as pure config plus a named
handler, so your logic lives entirely in your own package.

## How it works

The package's single public export is `createServer(config, handlerList)`
(`package.json` maps `.` to `dist/server.js`). It is a factory, not a
runnable script: it builds and returns an Express app but does **not** call
`.listen()`, leaving process startup to you (`src/server.ts`).

Your handler conforms to the one interface every pipeline's logic uses
(`src/types.ts`):

```ts
interface PipelineHandler {
  name: string;               // must match a registry entry's `handler`
  paramsSchema: ZodTypeAny;   // validates that entry's `params`
  run(ctx: PipelineHandlerContext): Promise<PipelineResult>;
}
```

At boot, `createServer` indexes your `handlerList` by `handler.name`, loads
the registry from `config.registryPath`, and fails fast if any registry
entry references an unregistered handler or supplies `params` that don't
pass that handler's `paramsSchema` (`src/server.ts`). All pipeline-specific
work happens inside `run`; the trigger and dispatch layers stay generic.

The shipped default entrypoint (`src/index.ts`) demonstrates the pattern
with only `createDevTicketPipelineHandler(...)` in the list. Your own
bootstrap does the same, adding your handler:

```ts
import { createServer } from "@heyitschloe/pipeline-orchestrator";
import { createDevTicketPipelineHandler } from "@heyitschloe/pipeline-orchestrator/dist/handlers/dev_ticket_pipeline.js";
import { myCustomHandler } from "./my-custom-handler.js";

const app = createServer(
  { /* EngineConfig — see src/index.ts / src/server.ts for the full shape */ },
  [createDevTicketPipelineHandler({ githubApp, installationId }), myCustomHandler],
);
app.listen(3000);
```

You can register your handler *alongside* the default or *instead of* it —
the list is yours to compose.

## Configuration & running

Each registry entry that uses your handler names it via `handler:` and
carries a `params:` block validated by your `paramsSchema`. Give the entry
`execution: { kind: in-process }` when it has no repo to dispatch to, or
`execution: { kind: github-actions }` when it dispatches to a target repo's
Actions run (`src/types.ts`). The registry file (`pipelines.yaml`) is your
own private data, supplied through `EngineConfig.registryPath` — it is never
bundled into the published package.

The `EngineConfig` object also carries `port`, `sharedSecret`,
`githubWebhookSecret`, `githubApp`, `installationId`,
`allowedMentionAuthors`, and an optional `scaffold` block (`src/server.ts`).
When `scaffold` is set, the engine exposes a `scaffold_pipeline` capability
backed by `scaffoldPipeline` (`src/handlers/scaffold.ts`), which onboards a
new pipeline by writing its skill file, appending its registry entry, and —
for `github-actions` pipelines — generating the thin per-repo caller
workflow. That scaffolder is generic over any handler: it works with your
custom handler exactly as it does with `dev-ticket-pipeline`.

The package reaches npm through `.github/workflows/publish.yml`, which runs
on a `v*` version tag (and via `workflow_dispatch`): it checks out,
typechecks, builds, and runs `npm publish --access public` using the
`NPM_TOKEN` secret. Install a tagged release with
`npm install @heyitschloe/pipeline-orchestrator`.
