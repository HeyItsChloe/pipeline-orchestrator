---
title: Dev Ticket Pipeline
order: 2
summary: The one handler shipped by default — issue to plan, human approval, implement, PR, and a coverage/quality gate, run in the target repo's own Actions.
status: stable
implements:
  workflows: [dev-pipeline-reusable]
  skills: []
  dependencies: []
  integrations: [github-app, github-actions]
runWith:
  - "Fired by GitHub issue labels and @mentions on a target repo, or via chat/curl through the handler's repository_dispatch path."
tradeoffs:
  - "The actual CI work runs inside the target repo's own Actions via a reusable workflow, so the engine only dispatches and observes — it never opens PRs or runs gates itself."
notes:
  - kind: note
    body: "The handler only accepts the actions \"plan\" and \"implement\" and requires an execution strategy of kind github-actions."
---

## What it does

`dev-ticket-pipeline` is the only pipeline this repo ships real logic for.
It automates the full loop: issue → plan → human approval → implement → PR →
coverage/quality gate. The heavy work does not run in the engine; it runs
inside the target repo's own GitHub Actions, driven by the reusable workflow
`.github/workflows/dev-pipeline-reusable.yml`.

## How it works

There are two entry paths, both selected via the registry entry's
`triggers`:

- **Native (labels / @mentions).** A label such as `approach-ready` (→
  `plan`) or `approved` (→ `implement`), or a mention phrase, is matched
  against the pipeline and fires the target repo's own thin caller workflow
  directly. These runs never pass through the handler code.
- **Chat / curl.** For chat- or curl-originated jobs there is no native
  event, so the handler (`src/handlers/dev_ticket_pipeline.ts`) mints an
  installation token and calls `repository_dispatch` on the pipeline's
  behalf. It requires `execution.kind === "github-actions"`, only supports
  the actions `plan` and `implement`, requires an `issueNumber`, and returns
  `{ status: "dispatched" }` once the event is sent. Its `params` are
  validated by `DevTicketParamsSchema` (`model_profile`, `project_language`,
  `test_command`, `coverage_type`, `desired_coverage`, `reviewer`).

The reusable workflow `dev-pipeline-reusable.yml` holds the CI logic once,
centrally, and each managed repo keeps only a thin caller workflow that
passes its registry values in. It has two jobs, gated on the `action` input:

- **plan** — checks out the caller repo, mints a caller-scoped and a
  skills-scoped GitHub App token, checks out the skills control repo,
  matches shared dev skills by their `applies_to` tag against
  `project_language`/repo, then runs `anthropics/claude-code-action@v1` to
  read the issue, produce an approach doc, create linked sub-issues
  (idempotently, via `gh issue create --parent`), tag the reviewer, and
  apply the `approach-ready` label. A human then approves.
- **implement** — same skill setup, computes a deterministic branch name,
  runs Claude Code to implement the approved approach with unit tests, push
  the branch, and open a PR requesting review, then runs the
  `qodo-ai/qodo-cover` coverage gate against that branch using
  `test_command`, `coverage_type`, and `desired_coverage`.

The engine itself does not open the PR or run the gate — Claude Code opens
the PR inside the implement job, and Qodo runs as a workflow step. The
engine's `src/jobs/open_pr.ts` and `src/jobs/quality_gate.ts` only *record*
the `pull_request` and `check_run` webhook events for observability, keyed by
correlation ID.

## Configuration & running

Register an entry with `handler: dev-ticket-pipeline` and
`execution.kind: github-actions` pointing at the target repo, set its
`triggers.labels`/`triggers.mentions`, and supply the six `params` fields
above. Add the thin caller workflow to each target repo (see
`templates/dev-pipeline-caller.yml`, or the `scaffold_pipeline` tool), and
provide the workflow secrets it consumes — `LITELLM_PROXY_URL`,
`LITELLM_VIRTUAL_KEY`, `GH_APP_ID`, and `GH_APP_PRIVATE_KEY`. Because the
reusable workflow requests an OIDC token, the caller job's `permissions`
must grant `id-token: write` (reusable-workflow permissions are the
intersection of caller and callee).
