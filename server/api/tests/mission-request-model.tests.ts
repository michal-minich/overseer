import assert from "node:assert/strict";
import {
  normalizeMissionId,
  parseCreateMissionRequest,
  parseMissionMessageRequest,
  parseMissionModelRequest,
} from "../api.js";

export function testMissionRequestModel(): void {
  const create = parseCreateMissionRequest({
    prompt: " Ship feature ",
    projectPath: " /tmp/project ",
    todoFilePath: " plans/todo.md ",
    title: "  Mission A ",
    model: " gpt-5-codex ",
    reasoningEffort: "high",
  });
  assert.equal(create.ok, true);
  if (create.ok) {
    assert.equal(create.value.prompt, "Ship feature");
    assert.equal(create.value.projectPath, "/tmp/project");
    assert.equal(create.value.todoFilePath, "plans/todo.md");
    assert.equal(create.value.title, "Mission A");
    assert.equal(create.value.model, "gpt-5-codex");
    assert.equal(create.value.reasoningEffort, "high");
  }

  const createWithProjectName = parseCreateMissionRequest({
    prompt: " Ship feature ",
    projectName: " New Project ",
  });
  assert.equal(createWithProjectName.ok, true);
  if (createWithProjectName.ok) {
    assert.equal(createWithProjectName.value.projectName, "new-project");
    assert.equal(createWithProjectName.value.projectPath, undefined);
  }

  const createWithBoth = parseCreateMissionRequest({
    prompt: " Ship feature ",
    projectPath: "/tmp/project",
    projectName: "new-project",
  });
  assert.equal(createWithBoth.ok, false);
  if (!createWithBoth.ok) {
    assert.equal(createWithBoth.message, "Mission projectPath cannot be combined with projectName.");
  }

  const createWithInvalidTodoPath = parseCreateMissionRequest({
    prompt: " Ship feature ",
    projectName: "new-project",
    todoFilePath: "../todo.md",
  });
  assert.equal(createWithInvalidTodoPath.ok, false);
  if (!createWithInvalidTodoPath.ok) {
    assert.equal(createWithInvalidTodoPath.message, "Mission todoFilePath must be a relative file path inside the project.");
  }

  const message = parseMissionMessageRequest({
    text: " note ",
  });
  assert.equal(message.ok, true);

  const model = parseMissionModelRequest({
    model: "  gpt-5-codex ",
    reasoningEffort: "medium",
  });
  assert.equal(model.ok, true);
  if (model.ok) {
    assert.equal(model.value.model, "gpt-5-codex");
    assert.equal(model.value.reasoningEffort, "medium");
  }

  const missingModel = parseMissionModelRequest({
    model: "   ",
  });
  assert.equal(missingModel.ok, false);

  assert.equal(normalizeMissionId(" mission-9 "), "mission-9");
  assert.equal(normalizeMissionId("bad"), undefined);
  console.log("MISSION_REQUEST_MODEL_TESTS_OK");
}
