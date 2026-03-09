# Implementation Plan

This is the recommended phased plan for building `overseer`.

## Phase 0: Bootstrap Cleanup

- Keep existing root bootstrap files.
- Add durable docs and project rules.
- Clean up the initial git state caused by the `.agent-tools/` move.
- Keep `maker-garden/` untouched as a reference subtree.

## Phase 1: Frontend Shell

Build the web/PWA shell first, using `maker-garden` as the implementation template.

Scope:

- `Vite + TypeScript + PWA` app at repo root
- `src/main.ts`
- DOM helper and basic view interfaces
- shell layout
- taskbar/tab switching
- initial apps:
  - `Inbox`
  - `Workers`
  - `Task Detail`
  - `Approvals`
  - `Settings`

Success criteria:

- runs locally in browser
- installable as PWA
- usable on desktop and iPhone

## Phase 2: Local Backend Runtime

Add a small Node/TypeScript backend.

Scope:

- server process
- in-memory task store
- in-memory event store
- REST endpoints
- SSE event stream
- one `Codex` worker runtime

Success criteria:

- UI can create a task
- backend can run a `Codex SDK` worker
- UI can see live task status and timeline

## Phase 3: Overseer Flow

Add the first real command routing behavior.

Scope:

- overseer command intake
- task classification
- worker assignment
- approval gating for write actions
- artifacts panel

Success criteria:

- user can submit a request in `Inbox`
- a worker executes it
- the task detail tab shows progress, summary, and outputs

## Phase 4: Multi-Worker Steering

Add more worker roles and coordination.

Candidate workers:

- `coder`
- `researcher`
- `automation`
- optional API-backed `general` worker

Success criteria:

- overseer can choose among workers
- UI shows worker status cleanly
- concurrent tasks are visible and understandable

## Phase 5: Optional API Path

Only if needed, add OpenAI API-backed workers.

Scope:

- `OPENAI_API_KEY` configuration
- API-backed worker runtime
- optional `Agents SDK` orchestration

Use cases:

- non-Codex model access
- hosted tools/connectors
- richer multi-agent workflows
- voice/realtime later

## Phase 6: Voice and Mobile Polish

Only after the text workflow is stable.

Scope:

- voice input/output
- better mobile task browsing
- notification/approval ergonomics
- optional PWA-first push-to-talk

## What To Reuse From `maker-garden`

- build/config files
- PWA wiring
- DOM helper style
- explicit composition root
- shell/taskbar view patterns
- CSS organization by app/shell

## What Not To Reuse From `maker-garden`

- file system and editor subsystems
- Tauri packaging
- child-product-specific storage/model logic
- large monolithic bundle habits

## Risk Notes

- `Codex SDK` over subscription is promising, but future model/runtime capabilities should be re-verified when they matter.
- API-backed features are more flexible, but increase cost.
- Keep the first version simple enough that architecture remains easy to reason about.
