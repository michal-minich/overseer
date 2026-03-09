# Code Style Reference

This repo should keep the current `overseer` style explicit, small, and easy to trace.

The strongest reference signals come from the best already-existing code in this repo and from prior local code patterns that favor clarity over cleverness.

## Core Traits

- Prefer small modules with an obvious owner.
- Keep composition explicit. Wiring should happen near the edge, not through hidden initialization.
- Use domain names first: `task`, `approval`, `worker`, `session`, `artifact`.
- Normalize input once at the boundary, then pass clean values inward.
- Prefer early returns over nested conditionals.
- Keep state ownership local and visible.
- Push parsing, formatting, and selection logic into pure helpers when it shrinks the main flow.
- Inside a class, keep abstraction layers stacked cleanly:
  - higher-level methods should read as workflow or business flow
  - lower-level helpers should absorb technical detail
- Keep UI as a control surface. Runtime details belong in backend/runtime modules.
- Emit concise operator-facing summaries, not raw internal detail.

## Refactor Heuristics

- Work in iterative passes around one file or one tight module cluster.
- Keep asking what can be made smaller, sharper, or more local until the module feels “finished”.
- If one function branches on many route or event types, move each case behind a small helper or route table.
- If multiple code paths toggle the same controls, centralize that state transition.
- If store mutation is always paired with event emission or callback fanout, wrap that pattern once.
- If a class handles multiple levels of concern, split out the lower-level technical part so the main class stays on higher-level concepts.
- If a class both batches work and performs boundary IO, keep the outer class about timing/ownership and push disk or transport detail into a smaller adapter.
- It is acceptable for nearby call sites to become slightly more explicit if the owning module becomes clearer and more coherent.
- Prefer direct TypeScript interfaces and narrow helper functions over generic machinery.
- Add a new file only when it creates a cleaner seam. Do not fragment trivial helpers across many files.

## Working Method

- Refactor top-down and bottom-up, repeatedly.
- Start from a module boundary, improve its internal layers, then follow the pressure it creates in its callers or callees.
- Optimize for “piece of art” local quality, but keep the whole path runnable after each pass.
- Prefer several focused passes over one giant speculative redesign.

## Boundaries

- `src/` should stay focused on UI state, rendering, local preferences, and browser capabilities.
- `server/` should own orchestration, runtime execution, persistence, and transport edges.
- `shared/` should contain stable protocol and parsing helpers that both sides genuinely share.

## Non-Goals

- No DI containers.
- No abstract base-class trees.
- No “framework” layer for simple request routing or UI state.
- No leaky frontend knowledge of worker-runtime implementation details.
