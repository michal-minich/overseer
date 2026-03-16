import type { Mission } from "../../shared/protocol.js";

export interface BuildMissionPromptInput {
  mission: Mission;
  repairOnly?: boolean;
}

export class MissionPromptBuilder {
  build(input: BuildMissionPromptInput): string {
    if (input.repairOnly) {
      return this.buildRepairPrompt(input.mission);
    }

    const nextTaskMessage = input.mission.pendingOperatorNote?.trim();

    return [
      "You are a long-running coding mission worker managed by Overseer.",
      "At the start of this cycle, read and follow:",
      `1. ${input.mission.todoFilePath}`,
      "",
      "Mission contract:",
      "- docs/todo.md is the project-owned execution cursor; keep it current as work is completed or discovered.",
      "- Keep mission execution aligned with the operator goal prompt below.",
      "",
      "Child-agent execution expectations:",
      "- Read docs/todo.md at cycle start before making changes.",
      "- Continue implementation unless a concrete blocker requires operator input.",
      "- Ask for operator input only when truly blocked.",
      "",
      "Mission constraints:",
      "- Keep working toward the goal with safe, concrete implementation.",
      "- Keep docs/todo.md current as you complete and discover work.",
      "- Do not stop at pure analysis unless blocked.",
      "- Ask for operator input only when truly blocked.",
      "- Mission runs are auto-approved in this context.",
      "",
      `Mission ID: ${input.mission.id}`,
      `Mission Title: ${input.mission.title}`,
      `Project Path: ${input.mission.projectPath}`,
      "",
      "Operator goal:",
      input.mission.goalPrompt,
      ...(nextTaskMessage ? ["", nextTaskMessage] : []),
      "",
      "End your final output with this exact block format:",
      "<<MISSION_REPORT>>",
      "{\"status\":\"continue\",\"summary\":\"...\",\"next_step_prompt\":\"...\",\"operator_question\":\"\"}",
      "<<END_MISSION_REPORT>>",
      "",
      "Allowed status values: continue, done, needs_input, blocked.",
      "When status is needs_input or blocked, operator_question must be non-empty.",
    ].join("\n");
  }

  private buildRepairPrompt(mission: Mission): string {
    return [
      "Your previous response did not include a valid mission report block.",
      "Return a corrected final answer that ends with a valid report block only.",
      "Do not omit delimiters.",
      `Mission ID: ${mission.id}`,
      "<<MISSION_REPORT>>",
      "{\"status\":\"continue\",\"summary\":\"...\",\"next_step_prompt\":\"...\",\"operator_question\":\"\"}",
      "<<END_MISSION_REPORT>>",
    ].join("\n");
  }
}
