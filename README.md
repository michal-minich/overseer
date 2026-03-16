# Overseer

Overseer is a local-first control panel for steering AI work from one place. It gives one operator a PWA frontend, a Node backend that owns execution, task and mission history, approvals, artifacts, session continuity, and local runtime control.

> Status: early but real. The app works for local single-operator workflows today. It is not a hardened multi-user or hostile-network product.

## What Overseer Is

Overseer is for long-horizon implementation work where a single Codex run would normally stop too early.

- It runs one-off tasks and mission loops from a local backend.
- It keeps explicit operator visibility over status, approvals, summaries, and task drill-down.
- It is Codex-first today (with optional Agents API), not a generic multi-provider orchestration cloud.

## What Exists Now

- One-off task creation from Tasks
- Long-running project missions with a dedicated `Missions` view
- Live task and mission updates over SSE
- Task detail with output, timeline, artifacts, retry, cancel, and continuation
- Approval handling for stricter execution modes
- Codex session import from local `~/.codex`
- Subscription rate-limit guardrails for mission/task starts
- Password-gated local API with first-run setup and unlock flow

The mission concept is already implemented end-to-end in code. Remaining work is finish quality, reliability, and ship readiness rather than first-time feature invention.

## Screenshots

Captured from a real localhost run.

| Unlock | Tasks |
| --- | --- |
| ![Unlock screen](screenshots/01-unlock.png) | ![Tasks screen](screenshots/02-tasks.png) |

![Task detail screen](screenshots/03-task-detail.png)

## Who This Is For

- One operator running local AI work from a Mac
- People who want the same runtime state on desktop and phone
- Developers comfortable with a local Node backend and explicit setup

## Quick Start

### 1. Install

```bash
git clone <your-fork-or-repo-url>
cd overseer
npm install
npm run setup:local
```

### 2. Validate the local setup

```bash
npm run doctor
```

### 3. Start the app

```bash
npm run dev:full
```

Expected URLs:

- Frontend: `http://localhost:5173`
- Backend: `http://127.0.0.1:8787`

## First Run

By default, `/api/*` is password-gated.

If `OVERSEER_BASIC_AUTH_PASSWORD` is not set, Overseer starts in first-run setup mode:

1. Open the frontend.
2. Create a local password in the onboarding screen.
3. The app unlocks automatically and stores a session token for that browser session.

On later runs, unlock with that same password in-app.

More detail:

- [`docs/first-run.md`](docs/first-run.md)
- [`docs/configuration.md`](docs/configuration.md)

## Mission Workflow

Missions are the long-running project loop in Overseer.

- Start a mission from the `Missions` view
- Choose a project name instead of typing a raw project path
- Send follow-up notes from `Tasks`
- Inspect, pause, resume, and edit mission prompt/model from the `Missions` view
- Start one-off tasks and session continuations from the `Tasks` view (`New Task` -> `Queue Task`)

Each mission keeps one project-side file:

- default `docs/todo.md` (configurable per install/mission) for the child agent's project todo

## Runtime Modes

### Default: Codex subscription

- Runtime id: `codex-subscription`
- Auth source: local `codex login`
- Best fit for the current product

### Optional: Agents API

- Runtime id: `agents-api`
- Enabled only when `OPENAI_API_KEY` is present

## Important Local Facts

- Node version: `>=22 <23`
- Local state lives under `.overseer/`
- Settings can override the backend API URL for remote/mobile frontend usage
- Settings can configure the absolute project roots scanned by the Tasks/Missions project pickers
- Settings can configure the default project todo file path (relative to each project directory)
- Settings can configure the default model and reasoning effort used when opening new Task/Mission dialogs
- Subscription guardrail defaults are `20% / 20%`
- A guardrail threshold of `0` disables that threshold

## Remote Frontend + Local Backend

This is supported, but still an operator-managed setup:

- the frontend can be hosted separately
- the backend still runs on a trusted machine you control
- the frontend must point to the backend `/api` base
- exposing the backend without TLS is unsafe

Use [`docs/deployment.md`](docs/deployment.md) before attempting remote access.

## Verification

```bash
curl http://127.0.0.1:8787/api/health
npm run typecheck
npm test
npm run build
npm run smoke:codex
```

Optional when testing the API worker path:

```bash
OPENAI_API_KEY=... npm run smoke:agents
```

Optional final ship-sweep automation (requires running local frontend/backend):

```bash
npm run test:ship-sweep:localhost
```

## Documentation Map

- [`docs/README.md`](docs/README.md) - documentation index and source-of-truth map
- [`docs/release-runbook.md`](docs/release-runbook.md) - release preflight, verification, publish, rollback
- [`docs/operator-walkthrough-transcript.md`](docs/operator-walkthrough-transcript.md) - reference transcript for setup -> task -> mission -> recovery operator flow
- [`CHANGELOG.md`](CHANGELOG.md) - initial release-candidate notes
- [`docs/todo.md`](docs/todo.md) - current execution cursor
- [`docs/tinkering-guide.md`](docs/tinkering-guide.md) - developer workflow and verification habits

## Limits To Be Honest About

- single operator, not multi-user
- local runtime first, not managed cloud hosting
- `automation-1` is still a placeholder worker
- remote usage needs explicit backend reachability, auth, and TLS decisions

## Support Docs

- [`docs/first-run.md`](docs/first-run.md)
- [`docs/configuration.md`](docs/configuration.md)
- [`docs/troubleshooting.md`](docs/troubleshooting.md)
- [`docs/deployment.md`](docs/deployment.md)
- [`docs/architecture-overview.md`](docs/architecture-overview.md)
- [`docs/glossary.md`](docs/glossary.md)
