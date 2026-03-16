import type { MissionReportStatus } from "../../shared/protocol.js";
import type { MissionReport } from "./missions.js";

export interface MissionReportParseSuccess {
  ok: true;
  report: MissionReport;
  output: string;
}

export interface MissionReportParseFailure {
  ok: false;
  error: string;
  output: string;
}

export type MissionReportParseResult = MissionReportParseSuccess | MissionReportParseFailure;

const REPORT_START = "<<MISSION_REPORT>>";
const REPORT_END = "<<END_MISSION_REPORT>>";
const REPORT_STATUSES = new Set<MissionReportStatus>(["continue", "done", "needs_input", "blocked"]);

export class MissionReportParser {
  parse(finalOutput: string): MissionReportParseResult {
    const startIndex = finalOutput.indexOf(REPORT_START);
    if (startIndex < 0) {
      return {
        ok: false,
        error: `Missing ${REPORT_START} block.`,
        output: finalOutput.trim(),
      };
    }

    const endIndex = finalOutput.indexOf(REPORT_END, startIndex + REPORT_START.length);
    if (endIndex < 0) {
      return {
        ok: false,
        error: `Missing ${REPORT_END} block.`,
        output: finalOutput.trim(),
      };
    }

    const reportPayload = finalOutput.slice(startIndex + REPORT_START.length, endIndex).trim();
    const visibleOutput = stripReportBlock(finalOutput, startIndex, endIndex + REPORT_END.length);
    if (!reportPayload) {
      return {
        ok: false,
        error: "Mission report block is empty.",
        output: visibleOutput,
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(reportPayload);
    } catch (error) {
      return {
        ok: false,
        error: `Mission report JSON parse failed: ${error instanceof Error ? error.message : "invalid JSON"}`,
        output: visibleOutput,
      };
    }

    const normalizedReport = normalizeReport(parsed);
    if (!normalizedReport.ok) {
      return {
        ok: false,
        error: normalizedReport.error,
        output: visibleOutput,
      };
    }

    return {
      ok: true,
      report: normalizedReport.report,
      output: visibleOutput,
    };
  }
}

function normalizeReport(value: unknown): { ok: true; report: MissionReport } | { ok: false; error: string } {
  if (!value || typeof value !== "object") {
    return {
      ok: false,
      error: "Mission report must be a JSON object.",
    };
  }

  const record = value as Record<string, unknown>;
  const status = readTrimmedString(record["status"]);
  if (!status || !REPORT_STATUSES.has(status as MissionReportStatus)) {
    return {
      ok: false,
      error: "Mission report status must be one of continue, done, needs_input, blocked.",
    };
  }

  const summary = readTrimmedString(record["summary"]);
  if (!summary) {
    return {
      ok: false,
      error: "Mission report summary is required.",
    };
  }

  const nextStepPrompt = readTrimmedString(record["next_step_prompt"]) ?? "";
  const operatorQuestion = readTrimmedString(record["operator_question"]) ?? "";

  if ((status === "needs_input" || status === "blocked") && !operatorQuestion) {
    return {
      ok: false,
      error: "Mission report operator_question is required for needs_input/blocked statuses.",
    };
  }

  return {
    ok: true,
    report: {
      status: status as MissionReportStatus,
      summary,
      nextStepPrompt,
      operatorQuestion,
    },
  };
}

function stripReportBlock(output: string, startIndex: number, endExclusive: number): string {
  const left = output.slice(0, startIndex).trimEnd();
  const right = output.slice(endExclusive).trimStart();
  const joined = [left, right].filter((part) => part.length > 0).join("\n\n");
  return joined.trim();
}

function readTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
