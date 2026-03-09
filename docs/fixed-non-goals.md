# Fixed Non-Goals

These items are intentionally out of scope for now.

## Platform Scope

- Do not start with a native iOS app.
- Do not build a multi-user SaaS system.
- Do not optimize first for cloud-only execution.

## Product Scope

- Do not try to replicate full VS Code/Codex IDE behavior in v1.
- Do not build a generic public chatbot product.
- Do not add broad autonomous write access without approvals.

## Agent UX

- Do not expose raw chain-of-thought as a product feature.
- Do not rely on direct control of already-open VS Code windows as the primary orchestration model.
- Do not make `iMessage` or `Signal` the primary control plane.

## Engineering Scope

- Do not port `maker-garden` wholesale.
- Do not copy its storage/editor subsystems that are unrelated to `overseer`.
- Do not over-engineer with heavyweight orchestration infrastructure before a working v1 exists.
