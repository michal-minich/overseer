# Todo

## Refactor Program

Current pressure points worth fixing in order, not piecemeal:

- lowercase dash support modules: `src/system` 40, `src/apps/task-detail` 27, `server/api` 14, `server/coordinator` 12, `src/apps/missions` 9, plus smaller clusters across `src/apps/*`, `server/*`, and `shared`
- oversized owners: `src/apps/missions/MissionsApp.ts` 1586 lines, `src/apps/task-detail/TaskDetailApp.ts` 1285, `server/missions/MissionCoordinator.ts` 937, `src/apps/settings/SettingsApp.ts` 931
- suffix sprawl: 34 `*-model.ts`, 14 `*-state.ts`, 8 `*-copy.ts`, 6 `*-elements.ts`
- type drift: `null` appears 154 times in `server`, 17 times in `src`, and 4 times in `shared`; `| undefined` appears 221 times in `server`, 220 times in `src`, and 3 times in `shared`

### Guardrails

- [ ] Implement this plan in small, reviewable commits. Finish each completed item with `npm run typecheck`, `npm test`, and `npm run build`.
- [ ] Keep each completed todo item in its own git commit and include all modified files that belong to that task.
- [ ] Do not add new tests unless a task explicitly requires them or an existing failing test must be repaired.
- [ ] Prefer calm folder owners over suffix-driven file names. New files should be the folder name or a real owner noun, not another wave of `*-model`, `*-state`, `*-copy`, or `*-elements`.
- [ ] Prefer `undefined` and absent optional keys over `null`. Prefer `field?: T` over `field?: T | undefined`.
- [ ] Prefer explicit state owners and explicit mutation verbs over generic patch bags plus `Record<string, unknown>` casts.

## Phase 1: Collapse Lowercase Dash Modules Into Folder Owners

This is the first major cleanup pass. The goal is to stop spreading one feature across a pile of tiny sibling files and instead make each folder readable through one owner file plus a few real class owners.

### Global merge rules

- [ ] For each folder below, create a single landing file named after the folder: `approvals.ts`, `workers.ts`, `settings.ts`, `missions.ts`, `task-detail.ts`, `shell.ts`, `system.ts`, `api.ts`, `coordinator.ts`, `runtimes.ts`, `integrations.ts`, `http.ts`, `bootstrap.ts`, `setup.ts`, `store.ts`, `rate-limits.ts`, `smoke.ts`, `server.ts`, and `shared.ts` where needed.
- [ ] Move exported interfaces, types, constants, pure builders, and tiny local helpers from lowercase dash modules into the folder owner file.
- [ ] Rewrite imports to point at the folder owner file, then delete the old dash modules instead of turning them into barrels.
- [ ] Keep only real PascalCase state owners or lifecycle owners as separate files. If a file does not own mutable state, a resource lifecycle, or a concrete boundary adapter, it should usually not stay separate.
- [ ] Reorder merged owner files so the top of the file explains the folder: exported types first, public builders next, private helpers last.
- [ ] If a landing file becomes a second dumping ground, split it only into a small number of real owners with clear nouns. Do not recreate the current suffix fan-out under new names.

### `src/apps/approvals` -> `approvals.ts` (2 dash files, 689 lines)

- [x] Merge `approvals-elements.ts` and `approvals-model.ts` into `approvals.ts`.
- [x] Keep `ApprovalsApp.ts` as the screen owner, but make it depend on one sibling owner instead of separate `elements` and `model` helpers.
- [x] Co-locate approval list state, control preference IO, empty-state copy, and DOM creation because they all describe one view.
- [ ] Delete the local storage contract duplication once a shared key-value storage interface exists.

### `src/apps/workers` -> `workers.ts` (2 dash files, 1019 lines)

- [x] Merge `workers-elements.ts` and `workers-model.ts` into `workers.ts`.
- [x] Fold card state, scope filtering, ordering, overview chips, and DOM creation into one owner so `WorkersApp.ts` stops hopping between sibling helpers.
- [x] Align the workers scope/order preference flow with approvals after both folders are merged.
- [ ] Remove duplicated control preference storage contracts after the shared storage interface lands.

### `src/apps/settings` -> `settings.ts` (2 dash files, 2027 lines)

- [x] Merge `settings-elements.ts` and `settings-model.ts` into `settings.ts`.
- [x] Group the merged code by real sections: auth, sessions, API base, project roots, rate limits, memory prompts, execution defaults, and notification/speech preferences.
- [x] Remove duplicate rate-limit display helpers by sharing one formatting path with the system rate-limit badge.
- [ ] Keep `SettingsApp.ts` focused on orchestration and event wiring instead of owning UI copy, parsing, DOM shape, and async workflow details at once.

### `src/apps/shell` -> `shell.ts` (2 dash files)

- [x] Merge `taskbar-icon-model.ts` and `taskbar-visibility-model.ts` into `shell.ts`.
- [x] Decide whether `Taskbar.ts` should absorb the remaining tiny helpers directly once the merge is complete (kept shell policy helpers in `shell.ts`; kept `Taskbar.ts` as the DOM/view owner).

### `src/apps/missions` -> `missions.ts` (9 dash files, 3455 lines)

- [ ] Merge `mission-detail-elements.ts`, `mission-detail-live-update.ts`, `mission-detail-model.ts`, `mission-detail-render-state.ts`, `mission-detail-view-state.ts`, `mission-start-dialog-view-state.ts`, `mission-start-model.ts`, `missions-elements.ts`, and `missions-model.ts` into `missions.ts`.
- [ ] Organize the merged owner into explicit regions: list filtering and cards, detail editors, mission start dialog, DOM creation, and private formatting helpers.
- [ ] Remove the split between `detail model`, `detail render state`, `detail view state`, and `live update` helpers when they all serve one screen and change together.
- [ ] Keep `MissionsApp.ts` as the orchestration owner, but move pure builders and view-state calculations out of the class.
- [ ] After the merge, look for dead intermediary layers that can disappear entirely instead of surviving under a new file name.

### `src/apps/task-detail` -> `task-detail.ts` (27 dash files, 5074 lines)

- [ ] Merge all lowercase dash files in the folder into `task-detail.ts`.
- [ ] Keep only the true stateful owners separate for now: `TaskDetailApp.ts`, `TaskDetailHistoryModel.ts`, `TaskEventHistory.ts`, `TaskDetailReadAloud.ts`, `TaskStartDraftController.ts`, and `TaskStartVoiceDictationController.ts`.
- [ ] Collapse selection, screen state, session flow, prompt preview, summary, timeline, history controls, history state, text rendering, task-start state, and task-start view-state code into one owner.
- [ ] Delete intermediary layers whose only job is to rename or relay neighboring helpers once the merged owner is stable.
- [ ] Make `TaskDetailApp.ts` import one sibling owner plus the true class owners instead of a long list of tiny neighboring modules.
- [ ] Re-evaluate whether `task-start-draft-state.ts` deserves a separate shape at all or should live next to the draft controller or the merged folder owner.

### `src/system` -> `system.ts` (40 dash files, 2833 lines)

- [ ] Merge the lowercase dash helpers into `system.ts` as the landing owner.
- [ ] Co-locate connection hints, copy helpers, request normalization, select-option builders, voice dictation helpers, rate-limit badge helpers, browser notification adapters, storage keys, and other tiny stateless utilities.
- [ ] Keep the real class owners separate: `OverseerStore.ts`, `OverseerClient.ts`, `PreferencesStore.ts`, `NotificationCenter.ts`, and `SubscriptionRateLimitController.ts`.
- [ ] After the landing merge, split only if real owners emerge such as `StartDialog`, `ConnectionState`, or `RateLimitView`. Do not preserve forty tiny utility files out of habit.
- [ ] Eliminate the current spread where copy text and behavior are split across separate `*-copy`, `*-model`, `*-state`, and `*-options` files for the same feature.

### `server/api` -> `api.ts` (14 dash files, 1204 lines)

- [x] Merge the lowercase dash files into `api.ts`.
- [x] Keep `SseHub.ts`, `TaskCreateRequestResolver.ts`, and `MissionCreateRequestResolver.ts` separate only if they still own meaningful boundaries after the merge.
- [x] Fold request parsing, route matching, route creation, response helpers, normalization helpers, and route-handler wiring into one calmer owner.
- [x] Remove the split between `api-support`, `api-route`, `create-api-handler`, `create-api-routes`, and transport-model helpers when they are all part of one HTTP boundary surface.
- [x] Unify mission and task request parsing conventions before the folder is split again.

### `server/coordinator` -> `coordinator.ts` (12 dash files, 1778 lines)

- [ ] Merge the lowercase dash files into `coordinator.ts`.
- [ ] Keep `OverseerCoordinator.ts`, `CoordinatorTaskRunner.ts`, `CoordinatorTaskCommands.ts`, `CoordinatorState.ts`, `CoordinatorRunState.ts`, `CoordinatorApprovalFlow.ts`, and `CoordinatorResult.ts` separate unless the merge proves a smaller set of real owners is better.
- [ ] Collapse `policy`, `patch`, `resume`, `execution`, `drain`, `events`, `command model`, and `approval-flow model` helpers into one explicit owner instead of scattering private runner logic across many files.
- [ ] Push truly private helper logic down into `CoordinatorTaskRunner.ts` when the helper is used only there.
- [ ] Keep the public coordinator surface small and directional after the merge.

### `server/missions` -> `missions.ts` (4 dash files, 1815 lines)

- [x] Merge `mission-cycle-state-model.ts`, `mission-message-model.ts`, `mission-model.ts`, and `mission-runtime-failure-model.ts` into `missions.ts`.
- [x] Keep `MissionCoordinator.ts`, `MissionCycleExecutor.ts`, `MissionFileSync.ts`, `MissionLoopScheduler.ts`, `MissionPromptBuilder.ts`, and `MissionReportParser.ts` separate as long as they remain real owners.
- [x] Consolidate mission status text, report interpretation, failure classification, and status-transition helpers so they stop living in tiny sibling files.
- [x] Make mission orchestration read top-down instead of jumping across status and copy helpers.

### `server/runtimes` -> `runtimes.ts` (5 dash files, 815 lines)

- [x] Merge `codex-turn-progress.ts`, `codex-turn-result.ts`, `codex-turn-state.ts`, `codex-turn-stream.ts`, and `codex-worker-runtime-model.ts` into `runtimes.ts`.
- [x] Keep runtime classes and explicit boundary owners separate: `WorkerRuntime.ts`, `RuntimeRouter.ts`, `CodexWorkerRuntime.ts`, `AgentsWorkerRuntime.ts`, and `CodexTurnTracker.ts`.
- [x] Co-locate codex session id normalization, turn parsing, usage translation, progress interpretation, and result building because they are one adapter surface.
- [x] Remove duplicate tiny runtime model files once the merged owner clarifies the true seams.

### `server/integrations` -> `integrations.ts` (4 dash files, 721 lines)

- [x] Merge `codex-session-import-model.ts`, `codex-session-record.ts`, `codex-session-scan.ts`, and `codex-session-selection.ts` into `integrations.ts`.
- [x] Keep `CodexSessionImporter.ts`, `CodexSessionFileIndex.ts`, and `CodexSessionDataSource.ts` separate if they remain real boundary owners.
- [x] Co-locate record parsing, index selection, filename scanning, and session metadata classification.

### Smaller folder merges

- [x] `server/http` -> `http.ts`: merge `auth-session-token.ts`, `basic-auth.ts`, and `request-body.ts`.
- [x] `server/bootstrap` -> `bootstrap.ts`: merge `create-runtime-system.ts`, `graceful-shutdown.ts`, and `network-server.ts`.
- [x] `server/setup` -> `setup.ts`: merge `setup-state.ts` into a folder owner and keep `MinimumSetupService.ts` separate only if it remains a real service owner.
- [x] `server/store` -> `store.ts`: merge `entity-id.ts` into a folder owner or into the true owning store layer after the store APIs settle.
- [x] `server/rate-limits` -> `rate-limits.ts`: merge `rate-limit-model.ts` into the folder owner and keep the reader/store/service classes separate.
- [x] `server/smoke` -> `smoke.ts`: merge policy and helper files so smoke behavior stops duplicating env parsing in several siblings.
- [ ] `server` root -> `server.ts`: use one landing owner for root-level lowercase dash helpers only if it helps the rename wave, then quickly carve it into real owners instead of keeping a root dumping ground forever.
- [x] `shared`: move `task-routing.ts` into the real shared owner. If it belongs with contracts, absorb it into `protocol.ts`; otherwise create `shared.ts` and delete the tiny extra helper file afterward.

### Test helper cleanup after production folders settle

- [ ] Leave behavior test files alone until the production-folder merges stop moving imports around.
- [ ] After the production merge wave, merge helper-style test files per folder where it actually reduces churn: `server/api/tests/api-test-harness.ts`, `server/coordinator/tests/*`, `server/runtimes/tests/codex-runtime-test-harness.ts`, and similar harness modules.

## Phase 2: Normalize Optionality, Remove `null`, And Shrink Contract Noise

- [ ] Remove `null` from domain, UI, and patch shapes unless a boundary truly requires a three-state distinction. Current `null` usage is mostly a deletion sentinel, not real domain meaning.
- [ ] Replace `field?: T | undefined` with `field?: T` everywhere. Known drift points include `src/system/overseer-client-model.ts`, `src/apps/task-detail/task-start-model.ts`, `server/api/task-create-validation.ts`, `server/api/mission-request-model.ts`, `server/api/task-create-cwd-policy.ts`, and `server/coordinator/coordinator-command-model.ts`.
- [ ] Replace store patch contracts that currently rely on `null` deletion semantics. `server/store/TaskStore.ts` and `server/store/MissionStore.ts` should move toward explicit mutation methods or explicit clear operations instead of `field?: value | null`.
- [ ] Remove generic `Record<string, unknown>` patch application and field deletion casts from store owners. Make mutation steps literal and type-safe.
- [ ] Normalize rate-limit parsing to return absent optional fields instead of `null` where a missing value is the real meaning.
- [ ] Remove `string | null | undefined` and `number | null | undefined` helper signatures when the system can be normalized once at the boundary.

## Phase 3: Split Large Interfaces Into Composable Shapes Without Multiplying Files

- [ ] Refactor `shared/protocol.ts` so large contracts are built from smaller composable interfaces instead of one monolithic declaration per entity.
- [ ] Break `Task` into smaller fragments such as identity, execution settings, routing, result/output, and usage. Keep the final exported `Task` shape readable.
- [ ] Break `Mission` into smaller fragments such as setup, runtime selection, current-cycle state, operator note state, and report/progress state.
- [ ] Break subscription rate-limit contracts into reusable fragments so `SubscriptionRateLimitWindow`, `SubscriptionRateLimitSnapshot`, and response payloads do not repeat optional semantics.
- [ ] Separate domain entity contracts from transport request/response contracts inside `shared/protocol.ts` so one file can still be calm and navigable.
- [ ] Remove duplicate interface names with different meanings. Current collisions include multiple `CreateTaskInput` and `CreateMissionInput` declarations across client, store, coordinator, and mission layers.
- [ ] Rename boundary-local shapes so ownership is obvious: request DTOs, normalized input, store seed data, and command payloads should not all share the same noun.

## Phase 4: Remove Cross-Feature Duplication And Build A Tiny Shared Standard Library

- [ ] Unify reasoning-effort normalization. It is duplicated today in `server/api/task-create-validation.ts`, `server/api/mission-request-model.ts`, and `server/codex-model-discovery.ts`.
- [x] Unify rate-limit percent formatting. It is duplicated today in `src/apps/settings/settings.ts` and `src/system/subscription-rate-limit-badge.ts`.
- [ ] Unify storage-backed control preference IO used by approvals and workers instead of keeping two near-identical local interfaces and read/write helpers.
- [ ] Unify connection hint builders so approvals, workers, task detail, main shell, and future screens all read from one small system owner.
- [ ] Unify string-reading and boundary-normalization helpers. `readString` and similar narrow parsers are repeated in `src/system/ui-format.ts`, `server/integrations/integrations.ts`, and `server/rate-limits/CodexSessionRateLimitReader.ts`.
- [ ] Unify env strict-mode parsing. `isStrictModeEnabled` is duplicated in `server/git-index-write-capability.ts`, `server/network-bind-capability.ts`, `server/setup-doctor.ts`, and `server/smoke/smoke.ts`.
- [ ] Unify start-dialog logic shared by task creation and mission start. `task-start-model.ts`, `task-start-dialog-view-state.ts`, `mission-start-model.ts`, and `mission-start-dialog-view-state.ts` are clearly parallel and should share one system-level pattern.
- [ ] Unify voice dictation UI state and button copy so task start, mission start, and other future dictation entry points do not each carry their own wording and toggle rules.
- [ ] Unify empty-state and filter-summary builders for approvals, workers, missions, and task detail where the logic is structurally identical.

## Phase 5: Shrink Oversized Owners And Move Toward Real State Owners

### UI owners

- [ ] Reduce `src/apps/task-detail/TaskDetailApp.ts` from an everything-owner into an orchestration class. Move pure render-state building, selection derivation, dialog-state calculation, and session-flow copy out of the class.
- [ ] Replace the many loose fields in `TaskDetailApp.ts` with a smaller set of grouped state objects so selection, task-start draft, and action state are not scattered across the class body.
- [ ] Reduce `src/apps/missions/MissionsApp.ts` by replacing the many parallel `Map` and `Set` fields with one grouped mission editor state owner keyed by mission id.
- [ ] Simplify mission todo refresh ownership. Today todo content, errors, loading state, timestamps, and polling behavior are spread across several maps and timers.
- [ ] Reduce `src/apps/settings/SettingsApp.ts` by grouping DOM elements per section and moving section-specific state builders and copy out of the class.
- [ ] Keep `src/main.ts` as a composition root. Move screen-specific copy, normalization, and state-derivation helpers out of the entrypoint.

### Backend owners

- [ ] Reduce `server/missions/MissionCoordinator.ts` by separating mission orchestration from mission patch construction, message text creation, and failure/status translation.
- [ ] Reduce `server/coordinator/CoordinatorTaskRunner.ts` by pulling private helper logic either into the class itself or one nearby owner, not a constellation of tiny `coordinator-task-runner-*` files.
- [ ] Revisit `server/project-directories.ts` and `server/config.ts` after the merge wave; both are becoming mixed owners of parsing, persistence, defaults, and policy.
- [ ] Simplify `server/store/TaskStore.ts` and `server/store/MissionStore.ts` so they read as literal mutation owners rather than generic patch applicators.

## Phase 6: Tighten Behavior Boundaries And Make Ownership More Obvious

- [ ] Keep the app layer as a composition layer. If logic becomes shared between UI apps, move it down into `src/system` or `shared` instead of copying it sideways.
- [ ] Keep transport validation near transport edges. Do not let normalized request parsing live partly in API helpers, partly in coordinator helpers, and partly in store owners.
- [ ] Keep copy text near the behavior it explains. Avoid separate copy files when the copy is only used by one behavior owner.
- [ ] Keep DOM mutation inside view owners. Avoid creating helper files whose only job is to shuffle values from one render-state function into another.
- [ ] Prefer real nouns for owners after the merge. Examples that should survive only if the seam is real: `TaskDetailReadAloud`, `MissionCoordinator`, `NotificationCenter`, `PreferencesStore`, `CodexTurnTracker`.

## Recommended Execution Order

- [ ] Start with the smallest feature folders first: `src/apps/approvals`, `src/apps/workers`, `src/apps/shell`, and `src/apps/settings`.
- [ ] Then merge the high-churn UI folders: `src/apps/missions`, `src/apps/task-detail`, and `src/system`.
- [ ] Then merge the backend boundary folders: `server/http`, `server/bootstrap`, `server/setup`, `server/store`, `server/rate-limits`, `server/integrations`, `server/runtimes`, `server/api`, `server/missions`, and `server/coordinator`.
- [ ] Finish with contract cleanup, duplicate helper removal, and oversized-owner reduction after the import graph has settled.
