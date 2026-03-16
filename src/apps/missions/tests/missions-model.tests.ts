import assert from "node:assert/strict";
import type { Mission, MissionMessage } from "../../../../shared/protocol.js";
import {
  buildMissionCardState,
  buildMissionMessagePreview,
  describeMissionFilterSummary,
  buildMissionSections,
  filterMissionsForList,
  hasActiveMissionListFilters,
  resolveMissionListSelection,
  resolveMissionActionState,
} from "../missions-model.js";

export function testMissionsModel(): void {
  testBuildMissionSections();
  testBuildMissionCardState();
  testBuildMissionMessagePreview();
  testQueuedGuardrailHints();
  testFilterMissionsForList();
  testMissionFilterResetState();
  testDescribeMissionFilterSummary();
  testResolveMissionListSelection();
  testMissionFailureHints();
  testResolveMissionActionState();
  console.log("MISSIONS_MODEL_TESTS_OK");
}

function testBuildMissionMessagePreview(): void {
  const messages = [
    createMissionMessage({
      id: "message-1",
      role: "overseer",
      kind: "status",
      text: "Mission cycle 1 started.",
    }),
    createMissionMessage({
      id: "message-2",
      role: "agent",
      kind: "report",
      taskId: "task-1",
      text: "Cycle 1 report.",
    }),
    createMissionMessage({
      id: "message-3",
      role: "overseer",
      kind: "status",
      text: "Mission cycle 2 started.",
    }),
    createMissionMessage({
      id: "message-4",
      role: "overseer",
      kind: "status",
      text: "Mission paused.",
    }),
  ];

  assert.deepEqual(
    buildMissionMessagePreview(messages).map((message) => message.id),
    ["message-2", "message-3", "message-4"],
  );

  const longMessages = Array.from({ length: 12 }).map((_, index) =>
    createMissionMessage({
      id: `message-long-${index + 1}`,
      role: "agent",
      kind: "report",
      taskId: `task-${index + 1}`,
      text: `Report ${index + 1}`,
      timestamp: `2026-03-11T10:${String(index).padStart(2, "0")}:00.000Z`,
    })
  );
  assert.equal(buildMissionMessagePreview(longMessages).length, 10);
  assert.equal(buildMissionMessagePreview(longMessages)[0]?.id, "message-long-3");
}

function testBuildMissionSections(): void {
  const missions = [
    createMission({ id: "mission-1", status: "running", updatedAt: "2026-03-11T10:00:00.000Z" }),
    createMission({ id: "mission-2", status: "queued", updatedAt: "2026-03-11T11:00:00.000Z" }),
    createMission({ id: "mission-3", status: "waiting_input" }),
    createMission({ id: "mission-4", status: "paused" }),
    createMission({ id: "mission-5", status: "completed" }),
  ];

  const sections = buildMissionSections(missions);
  assert.equal(sections[0]?.key, "running");
  assert.equal(sections[0]?.title, "Running (2)");
  assert.deepEqual(sections[0]?.missions.map((mission) => mission.id), ["mission-1", "mission-2"]);
  assert.equal(sections[1]?.key, "waiting_input");
  assert.equal(sections[1]?.title, "Waiting Input (1)");
}

function testBuildMissionCardState(): void {
  const card = buildMissionCardState(
    createMission({
      id: "mission-9",
      status: "running",
      pendingOperatorNote: "Follow up",
      lastProgressAt: "2026-03-11T09:40:00.000Z",
    }),
    Date.parse("2026-03-11T10:20:00.000Z"),
  );

  assert.equal(card.id, "mission-9");
  assert.equal(card.status, "running");
  assert.equal(card.statusText, "running");
  assert.equal(card.statusTone, "running");
  assert.equal(card.runtimeText, "model gpt-5-codex (codex-subscription) · Task: none · Session: none");
  assert.equal(card.pendingNoteText, "Message for next task queued.");
  assert.equal(card.progressText, "Last progress 40m ago");
  assert.equal(card.healthTone, "stalled");
  assert.match(card.healthHintText ?? "", /Stalled hint/);

  const pausePending = buildMissionCardState(
    createMission({
      id: "mission-10",
      status: "running",
      currentTaskId: "task-12",
      pauseRequestedAt: "2026-03-11T10:15:00.000Z",
    }),
    Date.parse("2026-03-11T10:20:00.000Z"),
  );
  assert.equal(pausePending.statusText, "running/pause-after-task");
  assert.equal(
    pausePending.progressText,
    "Pause after task requested: waiting for the current task to finish.",
  );
  assert.match(pausePending.healthHintText ?? "", /pause after next task requested/i);
}

function testQueuedGuardrailHints(): void {
  const queuedByGuardrail = buildMissionCardState(
    createMission({
      status: "queued",
      latestSummary: "Mission queued: waiting for rate-limit recovery (5h 12% < 20%).",
      lastError: "Start blocked by rate-limit guardrail: 5h remaining 12% is below 20%.",
    }),
  );
  assert.equal(queuedByGuardrail.statusText, "queued/guardrail");
  assert.equal(queuedByGuardrail.statusTone, "guardrail");
  assert.equal(queuedByGuardrail.progressText, "Queued: waiting for subscription budget recovery.");
  assert.equal(queuedByGuardrail.healthTone, "warning");
  assert.match(queuedByGuardrail.healthHintText ?? "", /Open Settings -> Subscription Rate Limits/);
}

function testFilterMissionsForList(): void {
  const missions = [
    createMission({ id: "mission-1", status: "running", title: "Backend stability" }),
    createMission({ id: "mission-2", status: "queued", title: "Queue follow-through" }),
    createMission({ id: "mission-3", status: "waiting_input", title: "Need operator decision" }),
    createMission({ id: "mission-4", status: "failed", title: "Patch apply failure" }),
  ];

  assert.deepEqual(
    filterMissionsForList(missions, "", "active").map((mission) => mission.id),
    ["mission-1", "mission-2"],
  );
  assert.deepEqual(
    filterMissionsForList(missions, "queue", "all").map((mission) => mission.id),
    ["mission-2"],
  );
  assert.deepEqual(
    filterMissionsForList(missions, "operator", "waiting").map((mission) => mission.id),
    ["mission-3"],
  );
}

function testMissionFilterResetState(): void {
  assert.equal(hasActiveMissionListFilters("", "all"), false);
  assert.equal(hasActiveMissionListFilters("queue", "all"), true);
  assert.equal(hasActiveMissionListFilters("", "failed"), true);
}

function testDescribeMissionFilterSummary(): void {
  assert.equal(
    describeMissionFilterSummary({
      totalCount: 12,
      visibleCount: 3,
      hasActiveFilters: true,
    }),
    "Showing 3 of 12 missions.",
  );
  assert.equal(
    describeMissionFilterSummary({
      totalCount: 1,
      visibleCount: 1,
      hasActiveFilters: true,
    }),
    "Showing 1 of 1 mission.",
  );
  assert.equal(
    describeMissionFilterSummary({
      totalCount: 7,
      visibleCount: 7,
      hasActiveFilters: false,
    }),
    undefined,
  );
}

function testResolveMissionListSelection(): void {
  const missions = [
    createMission({ id: "mission-1", status: "running", title: "Runtime follow-through" }),
    createMission({ id: "mission-2", status: "failed", title: "Failure follow-through" }),
  ];
  const failedOnly = filterMissionsForList(missions, "", "failed");

  const filteredSelection = resolveMissionListSelection({
    missions,
    filteredMissions: failedOnly,
    selectedMissionId: "mission-1",
  });
  assert.equal(filteredSelection.selectedMissionId, "mission-1");
  assert.equal(filteredSelection.activeMissionId, "mission-2");

  const restoredSelection = resolveMissionListSelection({
    missions,
    filteredMissions: missions,
    selectedMissionId: filteredSelection.selectedMissionId,
  });
  assert.equal(restoredSelection.selectedMissionId, "mission-1");
  assert.equal(restoredSelection.activeMissionId, "mission-1");

  const removedSelection = resolveMissionListSelection({
    missions: missions.slice(1),
    filteredMissions: failedOnly,
    selectedMissionId: "mission-1",
  });
  assert.equal(removedSelection.selectedMissionId, "mission-2");
  assert.equal(removedSelection.activeMissionId, "mission-2");
}

function testMissionFailureHints(): void {
  const environmentBlocked = buildMissionCardState(
    createMission({
      status: "waiting_input",
      latestSummary: "Runtime environment issue: Codex rejected this project directory as untrusted.",
      lastError: "Runtime precondition: Codex denied working directory trust.",
    }),
  );
  assert.match(environmentBlocked.healthHintText ?? "", /runtime environment precondition/i);
  assert.match(environmentBlocked.healthHintText ?? "", /next step:/i);
  assert.match(environmentBlocked.healthHintText ?? "", /resume\./i);

  const workflowFailed = buildMissionCardState(
    createMission({
      lastTaskId: "task-41",
      status: "failed",
      latestSummary: "Workflow failure: mission cycle failed during project execution.",
      lastError: "Unhandled project workflow exception.",
    }),
  );
  assert.match(workflowFailed.healthHintText ?? "", /workflow failure/i);
  assert.match(workflowFailed.healthHintText ?? "", /open task task-41/i);

  const blockedWaiting = buildMissionCardState(
    createMission({
      status: "waiting_input",
      latestReportStatus: "blocked",
      lastTaskId: "task-56",
      latestSummary: "Workflow blocked: waiting for dependency setup.",
    }),
  );
  assert.match(blockedWaiting.healthHintText ?? "", /project\/workflow blocked/i);
  assert.match(blockedWaiting.healthHintText ?? "", /open task task-56/i);
  assert.match(blockedWaiting.healthHintText ?? "", /then resume/i);

  const genericWaiting = buildMissionCardState(
    createMission({
      status: "waiting_input",
      latestSummary: "Mission needs operator input before continuing.",
    }),
  );
  assert.match(genericWaiting.healthHintText ?? "", /operator input required/i);
  assert.match(genericWaiting.healthHintText ?? "", /add the missing operator input, then resume\./i);
}

function testResolveMissionActionState(): void {
  const running = resolveMissionActionState(createMission({ status: "running" }));
  assert.equal(running.canPause, true);
  assert.equal(running.canResume, false);
  assert.equal(running.openSettingsForGuardrail, false);
  assert.equal(running.pauseLabel, "Pause After Task");

  const waiting = resolveMissionActionState(createMission({ status: "waiting_input" }));
  assert.equal(waiting.canPause, true);
  assert.equal(waiting.canResume, true);
  assert.equal(waiting.openSettingsForGuardrail, false);
  assert.equal(waiting.pauseLabel, "Pause");

  const failed = resolveMissionActionState(createMission({ status: "failed" }));
  assert.equal(failed.canPause, false);
  assert.equal(failed.canResume, true);
  assert.equal(failed.openSettingsForGuardrail, false);
  assert.equal(failed.pauseLabel, "Pause");

  const pausePending = resolveMissionActionState(
    createMission({
      status: "running",
      pauseRequestedAt: "2026-03-11T10:15:00.000Z",
    }),
  );
  assert.equal(pausePending.canPause, false);

  const queuedGuardrail = resolveMissionActionState(
    createMission({
      status: "queued",
      lastError: "Start blocked by rate-limit guardrail: weekly remaining 9% is below 20%.",
    }),
  );
  assert.equal(queuedGuardrail.openSettingsForGuardrail, true);

  const completed = resolveMissionActionState(createMission({ status: "completed" }));
  assert.equal(completed.canPause, false);
  assert.equal(completed.canResume, false);
  assert.equal(completed.openSettingsForGuardrail, false);
}

function createMission(overrides: Partial<Mission> = {}): Mission {
  const mission: Mission = {
    id: "mission-x",
    title: "Mission",
    goalPrompt: "Goal",
    projectPath: "/tmp/project",
    todoFilePath: "/tmp/project/docs/todo.md",
    status: "queued",
    runtime: "codex-subscription",
    model: "gpt-5-codex",
    autoApprove: true,
    runCount: 0,
    createdAt: "2026-03-11T10:00:00.000Z",
    updatedAt: "2026-03-11T10:00:00.000Z",
  };

  const writableMission = mission as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      writableMission[key] = value;
    }
  }

  return mission;
}

function createMissionMessage(overrides: Partial<MissionMessage> = {}): MissionMessage {
  return {
    id: "message-x",
    missionId: "mission-x",
    role: "overseer",
    kind: "status",
    text: "Mission status",
    timestamp: "2026-03-11T10:00:00.000Z",
    ...overrides,
  };
}
