# Code Style Guide

This guide distills patterns from long-lived, heavily refactored systems. The goal is to preserve the engineering taste behind that work: explicit, maintainable, elegant code that survives many passes of scrutiny.

## Style Thesis

This style optimizes for:

- local clarity
- explicit ownership
- direct reasoning from input to effect
- strong boundaries at IO, storage, transport, and UI edges
- small modules with calm public surfaces
- mutation that stays visible and repairable
- code that gets better under repeated refactoring instead of more ornate
- architecture that can be reused across many different products

The central test is simple:

- Can a new reader find the owner?
- Can they trace the data flow without hunting through magic?
- Can they see where validation happens?
- Can they see where mutation happens?
- Can they predict failure behavior from the names alone?

If not, the code is still too noisy.

## What To Preserve

- domain-first layering
- tiny reusable primitives in a local helper layer
- explicit runtime contracts at boundaries
- small, directional adapters
- state owners with narrow mutation verbs
- direct control flow over framework cleverness
- realistic scenario tests with exact invariants
- repeated refinement until the code feels calm

## What Not To Do

- older TypeScript surface choices such as `export module`
- frequent `as never` or other escape hatches when a cleaner type shape is possible
- readonly types that are routinely made mutable again through helper casts
- incidental typos, debug leftovers, or temporary console logging
- module-scope mutable globals for app state when a state owner would be clearer
- constructors that quietly open sockets, bind servers, or start background work when an explicit lifecycle method would be clearer
- entrypoints that mix product startup, tests, demos, and experiments in one file
- syntax choices that are historical rather than essential to the design

Preserve the taste level. Improve the syntax when the improvement is real.

## Layering And Dependency Direction

Organize code in layers with clear downward dependency flow. Layer names can differ by project; ownership matters more than folder names.

| Layer | Owns | Must Not Own |
| --- | --- | --- |
| Foundation | low-level primitives, helper types, validation, tiny capability interfaces, generic storage/event/html helpers | product policy, app workflows, feature naming |
| Shared domain | reusable domain logic, repositories, builders, facades, persistence mapping, transport logic shared across runtimes | browser-only rendering, app shell composition |
| UI | DOM/view code, presentation adapters, local interaction state, display-only helpers | persistence, transport orchestration, backend policy |
| Experiments | prototypes, spikes, not-yet-hardened patterns | architectural defaults |
| Tests | explicit test aggregation by environment or product slice | production behavior |

Rules:

- Lower layers never import higher layers.
- Shared modules do not reach upward for app-specific policy.
- UI is a consumer of domain state, not the owner of persistence or execution.
- Backend or common orchestration owns runtime behavior and durable state.
- the experiments layer is a quarantine zone. Promote only after simplification and proof.

When pressure appears in the wrong direction, do not push the dependency down. Pull the seam up.

## App And Feature Layer

The app layer adds an important nuance: it should mostly be a composition and feature-packaging layer, but it is also where experiments and shortcuts tend to accumulate.

Keep the good part and reject the drift.

Good app-layer responsibilities:

- assemble concrete services and adapters
- define product-specific entities, matchers, commands, or views that are not reusable enough for lower layers
- host thin operation handlers at transport edges
- package one feature across small `entity`, `ui`, `ops`, or `session` files when those seams are real
- connect generic primitives into a product-specific workflow

Do not let the app layer become:

- a second shared-domain layer
- a dump for cross-feature policy
- a home for mutable globals when a class or store should own the state
- a place where tests, demos, and production startup are fused together

If app-specific code becomes reusable, stable, or shared by multiple features, move it down.

## Feature Packaging

A mature app layer suggests a useful packaging pattern for feature-scale code:
This is a good pattern when each folder has a real responsibility.
Do not create folders just for symmetry. If a feature is small, keep it flatter.

## Composition Roots

Top-level composition should stay explicit.

Rules:

- wire concrete collaborators near the application edge
- choose environment-specific adapters in one readable place
- let composition code know about lower layers, but not the reverse
- prefer straightforward construction and wiring over containers or registries
- use small bridging helpers when they reduce edge noise without hiding ownership

The reader should be able to open the entrypoint or composition module and understand the main object graph without solving a framework puzzle.

## Entrypoints And Startup

True entrypoints may perform startup work at module scope, but keep that discipline tight.

Rules:

- reserve top-level startup for real entry files
- keep startup sequencing readable and brief
- move substantial setup into named helpers or an app/server class
- separate production boot, test boot, and demo harness boot
- avoid process-wide mutable globals unless the file is the one true entrypoint and the tradeoff is deliberate
- prefer explicit `start`, `stop`, or `run` lifecycles for work that opens resources or schedules background tasks

The reference apps are useful here partly as a warning: explicit startup is good, but mixed startup-plus-demo code becomes noisy quickly.

## Module Ownership

One file should usually have one clear owner.

Good owners:

- one class with a narrow purpose
- one runtime contract family
- one focused helper namespace
- one table, store, adapter, builder, finder, or repository

Avoid files that mix several abstraction levels without a reason.

Preferred shape inside a file:

1. exported types and interfaces
2. main class or main functions
3. private helpers below

The first screen of a file should explain what it owns. A reader should not need the full file to guess its purpose.

Split a file when:

- one half is workflow and the other half is plumbing
- two groups of functions change for different reasons
- a helper starts attracting imports from multiple unrelated callers
- a boundary file starts owning parsing, mapping, validation, and persistence all at once

Do not split a file just to satisfy size aesthetics. Split only when the seam becomes cleaner.

## Public API Shape

Public APIs should be literal, not clever.

- Prefer named exports.
- Prefer file names that match the main exported owner.
- Prefer nouns for stateful owners and verbs for actions.
- Expose the smallest useful surface.
- Keep ownership obvious from import paths.
- Import from the file that owns the behavior unless a facade is intentionally the public surface.
- Prefer public readonly surfaces over public mutable fields.

Useful seam names, when the seam is real:

- `Builder`
- `Finder`
- `Rebuilder`
- `Store`
- `Codec`
- `Repository`
- `Workspace`
- `Table`
- `Receiver`
- `Sender`
- `Rpc`
- `Bridge`
- `Adapter`
- `Connection`
- `Server`
- `Translator`
- `Aspect`
- `Ops`

Do not invent these names for trivial wrappers.

## Naming And Contracts

Names must tell the caller what kind of guarantee they are getting.

Preferred verb meanings:

| Verb | Meaning |
| --- | --- |
| `get` | value must exist |
| `tryGet` or `find` | absence is normal |
| `create` | make new state, assign identity if needed |
| `set` | replace a direct field or field group |
| `add` | append or attach to a collection |
| `remove` | detach or delete from a collection; failure is exceptional unless prefixed |
| `delete` | remove an owned entity entirely |
| `mark` | advance state with a specific invariant |
| `load` | hydrate or read persisted data |
| `save` | write persisted data |
| `parse` | interpret external syntax or text |
| `convert` or `map` | transform one representation into another |
| `configure` | wire side effects between subsystems |

Rules:

- Use domain words first.
- Favor literal names over metaphor.
- Use short names only in tiny scopes where the role is obvious.
- Good short locals: `ix`, `id`, `pk`, `rt`, `ev`, `msg`, `cb`.
- Do not let terse names leak into wide scopes or public APIs.

## Types, Contracts, And Data Shapes

This style repeatedly pairs static typing with runtime contracts at system boundaries. Preserve that idea.

Rules:

- Use plain interfaces and type aliases for domain shapes.
- Keep domain objects simple and readable.
- Mark domain fields `readonly` by default.
- When data crosses a risky boundary, validate once near the edge.
- After validation, pass trusted values inward.
- Do not re-validate the same shape at every internal layer.

When runtime validation is necessary:

- define the runtime contract next to the type it protects
- give the contract a blunt name
- keep the pair easy to discover
- use the contract at storage, network, parsing, or public API boundaries

Good examples from the reference style:

- message schemas defined with runtime validators
- database row schemas defined next to table wrappers
- facade method contracts defined next to the facade
- flatten and rebuild steps kept in dedicated mappers

Do not pull runtime schema machinery into purely local helpers that already operate on trusted data.

## TypeScript-Specific Guidance

Use TypeScript to sharpen ownership and contracts, not to hide the code behind type tricks.

Rules:

- Prefer `interface` for object-shaped domain contracts that may be extended or implemented.
- Prefer `type` aliases for unions, mapped types, utility transforms, callable shapes, and composition of existing types.
- Prefer discriminated unions with string literals for closed domains such as events, messages, commands, and states.
- Prefer string-literal unions over `enum` unless interop, bitflags, or generated code make `enum` materially better.
- Prefer `unknown` at untrusted boundaries and narrow it deliberately. Avoid `any`.
- Let local variables infer when the type is obvious. Add explicit types to exported values, public methods, and boundary-facing functions when it improves readability or prevents drift.
- Mark domain fields and collection types as `readonly` by default. Keep mutable escape hatches local to the true owner.
- Prefer `satisfies` when validating object literals against a shape while preserving specific inference.
- Keep generic parameters few, named clearly, and justified by repeated payoff.
- Prefer overloads only when they make the API simpler for callers; otherwise use one explicit parameter object or union.
- Use assertion functions and type guards to narrow real runtime facts. Do not use assertions to paper over unclear ownership or control flow.
- Use exhaustive branching for closed unions. Prefer an `assertNever`-style helper over a silent default branch when a case set is meant to be closed.
- Keep `as`, non-null `!`, and other escape hatches rare, local, and easy to justify. If one is necessary, place it next to the invariant that makes it safe.
- Prefer private mutable state plus readonly getters over casting readonly fields back to mutable.
- Treat definite-assignment fields as a lifecycle tool, not a convenience. If a field is initialized later, the owning lifecycle should be obvious.
- Prefer standard ES module syntax. Do not introduce legacy namespace or module patterns in new code.

Useful defaults:

- public API: explicit
- local implementation detail: inferred
- boundary input: `unknown` plus validation
- domain object: `readonly`
- closed case set: discriminated union
- truly shared helper generic: small and concrete

Avoid:

- generic machinery that needs a second mental model
- conditional types that obscure a simpler design
- broad exported utility types with unclear ownership
- pervasive casting as a substitute for modeling
- using the type system to compress code that should stay explicit
- delayed field initialization without a clear lifecycle boundary

## Interface Size And Composition

Default rule: keep interfaces very small. Smaller is better.

- Do not create large "god interfaces" that mix visibility flags, button states, copy text, input values, and control wiring in one type.
- Prefer composing a final shape from small focused parts (for example: `DialogVisibility`, `DialogInputs`, `DialogActions`, `DialogCopy`).
- Keep each interface centered on one concern and one reason to change.
- Use `extends` only for very small, truly shared fragments where the semantic relationship is real.
- Prefer explicit composition over inheritance when in doubt.
- Do not force unrelated contracts to share a base just because they both have common field like `id` and `name`.
- Shared fragments should be generic and domain-neutral. Feature-specific meaning stays in feature interfaces.

## Mutation And State Ownership

The strongest code in this style is strict about who is allowed to mutate state.

Rules:

- One class or module owns each mutable structure.
- Mutation should be explicit and named.
- Validate before mutating.
- Repair all secondary structures in the same operation.
- Emit events only after the state is coherent.
- Keep related mutation steps physically close.
- Validate the full operation before the first write when the change must be atomic.
- Expose readonly views of mutable collections whenever the caller should observe but not mutate.

Patterns to preserve:

- builders own create, set, add, remove, delete operations
- stores own persistence mutations
- tables own row-level database writes
- views own DOM mutation for their own subtree
- selection, queue, or observable helpers own their own internal arrays

What to avoid:

- hidden mutation through observers or proxies
- mutation scattered across callers
- partial updates that require a later repair pass
- setters that silently rebuild unrelated state elsewhere
- mutating foreign-owned state through type escapes or helper casts

If a structure has reverse references, indexes, caches, selection state, or event subscribers, update them in the same owner and in the same mutation flow.

## Separate Orchestration From Mechanism

The strongest modules in this style read in layers:

- public method: workflow or business meaning
- middle helper: one domain step
- low-level helper: technical mechanics

Examples of good seams:

- builder versus relation repair helpers
- repository versus table access
- receiver versus transport message parsing
- grid view versus HTML adapter
- bridge/configure function versus the classes it connects

High-level files should feel calmer after the split, even if nearby low-level code becomes a little more explicit.

## Prefer Simple Data Structures

Prefer plain objects, arrays, maps, and small classes.

- Keep state shapes simple enough to print and inspect.
- Use classes when there is real owned state or invariants.
- Use plain functions or small modules for stateless helpers.
- Avoid generic machinery unless it pays for itself repeatedly.
- Mild duplication is acceptable if it avoids a larger abstraction leak.

This style prefers understandable structure over maximal reuse.

## Build A Tiny Internal Standard Library

One of the clearest lessons in this style is to build a very small local helper layer and use it consistently.

Typical helper categories:

- array mutation helpers
- basic type guards
- object-key helpers
- formatting and debug helpers
- lightweight async helpers
- error message helpers

Rules for helper modules:

- each helper file should stay narrow
- helpers should remove repeated noise, not become a second framework
- helper names should be blunt and unsurprising
- if a helper is only used once, keep it local until reuse becomes real

Avoid:

- giant `utils` dumping grounds
- helpers that hide domain meaning
- helpers that silently do too much

## Control Flow

Control flow should read top-down and feel predictable.

Preferred habits:

- use early returns
- use direct `if` and `switch` trees for compact closed domains
- keep loops explicit when the data shape is simple
- break complex workflows into a small public method plus private helpers
- keep branching local when the case set is still small enough to see at once

Avoid:

- visitor frameworks for tiny domains
- callback mazes
- boolean flag tangles
- hidden registration systems when an explicit list is enough

The reference project often chooses a plain `switch` over a registry. That is usually the right choice while the domain remains compact.

## Error Semantics

One of the strongest habits in this style is that failure types are named and used consistently.

Keep a small error vocabulary with meaning:

- `internal`: impossible state, broken invariant, programmer error
- `invalid`: caller asked for an operation that is not valid now
- `contract`: storage or network data violated an external contract
- `io`: operating system, network, or hardware failure

Rules:

- Throw as soon as an invariant is known to be broken.
- Use precise error messages with concrete values.
- Make error text useful in tests and logs.
- Do not swallow impossible states.
- Do not return `undefined` for exceptional conditions that deserve a failure.

This keeps debugging direct and makes contracts visible.

## Interfaces And Capability Boundaries

Prefer tiny interfaces for capabilities:

- `Clock`
- `Writer`
- `Log`
- `Sender`
- `DbConnection`

These are useful because they:

- clarify what the consumer actually needs
- keep substitutes small
- make tests cheaper without heavy mocking frameworks

Rules:

- keep capability interfaces tiny
- put behavior-rich logic in concrete owners, not in wide interfaces
- use one or two focused implementations rather than inheritance trees

## Adapters, Facades, And Bridges

The reference project is full of small directional seams. This is a major pattern to preserve.

Use adapters when two subsystems speak different representations or lifecycles.

Good uses:

- runtime facade to transport messaging
- socket message wrapper to domain handler
- database row mapper to entity model
- builder change stream to persistence saver
- observable collection to grid view

Rules:

- adapters should be thin and directional
- each adapter should make one seam explicit
- use small bridge functions for wiring where possible
- composition roots may create adapters, but adapters should not own app policy

Useful pattern:

`configureXToY(...)` is often better than stuffing the wiring into a larger class constructor.

Another good edge pattern for server-side TypeScript applications:

- thin `Ops` classes that translate transport payloads into domain-service calls
- connection or session objects that own per-connection state
- app/server classes that wire these pieces together without absorbing their logic

## Persistence And Database Style

Persistence code in this style is very explicit. Keep that approach.

Rules:

- one table wrapper should own one table or one focused persistence surface
- define row contracts near the table
- prepare statements once
- expose blunt operations such as `insert`, `update`, `delete`, `select`
- keep SQL or storage shape details inside the table wrapper
- keep domain rules in repositories, workspaces, or builders, not in the raw table API

Preferred split:

- `Table`: row-level storage access
- `Repository` or `Workspace`: domain queries and use cases
- converter/mapper: flatten or rebuild domain representations
- bridge/configure helper: attach persistence to domain events

Do not let table wrappers accumulate feature workflow logic.

## Domain Modeling

Model the domain with plain, inspectable objects and explicit relations.

Rules:

- store identity plainly
- keep relation fields literal
- keep derived reverse links or indexes explicit
- separate flat persisted forms from hydrated in-memory forms when needed
- rebuild references in dedicated mapping code, not ad hoc across callers

When modeling mutations:

- expose direct verbs on the owning class
- validate the requested change first
- mutate the primary structure
- repair reverse links and indexes
- emit the domain change event

This pattern is more maintainable than distributing mutation across many entity instance methods.

## Eventing And Observables

Use tiny typed observable primitives for local fanout when needed. Keep them simple.

Rules:

- use direct callback lists
- keep event payloads plain
- keep observable ownership local
- expose one clear event stream per concern
- treat emitted events as part of the contract

Avoid:

- global event buses
- reactive frameworks for small local state
- event systems that make mutation order hard to reason about

If the event stream is important, test it directly.

## UI And DOM Style

The UI layer in this style is hand-built and explicit. That is a core lesson.

Rules:

- UI code should own presentation and local interaction only.
- Build DOM explicitly through focused helpers or tiny wrappers.
- Views should expose an `element` and keep DOM ownership local.
- Keep DOM mutation incremental and precise.
- Use small adapters when one view can target multiple HTML shapes.
- Keep translation lookup at the UI edge.

Patterns to reuse:

- low-level DOM helpers for repetitive element creation
- tiny view wrappers
- view classes that subscribe to observable data and mutate only their own subtree
- interaction aspects layered onto a base view rather than fused into it

Quality guardrails:

- keep view classes under a responsibility ceiling
- if a view starts handling rendering, parsing, query semantics, creation rules, focus restoration, selection state, and domain mutation, split the non-visual logic out
- DOM event handlers should delegate quickly to named methods or collaborators
- keep domain parsing and command interpretation outside the rendering path when that logic can be shared or tested independently

Avoid:

- hidden template magic for simple components
- browser code that owns persistence or backend orchestration
- giant UI controllers that mix rendering, data access, and domain rules
- app views that quietly become feature orchestrators, parser owners, store owners, and network clients all at once

## Testing Style

The reference project is very clear here: tests are explicit, scenario-driven, and local.

Rules:

- keep test harnesses small
- aggregate suites explicitly
- colocate tests near the module they exercise when possible
- use top-level suite files to compose environment-specific runs
- build realistic objects and state transitions
- assert side effects, emitted events, and error text when they are contractual

Preferred test shape:

1. build a realistic starting state
2. perform one domain operation
3. assert the resulting state
4. assert related side effects
5. assert failure behavior for invalid operations

Good habits in this style:

- exact assertions for event payloads
- exact assertions for thrown error messages
- explicit environment suite files such as common, node, web, or ui
- minimal mocking

Avoid:

- hidden filesystem-based test discovery for a small suite
- giant fake frameworks
- tests that only assert return values while ignoring side effects

## Working Method

The reference project was not written in one pass. Its quality comes from iteration. That process is part of the style.

Preferred working method:

1. make the code work
2. inspect the owner and abstraction level
3. move plumbing out of workflow
4. sharpen names
5. reduce indirection
6. repair boundary placement
7. simplify again

Ask repeatedly:

- Is the owner obvious?
- Is this file doing one level of abstraction or several?
- Is the mutation owner explicit?
- Are validation and normalization happening once, near the edge?
- Would a small helper calm the main flow?
- Would a direct branch be clearer than a framework pattern here?
- Are imports pointing at the real owner?

Do several focused passes. Do not wait for a giant redesign.

## Surface Conventions

These are not the heart of the style, but they help preserve the feel.

- Prefer `readonly` on domain properties and public fields unless mutation is the point.
- Use 4-space indentation.
- Use blank lines to separate conceptual steps, not every line.
- Keep comments sparse and purposeful.
- Use comments mainly for non-obvious intent, not mechanical narration.
- Prefer one-line guard clauses when the statement is genuinely trivial and visually obvious; otherwise use braces.
- Wrap long expressions at semantic boundaries, not arbitrary columns.
- Keep imports direct and explicit.

## Refactor Heuristics

When code feels wrong, apply these checks:

- If a class mixes workflow and transport/storage detail, push detail down.
- If one method mutates state and repairs indexes in several places, centralize that mutation.
- If callers import a helper through an unrelated file, fix ownership instead of adding more pass-through exports.
- If a file starts reading like a registry of special cases, check whether a direct `switch` plus helpers is cleaner.
- If UI code starts deciding backend policy, move the policy down.
- If a lower-level module needs app decisions, move the seam upward.
- If a helper exists only to make a call site shorter, reconsider whether it earns its existence.

## Things To Avoid

- DI containers
- abstract class hierarchies for simple capability seams
- hidden initialization
- global service locators
- broad utility dumping grounds
- magical reactivity for local state
- auto-discovery systems when an explicit list is small enough
- abstractions invented before repeated need appears
- domain objects that mutate themselves in many scattered ways
- transport or storage details leaking through domain APIs

## Practical Checklist For New Code

Before merging a new module or refactor, check:

1. Is the layer correct?
2. Is the file owner obvious from the name and imports?
3. Do the exported names encode guarantees and failure policy?
4. Does boundary validation happen once, near the edge?
5. Is mutation clearly owned and fully repaired in one place?
6. Are adapters thin and directional?
7. Does the top-level flow read calmly without diving through indirection?
8. Do tests cover realistic scenarios, side effects, and invalid operations?
9. Did we keep only the durable taste, not historical rough edges?

If the answer to any of these is "no", keep refining.
