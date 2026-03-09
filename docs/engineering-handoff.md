# Engineering Handoff

This is the current implementation snapshot of `overseer` as of `2026-03-08`.

## Current State

`overseer` is implemented end-to-end in this repo:

- `src/` contains the full PWA UI shell and tabs:
  - `Inbox`
  - `Workers`
  - `Task Detail`
  - `Approvals`
  - `Settings`
- `server/` contains runtime orchestration:
  - REST API
  - SSE event streaming
  - task/worker/event/approval stores
  - persisted state (`StateFileStore`)
  - runtime routing (`Codex` default, optional `Agents`)

## Key Runtime Behavior

- Task creation starts in `Inbox` and goes through `OverseerCoordinator`.
- API endpoints are protected with HTTP Basic Auth by default:
  - password default: `mypassword`
  - browser-native auth prompt (`WWW-Authenticate`)
- Approval mode is configurable:
  - default `off` (full autonomy)
  - `strict` enables write/destructive prompt gating before execution
- Task execution emits timeline events (`task.*`, `tool.*`, `artifact.created`, `approval.*`, `message`).
- Task cancellation now sends an abort signal to the running worker runtime.
- Retry creates a new task from the previous prompt.
- Imported Codex sessions are persisted as completed tasks and can be continued with `continueSessionId`.
- State is persisted to `.overseer/state.json` and recovered on restart.

## Worker Fleet Seeds

Default workers are:

- `coder-1` (`codex-subscription`)
- `researcher-1` (`codex-subscription`)
- `automation-1` (`local-runtime`, currently offline placeholder)
- `general-api-1` (`agents-api`, online only when `OPENAI_API_KEY` is set)

## Frontend Notes

- Mobile-safe viewport and safe-area layout are in place.
- `Task Detail` supports task browsing (`Newer/Older` + picker), timeline, artifacts, cancel/retry.
- `Task Detail` can fetch per-task event history from `/api/tasks/:id/events`.
- `Inbox` supports continuation syntax: `@session:<id> <prompt>`.
- `Inbox` supports optional project-start syntax/field:
  - `@project:<name> <prompt>` or composer `Project name`
  - backend creates/uses `~/Documents/YYYY/MM/<normalized-project-name>` as task working directory
- Inbox timeline bubbles now include quick actions:
  - `Open Task` (jumps to Task Detail + selects task)
  - `Message Task` (for session-linked tasks, preps continuation in Inbox)
- `Task Detail` provides a one-click “Continue in Inbox” action for tasks linked to Codex sessions.
- Settings persist local preferences:
  - notifications enabled
  - speech playback enabled
  - speech input enabled
- Settings can list/import local Codex sessions (`~/.codex`) for cross-device continuity.
- Settings can jump directly to Inbox with prefilled continuation for selected session.
- Settings include runtime-configurable backend API URL override (stored in localStorage), useful for Vercel/mobile frontend.
- Settings include `Reset to Real History`, which clears persisted runtime state and imports recent Codex sessions.
- Inbox supports speech recognition and optional speech synthesis playback.

## API Surface (Current)

- `GET /api/health`
- `GET /api/state`
- `GET /api/tasks`
- `GET /api/tasks/:id/events`
- `POST /api/tasks`
- `POST /api/state/reset`
- `GET /api/codex/sessions`
- `POST /api/codex/sessions/:id/import`
- `POST /api/tasks/:id/cancel`
- `POST /api/tasks/:id/retry`
- `GET /api/workers`
- `POST /api/workers/:id/status`
- `GET /api/approvals`
- `POST /api/approvals/:id/resolve`
- `GET /api/events` (SSE)

## Verification Commands

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run smoke:codex`
- `npm run smoke:agents` (requires `OPENAI_API_KEY`)

## Known Limits

- No auth/multi-user boundary (single-operator local tool).
- `automation-1` is a placeholder worker (no runtime implementation yet).
- SSE stream is live-state oriented; it does not implement event replay cursors.
- Artifact handling is timeline/payload based (no dedicated artifact file store yet).
- Codex session import works from local `~/.codex` files on the backend host (Mac), not from the phone directly.
- Vercel config deploys frontend static assets only; backend runtime must be hosted separately.
- Backend can run directly on HTTPS when `OVERSEER_TLS_CERT_PATH` and `OVERSEER_TLS_KEY_PATH` are provided.

## Sensitive Reference Files

`maker-garden/` may include local env files (e.g. `.env.local` variants). Keep them private and do not expose them.
