# Todo

## Immediate

- [x] Create the actual `overseer` app scaffold at repo root.
- [x] Bring over the minimal config and shell patterns from `maker-garden/`.
- [x] Add a root `src/` and `index.html`.
- [x] Add `typecheck`, `build`, and `dev` scripts for the real app.

## Frontend Shell

- [x] Implement a minimal DOM helper or copy/adapt the one from `maker-garden/src/helpers/h.ts`.
- [x] Implement base app/view interfaces.
- [x] Implement app shell and taskbar/tab host.
- [x] Implement first tabs:
  - `Inbox`
  - `Workers`
  - `Task Detail`
  - `Approvals`
  - `Settings`
- [x] Add mobile-safe layout handling from the start.

## Backend Runtime

- [x] Add `server/` with a minimal Node/TypeScript entrypoint.
- [x] Add task store and event store.
- [x] Add REST API and SSE stream.
- [x] Add one subscription-backed `Codex` worker runtime.
- [x] Persist runtime state to local disk and recover after server restart.

## First Vertical Slice

- [x] Send a request from `Inbox`.
- [x] Create a task in backend.
- [x] Run a single `Codex` worker.
- [x] Stream task events to the UI.
- [x] Show task status, summaries, and outputs in `Task Detail`.

## Safety and Control

- [x] Add explicit approval flow for write actions.
- [x] Show worker busy/idle state.
- [x] Add cancellation and retry behavior for tasks.

## Later

- [x] Add optional API-backed worker path.
- [x] Add richer routing logic in overseer.
- [x] Add voice/mobile polish after the text workflow is solid.

## Quality Hardening

- [x] Ensure running-task cancel sends runtime abort signal.
- [x] Emit artifact timeline events for worker output.
- [x] Add project-local server runtime tests (`npm run test:server`).
- [x] Add API integration smoke test (`npm run test:api`).
- [x] Make task-detail load per-task event history from backend API.
- [x] Add worker status steering API + UI controls (idle/offline).
- [x] Add Codex session list/import backend integration (`/api/codex/sessions` + `/import`).
- [x] Add Inbox continuation flow with `@session:<id> <prompt>`.
- [x] Add one-click “Continue in Inbox” flow from Task Detail and Settings.
- [x] Ensure continued session tasks stay on Codex runtime only.
- [x] Add dedicated importer tests for prompt selection and file-index refresh.
- [x] Add runtime state reset endpoint + UI action to clear local dummy state and re-import real Codex history.
- [x] Add Inbox quick actions (`Open Task`, `Message Task`) on runtime event bubbles.
- [x] Add project-name based task start path (`~/Documents/YYYY/MM/<project-name>`) via Inbox + API.

## Deployment Follow-up

- [x] Add Vercel deployment scripts/config for frontend static build.
- [ ] Create/Link Vercel `overseer` project and set production envs (`VITE_OVERSEER_API_URL`).
