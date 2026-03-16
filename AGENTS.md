# Overseer Agent Guide

## Session Start

- Always read these docs at the start of every session:
  - `docs/todo.md`
  - `docs/code-style-reference.md`

## Product Scope

- Overseer is a local-first control panel for one operator.
- One-off tasks and long-running missions are both first-class workflows.
- Codex subscription runtime is the primary path; Agents API is optional.
- Runtime execution and persistence belong to the backend, not the browser.

## Engineering Conventions

- Keep implementation style rules in `docs/code-style-reference.md`.
- Keep `AGENTS.md` focused on session procedure, scope, boundaries, and verification.

## Documentation Policy

- Keep `AGENTS.md` as the single agent context + procedure guide.
- Keep `docs/todo.md` as a short execution cursor.
- Keep docs minimal and avoid creating new standalone docs unless required.

## How to approach work for coding agents

- Always respect the `docs/code-style-reference.md` when writting and editing code!
- If there are small changes to files especially .md it means user
 edited them while you were working. Don't be surprised and just thread them as most recent version and adapt and cointnue your work normally.
- If ther are changed uncomited files (staged or not) in repository, just commit them with your changes (They are usually modification from user before or while you were working so consider them all good).

## Todo file for coding agents

the file `docs/todo.md` file is the execution todo for coding agents.
If asked to work on this file are general rules to follof:

- A prompt can override guidance here, if such info is included in prompt follow it, otherwis use guidance from here.
- Always do as much tasks as you can in one go. Do not end after each task.
- Always use git commit for each implementing each todo item (commit all modified files even if not modified by you).

notes how to work with the docs/todo.file:

- Take ownership of this file and add and iplement items in this file
- Always before finishg or doing git commit a task add todos which you identified as beneifical during your work
- Do not add new tests unless a task explicitly requires it or a failing test must be fixed.
- Prefer small, reviewable change packages.
- Do not write any new tests (unit, smoke, e2e, any kind)
- It is fine to verify unit tests after a task, but not smoke e2e

## Verification Baseline

- Before finishing task and before git commit run and fix issues:
  - `npm run typecheck`
  - `npm test`
  - `npm run build`
