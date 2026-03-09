# Overseer Agent Guide

## Session Start Context

- Start each session by reading:
  - `README.md`
  - `docs/README.md`
  - `docs/fixed-foundations.md`
  - `docs/fixed-non-goals.md`
  - `docs/engineering-handoff.md`
  - `docs/implementation-plan.md`
  - `docs/todo.md`

## Repository Rules

- `maker-garden/` is a reference project only.
- Do not modify files inside `maker-garden/` unless the user explicitly asks for it.
- Reuse ideas and structure from `maker-garden/`, but implement new work in the root `overseer/` project.

## Product Direction

- `overseer` is a web-first control panel for one user to manage and steer local/remote AI workers.
- The first usable target is a PWA that works well on Mac and iPhone home screen.
- Native iOS is explicitly later, only if the PWA proves insufficient.

## Runtime Direction

- Prefer `Codex SDK` workers via ChatGPT subscription by default for local coding tasks.
- Treat `Agents SDK` and generic API workers as optional second path that requires `OPENAI_API_KEY`.
- Frontend must not run `codex` directly. Local agent execution belongs to a backend/runtime process on the Mac.
- Keep the runtime model explicit:
  - `OverseerCoordinator`
  - worker runtimes
  - task store
  - event store

## UX Direction

- The main UI should expose:
  - chat with overseer
  - worker list and status
  - task timeline
  - approvals
  - artifacts/logs/diffs
- Do not design around raw chain-of-thought visibility.
- Show concise status summaries, tool actions, blockers, and next steps instead.

## Architecture Principles

- Prefer explicit composition root wiring over hidden initialization.
- Keep responsibilities narrow and easy to trace.
- Keep frontend shell/UI separate from backend runtimes and tool execution.
- Use small classes/modules with clear state ownership.
- Favor direct TypeScript types and explicit interfaces over dynamic generic machinery.

## Reference Stack

- Frontend:
  - `Vite`
  - `TypeScript`
  - `PWA`
  - simple DOM/view layer in the style of `maker-garden`
- Backend/runtime:
  - `Node.js`
  - `TypeScript`
  - `Codex SDK`
  - optional `OpenAI Agents SDK`

## Verification

- After runtime/auth changes, verify the subscription path with:
  - `npm run smoke:codex`
- After API-path changes, verify with:
  - `npm run smoke:agents`
- After substantial frontend/backend implementation work, add and run project-local checks (`typecheck`, `build`) once those scripts exist.

## Current Repo Notes

- The repository was bootstrapped by moving files from an earlier `.agent-tools/` directory to the root.
- Until the first cleanup commit, `git status` may show old `.agent-tools/*` paths as deleted and root files as untracked.
- Treat that as expected bootstrap state, not as accidental corruption.
