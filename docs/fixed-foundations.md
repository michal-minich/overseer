# Fixed Foundations

This document contains decisions that are currently treated as fixed.

## Product Direction

- `overseer` is a personal agent control panel for one operator.
- The app is meant to steer multiple workers, not only chat with a single assistant.
- The first practical goal is to manage coding, research, automation, and approval-driven tasks from Mac and phone.

## Platform Direction

- The first-class target is a web app installed as a PWA.
- The PWA must work well on desktop and iPhone.
- Native iOS is not required for v1.

## Technical Direction

- The project stack should stay close to the `maker-garden/` reference project:
  - `Vite`
  - `TypeScript`
  - PWA support
  - small explicit classes/modules
  - minimal framework magic
- Local agent execution should run in a backend/runtime process on the Mac.
- The frontend is a control surface, not the execution environment.

## Model and Runtime Direction

- Default local coding/runtime path:
  - `Codex SDK`
  - authenticated via existing ChatGPT/Codex subscription when possible
- Secondary path:
  - OpenAI API
  - `Agents SDK`
  - used only when subscription-only runtime is not enough

## Cost Direction

- Prefer the subscription-backed `Codex` path first.
- Add API-backed workers only where they unlock meaningful capability not available through the subscription path.

## UI Direction

- The UI must support:
  - overseer chat
  - worker status visibility
  - task history
  - approvals
  - artifacts/logs
- The UI should expose concise execution summaries, not raw hidden reasoning.

## Reference Project Rule

- `maker-garden/` remains in this repository as a read-only reference.
- It is present to reuse architecture ideas, coding style, and PWA setup.
- It should not be edited during `overseer` implementation unless explicitly requested.
