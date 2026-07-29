**pipeline-orchestrator** is a generic, skill-driven GitHub App pipeline engine. It doesn't know what any specific pipeline *does* — it knows how to receive a trigger (a GitHub label, an `@mention`, a chat/MCP command, or an HTTP request), look up a **registered pipeline** (a skill + a trigger pattern + an execution strategy — all config, not code), and run it.

It's **self-hosted**: clone and run it standalone, or install it as a dependency (`@heyitschloe/pipeline-orchestrator`) and register your own handler alongside the shipped default. There is no shared hosted instance — every deployment is your own GitHub App, your own secrets, your own registry.

## What's here

- **Registry** — one `pipelines.yaml`, one entry per pipeline; add a pipeline as config, not engine code.
- **Default handler** — `dev-ticket-pipeline`: issue → plan → human approval → implement → PR → quality gate, dispatched against a target repo's own GitHub Actions run.
- **Triggers** — GitHub label, `@mention`, HTTP API, and chat/MCP command, all mapping to the same registry.
- **Custom handlers** — implement the `PipelineHandler` interface and register it; any pipeline shape, no engine changes.

Use the sidebar to explore each **feature**, the **CI/CD** workflows, the **dependencies & integrations**, and the full **guide** (README).
