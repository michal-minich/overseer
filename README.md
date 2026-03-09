# Overseer

`overseer` is a web-first control panel for steering local/remote AI workers.

Current implementation includes:

- PWA frontend (`Vite + TypeScript`)
- Node/TypeScript backend with REST + SSE
- task/event/approval/worker stores with local disk persistence (`.overseer/state.json`)
- subscription-backed Codex runtime path (default)
- optional API-backed Agents runtime path (`OPENAI_API_KEY`)
- approval gating, cancel/retry, artifacts, mobile-safe UI, voice and notification preferences
- worker status steering (set selected workers online/offline from UI)
- Codex session continuity:
  - list/import local `~/.codex` sessions from Settings
  - continue a specific session from Inbox via `@session:<id> <prompt>`
  - create new project tasks from Inbox using `Project name`, auto-mapped to `~/Documents/YYYY/MM/<project-name>`
  - one-click “Continue in Inbox” from Settings and Task Detail

## Read First

- `AGENTS.md`
- `docs/README.md`

## Quick Start

Install dependencies:

```bash
npm install
```

Run backend + frontend together:

```bash
npm run dev:full
```

- frontend: `http://localhost:5173`
- backend: `http://127.0.0.1:8787`
- API auth: browser `Basic Auth` prompt (password defaults to `mypassword`)

## API Auth

By default, all `/api/*` endpoints are protected with HTTP Basic Auth.

- password default: `mypassword`
- username: any value (password is validated)

Optional env overrides:

```bash
export OVERSEER_BASIC_AUTH_ENABLED=true
export OVERSEER_BASIC_AUTH_PASSWORD=mypassword
export OVERSEER_BASIC_AUTH_REALM=Overseer
```

## HTTPS (Optional)

You can run backend directly over HTTPS by providing cert/key paths:

```bash
export OVERSEER_TLS_CERT_PATH=/path/to/cert.pem
export OVERSEER_TLS_KEY_PATH=/path/to/key.pem
npm run dev:server
```

If TLS env vars are not set, backend runs on HTTP.

## Verification

Local checks:

```bash
npm run typecheck
npm test
npm run build
```

Runtime smoke checks:

```bash
npm run smoke:codex
```

Optional API path smoke check:

```bash
export OPENAI_API_KEY=...
npm run smoke:agents
```

## Approval Mode

- default: full autonomy (`OVERSEER_APPROVAL_MODE=off`)
- strict mode: approval gate for write/destructive prompts

```bash
export OVERSEER_APPROVAL_MODE=strict
npm run dev:server
```

## Runtime Paths

### 1) Subscription path (default)

- Runtime: `Codex SDK`
- Auth: existing `codex login` session
- Worker runtime id: `codex-subscription`
- Session continuity:
  - `GET /api/codex/sessions`
  - `POST /api/codex/sessions/:id/import`
  - `POST /api/tasks` with `continueSessionId`
  - `POST /api/tasks` with `projectName` for auto-created monthly project folders
  - `POST /api/state/reset` to clear local runtime state and optionally re-import recent Codex sessions

### 2) API path (optional)

- Runtime: `Agents SDK`
- Auth: `OPENAI_API_KEY`
- Worker runtime id: `agents-api`

## Notes

- `maker-garden/` is reference-only. Do not modify unless explicitly requested.
- persisted runtime state is stored under `.overseer/`.
- Vercel scripts are included for frontend deployment:
  - `npm run deploy:vercel:preview`
  - `npm run deploy:vercel:prod`
- frontend deployment needs `VITE_OVERSEER_API_URL` pointing to a reachable backend API.
- deployed UI can override backend API URL from Settings (`Backend API`) without rebuild/redeploy.
- localhost cleanup path:
  - Settings -> `Reset to Real History` clears `.overseer` runtime state and imports recent real Codex sessions
