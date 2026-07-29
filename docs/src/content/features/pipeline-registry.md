---
title: Pipeline Registry
order: 1
summary: One config file registers every pipeline as a skill, trigger pattern, execution strategy, and handler params — no code changes to add one.
status: stable
implements:
  workflows: []
  skills: []
  dependencies: ["yaml", "zod"]
  integrations: []
runWith:
  - "Loaded at boot from the file named by REGISTRY_PATH; the matched entry drives every incoming label, mention, chat, or curl trigger."
tradeoffs:
  - "A single flat registry shape with an untyped `params` bag keeps the engine handler-agnostic, at the cost of pushing all param validation into each handler's own schema."
notes:
  - kind: important
    body: "The registry file is private per-deployment data and is never bundled into the package — you supply its path yourself."
---

## What it does

The engine is config-driven: it holds no knowledge of what any specific
pipeline does. Every pipeline is a single entry in one `pipelines.yaml`
file, and each entry is pure configuration — a `handler` name, a
`skill_path`, an `execution` strategy, a set of `triggers`, and a free-form
`params` bag. Adding, retargeting, or retriggering a pipeline means editing
that file, not the engine's code.

The registry file is not part of the package. It is private, per-deployment
data whose path a self-hoster supplies via the `REGISTRY_PATH` env var (or an
explicit path), exactly like skills.

## How it works

`src/registry/load.ts` reads the file and parses it with the `yaml` package
into a flat array of `PipelineDefinition` entries. Each entry
(`src/types.ts`) has a fixed shape:

- `name` — unique identifier for the pipeline.
- `handler` — the name of the `PipelineHandler` that runs it.
- `skill_path` — where the pipeline's skill lives.
- `execution` — an `ExecutionStrategy`, one of exactly two shapes:
  `{ kind: "github-actions"; workflow; owner; repo; ref? }` or
  `{ kind: "in-process" }`. A new pipeline picks whichever fits; it never
  adds a third shape to the engine.
- `triggers` — a `PipelineTriggers` map of `labels`, `mentions`,
  `chat_tool`, and/or `http_kind` to action names.
- `params` — intentionally untyped in the engine; only the named handler
  reads it, validated against that handler's own `paramsSchema` (a `zod`
  schema).

Trigger resolution lives in the same module. `matchLabel` and
`matchMention` walk the registered pipelines and, for `github-actions`
entries, first confirm the event's `owner/repo` matches before checking the
entry's `triggers.labels[label]` or scanning its `triggers.mentions` phrases
against the comment body — returning a `TriggerMatch` of the pipeline plus
the resolved action. `matchChatTool` and `matchHttpKind` resolve a pipeline
by its dedicated MCP tool name or HTTP `pipeline` value. Whichever pipeline
matches names a `handler`, and that handler's `run(ctx)` executes the work.

Every handler conforms to the one `PipelineHandler` interface: a `name`, a
`paramsSchema` (which validates that entry's `params`), and an async
`run(ctx: PipelineHandlerContext): Promise<PipelineResult>`. Real,
pipeline-specific logic lives inside `run` — it never leaks into the
trigger/dispatch layer.

## Configuration & running

Point `REGISTRY_PATH` at your `pipelines.yaml`. One entry per pipeline; only
`params` varies between entries that share a handler. A minimal entry:

```yaml
- name: my-app-dev
  handler: dev-ticket-pipeline
  skill_path: skills/shared/dev/my-app
  execution:
    kind: github-actions
    workflow: dev-pipeline-reusable.yml
    owner: my-org
    repo: my-app
  triggers:
    labels: { approach-ready: plan, approved: implement }
    mentions: { "@dev-agent plan": plan, "@dev-agent implement": implement }
  params:
    model_profile: implementation
    test_command: "npm test -- --coverage"
    coverage_type: cobertura
    desired_coverage: 85
    project_language: [typescript]
    reviewer: your-github-username
```

The array is parsed and its handlers' `paramsSchema`s validate each entry's
`params` at boot, so a malformed registry fails fast rather than at trigger
time.
