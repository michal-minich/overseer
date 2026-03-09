# Docs

This folder contains durable project context for future implementation sessions.

Current files:

- `docs/fixed-foundations.md` - currently fixed product and technical decisions
- `docs/fixed-non-goals.md` - things intentionally out of scope for now
- `docs/engineering-handoff.md` - current repo state, architecture direction, and key invariants
- `docs/implementation-plan.md` - phased build plan for `overseer`
- `docs/todo.md` - implementation queue for the next coding agent
- `docs/code-style-reference.md` - durable coding/refactor style cues for `overseer`

Rule:

- Fixed docs should contain only decisions that are actually settled.
- Plans and todos may change, but should stay concrete and implementation-oriented.

Current verification baseline:

- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run smoke:codex`
