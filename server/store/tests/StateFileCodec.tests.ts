import assert from "node:assert/strict";
import type {
  ApprovalRequest,
  Mission,
  MissionMessage,
  StateSnapshot,
  Task,
  TaskEvent,
  Worker,
} from "../../../shared/protocol.js";
import { parsePersistedState, serializePersistedState } from "../StateFileCodec.js";
import type { IdCounters } from "../IdCounters.js";

export function testStateFileCodec(): void {
  testRoundTripPreservesSnapshotAndCounters();
  testParseDefaultsMissingMissionArrays();
  testParseDropsInvalidCounters();
  console.log("STATE_FILE_CODEC_TESTS_OK");
}

function testRoundTripPreservesSnapshotAndCounters(): void {
  const snapshot = createSnapshot();
  const counters: IdCounters = {
    taskNextId: 17,
    eventNextId: 18,
    approvalNextId: 19,
    missionNextId: 20,
    missionMessageNextId: 21,
  };

  const raw = serializePersistedState(snapshot, counters);
  const parsed = parsePersistedState(raw);

  assert.deepEqual(parsed, {
    snapshot,
    counters,
  });
}

function testParseDefaultsMissingMissionArrays(): void {
  const raw = JSON.stringify({
    version: 1,
    savedAt: "2026-03-12T00:00:00.000Z",
    snapshot: {
      tasks: [],
      workers: [],
      events: [],
      approvals: [],
    },
    counters: {
      taskNextId: 2,
      eventNextId: 3,
      approvalNextId: 4,
    },
  });
  const parsed = parsePersistedState(raw);

  assert.deepEqual(parsed?.snapshot, {
    tasks: [],
    workers: [],
    events: [],
    approvals: [],
    missions: [],
    missionMessages: [],
  });
  assert.deepEqual(parsed?.counters, {
    taskNextId: 2,
    eventNextId: 3,
    approvalNextId: 4,
    missionNextId: 1,
    missionMessageNextId: 1,
  });
}

function testParseDropsInvalidCounters(): void {
  const raw = JSON.stringify({
    version: 1,
    savedAt: "2026-03-12T00:00:00.000Z",
    snapshot: {
      tasks: [],
      workers: [],
      events: [],
      approvals: [],
      missions: [],
      missionMessages: [],
    },
    counters: {
      taskNextId: 0,
      eventNextId: 2,
      approvalNextId: 3,
      missionNextId: 4,
      missionMessageNextId: 5,
    },
  });
  const parsed = parsePersistedState(raw);

  assert.deepEqual(parsed?.snapshot, {
    tasks: [],
    workers: [],
    events: [],
    approvals: [],
    missions: [],
    missionMessages: [],
  });
  assert.equal(parsed?.counters, undefined);
}

function createSnapshot(): StateSnapshot {
  const task: Task = {
    id: "task-16",
    title: "Track rate-limit state",
    prompt: "Add state round-trip tests",
    status: "failed",
    runtime: "codex-subscription",
    model: "gpt-5-codex",
    reasoningEffort: "high",
    missionId: "mission-3",
    autoApprove: true,
    taskKind: "mission-cycle",
    source: "overseer",
    externalSessionId: "session-123",
    externalSessionCwd: "/tmp/project",
    blockedByApprovalId: "approval-2",
    assignedWorkerId: "worker-2",
    summary: "Failed waiting for auth.",
    output: "stderr: auth required",
    error: "auth missing",
    usageInputTokens: 11,
    usageCachedInputTokens: 2,
    usageOutputTokens: 3,
    usageTotalTokens: 16,
    usageMaxContextTokens: 200_000,
    createdAt: "2026-03-12T10:00:00.000Z",
    updatedAt: "2026-03-12T10:02:00.000Z",
  };
  const worker: Worker = {
    id: "worker-2",
    type: "coder",
    runtime: "codex-subscription",
    status: "busy",
    currentTaskId: "task-16",
    updatedAt: "2026-03-12T10:02:00.000Z",
  };
  const event: TaskEvent = {
    id: "event-9",
    taskId: "task-16",
    timestamp: "2026-03-12T10:01:00.000Z",
    type: "task.failed",
    summary: "Task failed due to auth",
    payload: { code: "auth_required" },
  };
  const approval: ApprovalRequest = {
    id: "approval-2",
    taskId: "task-16",
    reason: "Needs elevated permission",
    status: "denied",
    createdAt: "2026-03-12T10:00:10.000Z",
    resolvedAt: "2026-03-12T10:00:40.000Z",
  };
  const mission: Mission = {
    id: "mission-3",
    title: "Ship v1",
    goalPrompt: "Finish release verification",
    projectPath: "/Users/mm/Documents/2026/overseer",
    todoFilePath: "/Users/mm/Documents/2026/overseer/docs/todo.md",
    status: "waiting_input",
    runtime: "codex-subscription",
    model: "gpt-5-codex",
    reasoningEffort: "medium",
    autoApprove: true,
    currentSessionId: "session-123",
    currentTaskId: "task-16",
    lastTaskId: "task-15",
    pendingOperatorNote: "Need network-enabled host",
    pauseRequestedAt: "2026-03-12T10:03:00.000Z",
    latestSummary: "Blocked by sandbox",
    latestReportStatus: "blocked",
    nextStepPrompt: "Run strict matrix on host machine",
    lastOperatorQuestion: "Can you run this on host?",
    lastRunStartedAt: "2026-03-12T10:00:00.000Z",
    lastRunFinishedAt: "2026-03-12T10:02:00.000Z",
    lastProgressAt: "2026-03-12T10:02:00.000Z",
    lastError: "Network unavailable",
    runCount: 8,
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-12T10:03:00.000Z",
  };
  const message: MissionMessage = {
    id: "mission-message-4",
    missionId: "mission-3",
    timestamp: "2026-03-12T10:02:30.000Z",
    role: "agent",
    kind: "report",
    text: "Blocked by network policy.",
    taskId: "task-16",
  };

  return {
    tasks: [task],
    workers: [worker],
    events: [event],
    approvals: [approval],
    missions: [mission],
    missionMessages: [message],
  };
}
