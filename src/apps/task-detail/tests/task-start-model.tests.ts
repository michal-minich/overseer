import assert from "node:assert/strict";
import { buildTaskStartDialogState, resolveTaskStartDraft } from "../task-start-model.js";

export function testTaskStartModel(): void {
  const missingPrompt = resolveTaskStartDraft("", "alpha", "gpt-5-codex", "high");
  assert.equal(missingPrompt.ok, false);
  if (!missingPrompt.ok) {
    assert.equal(missingPrompt.focusTarget, "prompt");
  }

  const missingProject = resolveTaskStartDraft("Ship it.", "", "gpt-5-codex", "high");
  assert.equal(missingProject.ok, false);
  if (!missingProject.ok) {
    assert.equal(missingProject.focusTarget, "project");
  }

  const missingModel = resolveTaskStartDraft("Ship it.", "alpha", "", "high");
  assert.equal(missingModel.ok, false);
  if (!missingModel.ok) {
    assert.equal(missingModel.focusTarget, "model");
  }

  const resolved = resolveTaskStartDraft("  Ship it.  ", " alpha ", " gpt-5-codex ", "medium");
  assert.equal(resolved.ok, true);
  if (resolved.ok) {
    assert.equal(resolved.prompt, "Ship it.");
    assert.equal(resolved.projectName, "alpha");
    assert.equal(resolved.model, "gpt-5-codex");
    assert.equal(resolved.reasoningEffort, "medium");
  }

  const continueSession = resolveTaskStartDraft("  Follow up  ", "", " gpt-5-codex ", "high", "session-1");
  assert.equal(continueSession.ok, true);
  if (continueSession.ok) {
    assert.equal(continueSession.prompt, "Follow up");
    assert.equal(continueSession.continueSessionId, "session-1");
    assert.equal(continueSession.model, "gpt-5-codex");
    assert.equal(continueSession.reasoningEffort, "high");
    assert.equal(continueSession.projectName, undefined);
  }

  const loadingState = buildTaskStartDialogState({
    promptDraft: "Ship it.",
    selectedProjectName: "alpha",
    selectedModel: "gpt-5-codex",
    selectedReasoningEffort: "high",
    loadingProjects: true,
    loadingModels: false,
    submitting: false,
  });
  assert.equal(loadingState.submitDisabled, true);
  assert.match(loadingState.helperText, /loading known projects/i);

  const loadingModelsState = buildTaskStartDialogState({
    promptDraft: "Ship it.",
    selectedProjectName: "alpha",
    selectedModel: "",
    selectedReasoningEffort: "high",
    loadingProjects: false,
    loadingModels: true,
    submitting: false,
  });
  assert.equal(loadingModelsState.submitDisabled, true);
  assert.match(loadingModelsState.helperText, /loading available models/i);

  const readyState = buildTaskStartDialogState({
    promptDraft: "Ship it.",
    selectedProjectName: "alpha",
    selectedModel: "gpt-5-codex",
    selectedReasoningEffort: "low",
    loadingProjects: false,
    loadingModels: false,
    submitting: false,
  });
  assert.equal(readyState.submitDisabled, false);
  assert.match(readyState.helperText, /chosen model/i);

  const continueState = buildTaskStartDialogState({
    promptDraft: "Follow up",
    selectedProjectName: "",
    selectedModel: "gpt-5-codex",
    selectedReasoningEffort: "high",
    loadingProjects: false,
    loadingModels: false,
    submitting: false,
    continueSessionId: "session-1",
  });
  assert.equal(continueState.submitDisabled, false);
  assert.equal(continueState.helperText, "");
  console.log("TASK_START_MODEL_TESTS_OK");
}
