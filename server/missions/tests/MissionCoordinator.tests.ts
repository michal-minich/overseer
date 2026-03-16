import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Task, Worker } from "../../../shared/protocol.js";
import { MissionCoordinator } from "../MissionCoordinator.js";
import type { WorkerExecutionResult, WorkerRunOptions, WorkerRuntime } from "../../runtimes/WorkerRuntime.js";
import { EventStore } from "../../store/EventStore.js";
import { MissionMessageStore } from "../../store/MissionMessageStore.js";
import { MissionStore } from "../../store/MissionStore.js";
import { TaskStore } from "../../store/TaskStore.js";
import type { StartAllowanceResult } from "../../rate-limits/SubscriptionRateLimitService.js";

export async function testMissionCoordinator(): Promise<void> {
  await testCreateMissionBootstrapsTodoFile();
  await testMissionContinueAndDoneCycleChaining();
  await testMissionNeedsInputStopsCycle();
  await testMissionResumeFromWaitingInputContinuesExistingSession();
  await testMissionRuntimePreconditionFailureWaitsForInput();
  await testMissionWaitingInputNoteClearsErrorAndRequeues();
  await testMissionWorkflowFailureStaysFailed();
  await testMissionFailureKeepsLastSessionAndFailedTaskLink();
  await testMissionResumeFromFailedQueuesNextCycle();
  await testMissionInvalidReportTriggersSingleRepairCycle();
  await testMissionNoteQueuedWhileRunningGetsConsumedOnNextCycle();
  await testRepeatedMissionNotesMergeWithoutDuplicates();
  await testPauseMissionWaitsForRunningCycleToFinish();
  await testMissionModelUpdatePersistsForFutureTasks();
  await testDeleteMissionRemovesMissionAndMessages();
  await testDeleteMissionRejectsActiveMission();
  await testMissionResumeFromStoreQueuesRunningMission();
  await testMissionResumeFromStorePreservesPauseAfterTaskRequest();
  await testMissionRateLimitGuardrailAutoResumesWhenRecovered();
  console.log("MISSION_COORDINATOR_TESTS_OK");
}

async function testCreateMissionBootstrapsTodoFile(): Promise<void> {
  const projectDirectory = await createProjectDirectory("mission-todo-bootstrap");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Mission completed.",
      nextStepPrompt: "Done.",
      sessionId: "session-mission-todo-bootstrap",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    await rm(join(projectDirectory, "docs", "todo.md"), { force: true });

    const created = await harness.coordinator.createMission({
      prompt: "Start mission and ensure todo bootstrap.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    const todo = await readFile(join(projectDirectory, "docs", "todo.md"), "utf8");
    assert.match(todo, /# Todo/);
    assert.match(todo, /## Now/);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionContinueAndDoneCycleChaining(): Promise<void> {
  const projectDirectory = await createProjectDirectory("continue-done");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "Cycle one complete.",
      nextStepPrompt: "Continue implementation.",
      sessionId: "session-continue",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Mission completed.",
      nextStepPrompt: "No next step.",
      delayMs: 180,
      sessionId: "session-continue",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Ship mission orchestration.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => {
      const mission = harness.coordinator.mission(created.value.id);
      return mission?.runCount === 2
        && mission.status === "running"
        && !!mission.currentTaskId
        && mission.currentTaskId === mission.lastTaskId;
    });

    const runningMission = harness.coordinator.mission(created.value.id);
    assert.equal(runningMission?.currentTaskId, runningMission?.lastTaskId);
    assert.equal(runningMission?.currentSessionId, "session-continue");

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");

    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.runCount, 2);
    assert.equal(mission?.latestReportStatus, "done");
    assert.equal(mission?.currentTaskId, undefined);
    assert.ok(mission?.lastTaskId);
    assert.equal(mission?.currentSessionId, "session-continue");
    assert.equal(runtime.calls.length, 2);
    const cycleTasks = listMissionTasks(harness.taskStore.list(), mission?.id);
    assert.equal(cycleTasks.length, 2);
    assert.equal(cycleTasks[0]?.status, "completed");
    assert.equal(cycleTasks[0]?.externalSessionId, "session-continue");
    assert.equal(cycleTasks[1]?.id, mission?.lastTaskId);
    assert.equal(cycleTasks[1]?.status, "completed");
    assert.equal(cycleTasks[1]?.externalSessionId, "session-continue");
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionNeedsInputStopsCycle(): Promise<void> {
  const projectDirectory = await createProjectDirectory("needs-input");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "needs_input",
      summary: "Need decision on deployment strategy.",
      nextStepPrompt: "Wait for input.",
      operatorQuestion: "Should we target staging first?",
      sessionId: "session-needs-input",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Prepare deployment plan.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "waiting_input");
    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.latestReportStatus, "needs_input");
    assert.equal(runtime.calls.length, 1);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionResumeFromWaitingInputContinuesExistingSession(): Promise<void> {
  const projectDirectory = await createProjectDirectory("resume-waiting-input");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "needs_input",
      summary: "Need an operator decision before continuing.",
      nextStepPrompt: "Wait for the operator answer, then continue implementation.",
      operatorQuestion: "Should the mission keep the current persistence format?",
      sessionId: "session-resume-waiting",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Operator decision applied.",
      nextStepPrompt: "Done.",
      sessionId: "session-resume-waiting",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Resume mission after operator answer.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "waiting_input");

    const waitingMission = harness.coordinator.mission(created.value.id);
    assert.equal(waitingMission?.currentTaskId, undefined);
    assert.ok(waitingMission?.lastTaskId);
    assert.equal(waitingMission?.currentSessionId, "session-resume-waiting");
    assert.equal(waitingMission?.lastOperatorQuestion, "Should the mission keep the current persistence format?");

    const resumeResult = harness.coordinator.resumeMission(created.value.id);
    assert.equal(resumeResult.ok, true);
    if (!resumeResult.ok) {
      return;
    }

    assert.equal(resumeResult.value.status, "queued");
    assert.equal(resumeResult.value.currentTaskId, undefined);
    assert.equal(resumeResult.value.lastTaskId, waitingMission?.lastTaskId);
    assert.equal(resumeResult.value.currentSessionId, "session-resume-waiting");
    assert.equal(resumeResult.value.lastError, undefined);
    assert.equal(resumeResult.value.lastOperatorQuestion, undefined);

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");

    const completedMission = harness.coordinator.mission(created.value.id);
    assert.equal(completedMission?.runCount, 2);
    assert.equal(completedMission?.currentTaskId, undefined);
    assert.ok(completedMission?.lastTaskId);
    assert.notEqual(completedMission?.lastTaskId, waitingMission?.lastTaskId);
    assert.equal(completedMission?.currentSessionId, "session-resume-waiting");
    assert.equal(completedMission?.lastOperatorQuestion, undefined);
    assert.equal(runtime.calls.length, 2);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionRuntimePreconditionFailureWaitsForInput(): Promise<void> {
  const projectDirectory = await createProjectDirectory("runtime-precondition");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Unused on runtime failure.",
      nextStepPrompt: "Unused on runtime failure.",
      sessionId: "session-runtime-precondition",
      runtimeError:
        "Codex Exec exited with code 1: Working directory '/tmp/project' is not trusted. Use --skip-git-repo-check to continue.",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Run mission in arbitrary folder.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "waiting_input");

    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.status, "waiting_input");
    assert.match(mission?.latestSummary ?? "", /^Runtime environment issue:/);
    assert.match(mission?.lastError ?? "", /^Runtime precondition:/);
    assert.match(mission?.lastOperatorQuestion ?? "", /skip-git-repo-check/i);
    assert.equal(runtime.calls.length, 1);

    const failedTask = mission?.lastTaskId ? harness.taskStore.get(mission.lastTaskId) : undefined;
    assert.equal(failedTask?.status, "failed");
    assert.match(failedTask?.error ?? "", /^Runtime precondition:/);

    const messages = harness.coordinator.listMissionMessages(created.value.id);
    const latestMessage = messages[messages.length - 1];
    assert.equal(latestMessage?.kind, "error");
    assert.match(latestMessage?.text ?? "", /runtime environment precondition/i);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionWaitingInputNoteClearsErrorAndRequeues(): Promise<void> {
  const projectDirectory = await createProjectDirectory("waiting-input-note-requeue");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Unused on runtime failure.",
      nextStepPrompt: "Unused on runtime failure.",
      sessionId: "session-runtime-retry",
      runtimeError:
        "Codex Exec exited with code 1: Working directory '/tmp/project' is not trusted. Use --skip-git-repo-check to continue.",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Mission completed after operator fixed the runtime precondition.",
      nextStepPrompt: "Done.",
      sessionId: "session-runtime-retry",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Recover from runtime precondition failure.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "waiting_input");

    const waitingMission = harness.coordinator.mission(created.value.id);
    assert.match(waitingMission?.lastError ?? "", /^Runtime precondition:/);
    assert.match(waitingMission?.lastOperatorQuestion ?? "", /skip-git-repo-check/i);

    const noteResult = harness.coordinator.postMissionMessage(
      created.value.id,
      "I trusted the repository locally. Retry the mission cycle now.",
    );
    assert.equal(noteResult.ok, true);
    if (!noteResult.ok) {
      return;
    }

    assert.equal(noteResult.value.mission.status, "queued");
    assert.equal(noteResult.value.mission.lastError, undefined);
    assert.equal(noteResult.value.mission.lastOperatorQuestion, undefined);
    assert.match(noteResult.value.mission.pendingOperatorNote ?? "", /trusted the repository locally/i);

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");

    const completedMission = harness.coordinator.mission(created.value.id);
    assert.equal(completedMission?.currentTaskId, undefined);
    assert.equal(completedMission?.currentSessionId, "session-runtime-retry");
    assert.equal(runtime.calls.length, 2);
    assert.match(runtime.calls[1]?.taskPrompt ?? "", /Operator goal:\n[\s\S]*\n\nI trusted the repository locally/i);
    assert.match(runtime.calls[1]?.taskPrompt ?? "", /trusted the repository locally/i);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionWorkflowFailureStaysFailed(): Promise<void> {
  const projectDirectory = await createProjectDirectory("runtime-workflow-failure");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Unused on runtime failure.",
      nextStepPrompt: "Unused on runtime failure.",
      sessionId: "session-runtime-workflow-failure",
      runtimeError: "Unhandled project workflow exception while applying patch.",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Run mission workflow that fails.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "failed");

    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.status, "failed");
    assert.match(mission?.latestSummary ?? "", /^Workflow failure:/);
    assert.equal(mission?.lastError, "Unhandled project workflow exception while applying patch.");
    assert.equal(mission?.lastOperatorQuestion, undefined);
    assert.equal(runtime.calls.length, 1);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionFailureKeepsLastSessionAndFailedTaskLink(): Promise<void> {
  const projectDirectory = await createProjectDirectory("failure-task-session-link");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "Initial cycle completed and opened a reusable session.",
      nextStepPrompt: "Continue implementation.",
      sessionId: "session-failure-link",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Unused after workflow failure.",
      nextStepPrompt: "Unused after workflow failure.",
      sessionId: "session-failure-link",
      runtimeError: "Unhandled project workflow exception while applying patch.",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Keep mission task/session pointers aligned on workflow failure.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "failed");

    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.runCount, 2);
    assert.equal(mission?.status, "failed");
    assert.equal(mission?.currentTaskId, undefined);
    assert.ok(mission?.lastTaskId);
    assert.equal(mission?.currentSessionId, "session-failure-link");
    assert.equal(runtime.calls.length, 2);

    const cycleTasks = listMissionTasks(harness.taskStore.list(), created.value.id);
    assert.equal(cycleTasks.length, 2);
    assert.equal(cycleTasks[0]?.status, "completed");
    assert.equal(cycleTasks[0]?.externalSessionId, "session-failure-link");
    assert.equal(cycleTasks[1]?.id, mission?.lastTaskId);
    assert.equal(cycleTasks[1]?.status, "failed");
    assert.equal(cycleTasks[1]?.externalSessionId, "session-failure-link");
    assert.match(cycleTasks[1]?.error ?? "", /Unhandled project workflow exception/i);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionResumeFromFailedQueuesNextCycle(): Promise<void> {
  const projectDirectory = await createProjectDirectory("resume-from-failed");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Unused on workflow failure.",
      nextStepPrompt: "Unused on workflow failure.",
      sessionId: "session-failed-resume",
      runtimeError: "Unhandled project workflow exception while applying patch.",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Mission completed after retry cycle.",
      nextStepPrompt: "Done.",
      sessionId: "session-failed-resume",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Resume mission from failed status.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "failed");
    const failedMission = harness.coordinator.mission(created.value.id);
    assert.equal(failedMission?.status, "failed");
    assert.ok(failedMission?.lastTaskId);
    assert.equal(failedMission?.currentTaskId, undefined);
    assert.equal(runtime.calls.length, 1);

    const resumeResult = harness.coordinator.resumeMission(created.value.id);
    assert.equal(resumeResult.ok, true);
    if (!resumeResult.ok) {
      return;
    }

    assert.equal(resumeResult.value.status, "queued");
    assert.equal(resumeResult.value.lastError, undefined);
    assert.equal(resumeResult.value.currentTaskId, undefined);
    assert.equal(resumeResult.value.lastTaskId, failedMission?.lastTaskId);
    assert.equal(resumeResult.value.currentSessionId, failedMission?.currentSessionId);

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");
    const completedMission = harness.coordinator.mission(created.value.id);
    assert.equal(completedMission?.runCount, 2);
    assert.equal(completedMission?.currentSessionId, "session-failed-resume");
    assert.equal(runtime.calls.length, 2);

    const cycleTasks = listMissionTasks(harness.taskStore.list(), created.value.id);
    assert.equal(cycleTasks.length, 2);
    assert.equal(cycleTasks[0]?.status, "failed");
    assert.equal(cycleTasks[1]?.status, "completed");
    assert.notEqual(cycleTasks[1]?.id, failedMission?.lastTaskId);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionInvalidReportTriggersSingleRepairCycle(): Promise<void> {
  const projectDirectory = await createProjectDirectory("invalid-report-repair");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "Cycle finished but omitted the structured mission report.",
      nextStepPrompt: "Unused because the report is invalid.",
      sessionId: "session-repair",
      rawOutput: "Cycle output without any mission report block.\n",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Repair cycle returned a valid mission report.",
      nextStepPrompt: "Done.",
      sessionId: "session-repair",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Repair invalid mission reports automatically.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");

    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.runCount, 2);
    assert.equal(mission?.currentTaskId, undefined);
    assert.equal(mission?.currentSessionId, "session-repair");
    assert.equal(mission?.lastError, undefined);
    assert.ok(mission?.lastTaskId);
    assert.equal(runtime.calls.length, 2);
    assert.match(runtime.calls[1]?.taskPrompt ?? "", /did not include a valid mission report block/i);

    const cycleTasks = harness.taskStore
      .list()
      .filter((task) => task.missionId === created.value.id)
      .sort((left, right) => {
        const createdAtComparison = left.createdAt.localeCompare(right.createdAt);
        if (createdAtComparison !== 0) {
          return createdAtComparison;
        }

        return left.id.localeCompare(right.id);
      });
    assert.equal(cycleTasks.length, 2);
    assert.equal(cycleTasks[0]?.status, "completed");
    assert.equal(cycleTasks[0]?.summary, "Cycle finished but omitted the structured mission report.");
    assert.equal(cycleTasks[1]?.id, mission?.lastTaskId);
    assert.equal(cycleTasks[1]?.status, "completed");

    const parseFailureMessage = harness.coordinator
      .listMissionMessages(created.value.id)
      .find((message) => /Mission report parse failed/i.test(message.text));
    assert.ok(parseFailureMessage, "invalid report should emit a parse failure mission message");
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionNoteQueuedWhileRunningGetsConsumedOnNextCycle(): Promise<void> {
  const projectDirectory = await createProjectDirectory("note-next-cycle");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "First cycle complete.",
      nextStepPrompt: "Continue.",
      delayMs: 140,
      sessionId: "session-note",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Second cycle complete.",
      nextStepPrompt: "Done.",
      sessionId: "session-note",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Refactor mission flow.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "running");
    const messageResult = harness.coordinator.postMissionMessage(
      created.value.id,
      "Prioritize test coverage.",
    );
    assert.equal(messageResult.ok, true);

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");
    assert.equal(runtime.calls.length, 2);
    assert.match(runtime.calls[1]?.taskPrompt ?? "", /Operator goal:\n[\s\S]*\n\nPrioritize test coverage/i);
    assert.match(runtime.calls[1]?.taskPrompt ?? "", /Prioritize test coverage/i);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testRepeatedMissionNotesMergeWithoutDuplicates(): Promise<void> {
  const projectDirectory = await createProjectDirectory("repeat-note-merge");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "First cycle complete.",
      nextStepPrompt: "Continue.",
      delayMs: 140,
      sessionId: "session-repeat-note",
    }),
    buildRuntimeResult({
      status: "done",
      summary: "Second cycle complete.",
      nextStepPrompt: "Done.",
      sessionId: "session-repeat-note",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Tighten mission note merging.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "running");

    const firstNote = harness.coordinator.postMissionMessage(created.value.id, "Prioritize test coverage.");
    assert.equal(firstNote.ok, true);

    const repeatedNote = harness.coordinator.postMissionMessage(created.value.id, "Prioritize test coverage.");
    assert.equal(repeatedNote.ok, true);

    const distinctNote = harness.coordinator.postMissionMessage(created.value.id, "Keep docs aligned with shipped behavior.");
    assert.equal(distinctNote.ok, true);
    if (!distinctNote.ok) {
      return;
    }

    assert.equal(
      distinctNote.value.mission.pendingOperatorNote,
      "Prioritize test coverage.\n\nKeep docs aligned with shipped behavior.",
    );

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");
    assert.equal(runtime.calls.length, 2);
    assert.equal(countOccurrences(runtime.calls[1]?.taskPrompt ?? "", "Prioritize test coverage."), 1);
    assert.equal(
      countOccurrences(runtime.calls[1]?.taskPrompt ?? "", "Keep docs aligned with shipped behavior."),
      1,
    );
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionModelUpdatePersistsForFutureTasks(): Promise<void> {
  const projectDirectory = await createProjectDirectory("model-update");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Cycle completed before model update.",
      nextStepPrompt: "Done.",
      sessionId: "session-model-update",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Update mission model.",
      projectPath: projectDirectory,
      runtime: "codex-subscription",
      model: "gpt-5-codex",
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");

    const updateResult = harness.coordinator.updateMissionModel(
      created.value.id,
      "agents-api",
      "gpt-5.4",
      "medium",
    );
    assert.equal(updateResult.ok, true);
    if (!updateResult.ok) {
      return;
    }

    assert.equal(updateResult.value.mission.runtime, "agents-api");
    assert.equal(updateResult.value.mission.model, "gpt-5.4");
    assert.equal(updateResult.value.mission.reasoningEffort, "medium");

    const messages = harness.coordinator.listMissionMessages(created.value.id);
    const latestMessage = messages[messages.length - 1];
    assert.equal(latestMessage?.kind, "status");
    assert.match(
      latestMessage?.text ?? "",
      /Future mission-cycle tasks will use gpt-5.4 \(agents-api\) at medium reasoning\./,
    );
    assert.equal(runtime.calls.length, 1);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testDeleteMissionRemovesMissionAndMessages(): Promise<void> {
  const projectDirectory = await createProjectDirectory("delete-mission");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Mission completed.",
      nextStepPrompt: "Done.",
      sessionId: "session-delete",
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Delete me after completion.",
      projectPath: projectDirectory,
      runtime: "codex-subscription",
      model: "gpt-5-codex",
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");
    assert.ok(harness.coordinator.listMissionMessages(created.value.id).length > 0);

    const deleted = harness.coordinator.deleteMission(created.value.id);
    assert.equal(deleted.ok, true);
    if (!deleted.ok) {
      return;
    }

    assert.equal(deleted.value.missionId, created.value.id);
    assert.equal(harness.coordinator.mission(created.value.id), undefined);
    assert.equal(harness.coordinator.listMissionMessages(created.value.id).length, 0);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testDeleteMissionRejectsActiveMission(): Promise<void> {
  const projectDirectory = await createProjectDirectory("delete-mission-active");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "Cycle still in progress.",
      nextStepPrompt: "Continue.",
      sessionId: "session-delete-active",
      delayMs: 300,
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Stay active while delete is attempted.",
      projectPath: projectDirectory,
      runtime: "codex-subscription",
      model: "gpt-5-codex",
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "running");
    const deleted = harness.coordinator.deleteMission(created.value.id);
    assert.equal(deleted.ok, false);
    if (!deleted.ok) {
      assert.equal(deleted.statusCode, 409);
      assert.match(deleted.message, /Mission is active/i);
    }

  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testPauseMissionWaitsForRunningCycleToFinish(): Promise<void> {
  const projectDirectory = await createProjectDirectory("pause-cancel");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "continue",
      summary: "First cycle completes and leaves a reusable session.",
      nextStepPrompt: "Continue.",
      sessionId: "session-pause",
    }),
    buildRuntimeResult({
      status: "continue",
      summary: "Cycle finished before pause took effect.",
      nextStepPrompt: "Continue.",
      sessionId: "session-pause",
      holdUntilReleased: true,
    }),
  ]);
  const harness = createMissionHarness(runtime);

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Pause and cancel cycle.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => {
      const mission = harness.coordinator.mission(created.value.id);
      return mission?.runCount === 2 && mission.status === "running" && !!mission.currentTaskId;
    });

    const beforePause = harness.coordinator.mission(created.value.id);
    assert.ok(beforePause?.currentTaskId);
    assert.equal(beforePause?.lastTaskId, beforePause?.currentTaskId);
    assert.equal(beforePause?.currentSessionId, "session-pause");

    const pauseResult = harness.coordinator.pauseMission(created.value.id);
    assert.equal(pauseResult.ok, true);
    assert.equal(pauseResult.value.status, "running");
    assert.ok(pauseResult.value.pauseRequestedAt);
    assert.equal(pauseResult.value.currentTaskId, beforePause?.currentTaskId);

    const runningMission = harness.coordinator.mission(created.value.id);
    assert.equal(runningMission?.status, "running");
    assert.ok(runningMission?.pauseRequestedAt);
    assert.equal(runningMission?.currentTaskId, beforePause?.currentTaskId);

    runtime.releaseNextHeldTask();

    await waitFor(() => {
      const mission = harness.coordinator.mission(created.value.id);
      return mission?.status === "paused" && !mission.currentTaskId;
    });

    const mission = harness.coordinator.mission(created.value.id);
    assert.equal(mission?.latestSummary, "Cycle finished before pause took effect.");
    assert.equal(mission?.lastTaskId, beforePause?.currentTaskId);
    assert.equal(mission?.currentSessionId, "session-pause");
    assert.equal(mission?.lastError, undefined);
    assert.equal(mission?.latestReportStatus, "continue");
    assert.equal(mission?.pauseRequestedAt, undefined);
    assert.equal(runtime.calls.length, 2);

    const completedTask = beforePause?.currentTaskId ? harness.taskStore.get(beforePause.currentTaskId) : undefined;
    assert.equal(completedTask?.status, "completed");
    assert.equal(completedTask?.externalSessionId, "session-pause");
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionResumeFromStoreQueuesRunningMission(): Promise<void> {
  const projectDirectory = await createProjectDirectory("resume-running");
  const missionStore = new MissionStore();
  const mission = missionStore.create({
    title: "Resume mission",
    goalPrompt: "Continue after restart.",
    projectPath: projectDirectory,
    todoFilePath: join(projectDirectory, "docs", "todo.md"),
    status: "running",
  });
  missionStore.update(mission.id, {
    status: "running",
  });

  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Resumed cycle done.",
      nextStepPrompt: "Done.",
      sessionId: "session-resume",
    }),
  ]);
  const harness = createMissionHarness(runtime, missionStore);

  try {
    await harness.coordinator.resumeFromStore();
    await waitFor(() => harness.coordinator.mission(mission.id)?.status === "completed");
    assert.equal(runtime.calls.length, 1);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionResumeFromStorePreservesPauseAfterTaskRequest(): Promise<void> {
  const projectDirectory = await createProjectDirectory("resume-pause-after-task");
  const missionStore = new MissionStore();
  const mission = missionStore.create({
    title: "Pause requested mission",
    goalPrompt: "Stop after current task.",
    projectPath: projectDirectory,
    todoFilePath: join(projectDirectory, "docs", "todo.md"),
    status: "running",
  });
  missionStore.update(mission.id, {
    status: "running",
    currentTaskId: "task-running",
    lastTaskId: "task-running",
    pauseRequestedAt: "2026-03-12T09:00:00.000Z",
  });

  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Should not run.",
      nextStepPrompt: "Done.",
      sessionId: "session-unused",
    }),
  ]);
  const harness = createMissionHarness(runtime, missionStore);

  try {
    await harness.coordinator.resumeFromStore();
    const pausedMission = harness.coordinator.mission(mission.id);
    assert.equal(pausedMission?.status, "paused");
    assert.equal(pausedMission?.currentTaskId, undefined);
    assert.equal(pausedMission?.lastTaskId, "task-running");
    assert.equal(pausedMission?.pauseRequestedAt, undefined);
    assert.match(pausedMission?.latestSummary ?? "", /pause after next task was pending/i);
    assert.equal(runtime.calls.length, 0);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

async function testMissionRateLimitGuardrailAutoResumesWhenRecovered(): Promise<void> {
  const projectDirectory = await createProjectDirectory("rate-limit-recovery");
  const runtime = new QueueMissionRuntime([
    buildRuntimeResult({
      status: "done",
      summary: "Cycle complete after guardrail recovery.",
      nextStepPrompt: "Done.",
      sessionId: "session-rate-limit",
    }),
  ]);

  let blocked = true;
  const harness = createMissionHarness(runtime, new MissionStore(), {
    blockedCycleRetryDelayMs: 20,
    resolveCycleStartAllowance: async () => buildStartAllowanceResult(blocked),
  });

  try {
    const created = await harness.coordinator.createMission({
      prompt: "Run only when guardrail allows.",
      projectPath: projectDirectory,
    });
    assert.equal(created.ok, true);
    if (!created.ok) {
      return;
    }

    await waitFor(() => {
      const mission = harness.coordinator.mission(created.value.id);
      return mission?.status === "queued" && !!mission.lastError;
    });
    assert.equal(runtime.calls.length, 0);
    const queuedMission = harness.coordinator.mission(created.value.id);
    assert.equal(
      queuedMission?.latestSummary,
      "Mission queued: waiting for rate-limit recovery (5h 12% < 20%).",
    );
    assert.match(queuedMission?.lastError ?? "", /Start blocked by rate-limit guardrail/i);

    const queuedStatusMessage = harness.coordinator
      .listMissionMessages(created.value.id)
      .find((message) => /start paused by rate-limit guardrail/i.test(message.text));
    assert.ok(queuedStatusMessage, "guardrail block should emit queued status message");

    blocked = false;
    await waitFor(() => harness.coordinator.mission(created.value.id)?.status === "completed");
    assert.equal(runtime.calls.length, 1);
  } finally {
    await removeProjectDirectory(projectDirectory);
  }
}

function createMissionHarness(
  runtime: WorkerRuntime,
  missionStore = new MissionStore(),
  options: {
    blockedCycleRetryDelayMs?: number;
    resolveCycleStartAllowance?: () => Promise<StartAllowanceResult>;
  } = {},
) {
  const taskStore = new TaskStore();
  const eventStore = new EventStore();
  const missionMessageStore = new MissionMessageStore();
  const missionUpdates: string[] = [];
  const missionMessages: string[] = [];

  const coordinator = new MissionCoordinator(
    missionStore,
    missionMessageStore,
    taskStore,
    eventStore,
    runtime,
    {
      onMissionUpdated(mission) {
        missionUpdates.push(mission.id);
      },
      onMissionMessage(message) {
        missionMessages.push(message.id);
      },
      onTaskUpdated() {
        // no-op for test
      },
      onTaskEvent() {
        // no-op for test
      },
    },
    options,
  );

  return {
    coordinator,
    taskStore,
    eventStore,
    missionUpdates,
    missionMessages,
  };
}

function buildStartAllowanceResult(blocked: boolean): StartAllowanceResult {
  if (!blocked) {
    return {
      allowed: true,
      rateLimits: {
        settings: {
          fiveHourStopPercent: 20,
          weeklyStopPercent: 20,
        },
        status: {
          blocked: false,
          blockedWindows: [],
        },
        available: true,
        message: "ok",
      },
    };
  }

  return {
    allowed: false,
    reason: "Start blocked by rate-limit guardrail: 5h remaining 12% is below 20%.",
    rateLimits: {
      settings: {
        fiveHourStopPercent: 20,
        weeklyStopPercent: 20,
      },
      status: {
        blocked: true,
        blockedWindows: ["fiveHour"],
        reason: "Start blocked by rate-limit guardrail: 5h remaining 12% is below 20%.",
      },
      available: true,
      message: "ok",
    },
  };
}

class QueueMissionRuntime implements WorkerRuntime {
  readonly calls: Array<{
    taskId: string;
    taskPrompt: string;
  }> = [];
  private readonly heldTaskResolvers: Array<() => void> = [];

  constructor(
    private readonly queue: RuntimeQueueItem[],
  ) {}

  releaseNextHeldTask(): void {
    const release = this.heldTaskResolvers.shift();
    if (!release) {
      throw new Error("No held mission task is waiting for release.");
    }

    release();
  }

  async runTask(task: Task, _worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    const next = this.queue.shift();
    if (!next) {
      throw new Error("No queued runtime result.");
    }

    this.calls.push({
      taskId: task.id,
      taskPrompt: task.prompt,
    });
    options?.onProgress?.({
      type: "message",
      summary: "Mission runtime progress event.",
    });

    if (next.holdUntilReleased) {
      await new Promise<void>((resolve) => {
        this.heldTaskResolvers.push(resolve);
      });
    }

    if (next.delayMs && next.delayMs > 0) {
      await sleep(next.delayMs);
    }

    if (next.runtimeError) {
      throw new Error(next.runtimeError);
    }

    const result: WorkerExecutionResult = {
      summary: next.summary,
      output: buildMissionOutput(next),
      externalSessionId: next.sessionId,
    };
    if (task.externalSessionCwd) {
      result.externalSessionCwd = task.externalSessionCwd;
    }

    return result;
  }
}

interface RuntimeQueueItem {
  status: "continue" | "done" | "needs_input" | "blocked";
  summary: string;
  nextStepPrompt: string;
  operatorQuestion?: string;
  rawOutput?: string;
  delayMs?: number;
  holdUntilReleased?: boolean;
  sessionId: string;
  runtimeError?: string;
}

function buildRuntimeResult(input: RuntimeQueueItem): RuntimeQueueItem {
  return input;
}

function buildMissionOutput(input: RuntimeQueueItem): string {
  if (input.rawOutput !== undefined) {
    return input.rawOutput;
  }

  return [
    "Cycle output.",
    "",
    "<<MISSION_REPORT>>",
    JSON.stringify({
      status: input.status,
      summary: input.summary,
      next_step_prompt: input.nextStepPrompt,
      operator_question: input.operatorQuestion ?? "",
    }),
    "<<END_MISSION_REPORT>>",
  ].join("\n");
}

function countOccurrences(text: string, needle: string): number {
  if (!needle) {
    return 0;
  }

  return text.split(needle).length - 1;
}

function listMissionTasks(tasks: Task[], missionId: string | undefined): Task[] {
  return tasks
    .filter((task) => task.missionId === missionId)
    .sort((left, right) => left.id.localeCompare(right.id));
}

async function createProjectDirectory(suffix: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), `overseer-mission-test-${suffix}-`));
  await mkdir(join(root, "docs"), { recursive: true });
  return root;
}

async function removeProjectDirectory(projectDirectory: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await rm(projectDirectory, { recursive: true, force: true });
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOTEMPTY" && code !== "EBUSY") {
        throw error;
      }

      await sleep(40);
    }
  }
}

async function waitFor(predicate: () => boolean, timeoutMs = 4_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }

    await sleep(25);
  }

  throw new Error("Timed out waiting for condition.");
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
