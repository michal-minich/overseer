import { H } from "../../helpers/h";
import type { ArtifactSummary, TaskTextBlockState } from "./task-detail-text";

export function renderTaskTextBlock(
  element: HTMLElement,
  baseClassName: string,
  state: TaskTextBlockState | undefined,
  visibleLines: readonly string[] | undefined = state?.lines,
): void {
  if (!state) {
    element.className = `${baseClassName} task-text-block`;
    H.clear(element);
    return;
  }

  const rows = (visibleLines ?? state.lines).map((line, index) => {
    const renderedLine = line.length > 0 ? line : " ";
    const lineClassName = resolveTaskTextLineClass(state, line);
    const row = H.create("span")
      .class("task-text-block__line", lineClassName)
      .append(
        shouldShowTaskTextLineNumbers(state)
          ? H.span().class("task-text-block__line-number").text(String(index + 1)).el()
          : undefined,
        H.span().class("task-text-block__line-content").text(renderedLine).el(),
      );

    if (shouldUseStructuredTaskTextLineLayout(state)) {
      row.class("task-text-block__line--structured");
    }

    return row.el();
  });

  element.className = `${baseClassName} task-text-block task-text-block--${state.kind}`;
  H.clear(element, rows);
}

export function formatArtifactKindLabel(
  artifact: ArtifactSummary,
  previewState: TaskTextBlockState | undefined,
): string {
  const rawLabel = previewState?.kind !== "text"
    ? previewState?.kind ?? artifact.kind
    : artifact.kind;

  const normalized = rawLabel.includes("/") ? rawLabel.split("/").at(-1) ?? rawLabel : rawLabel;
  return normalized || "artifact";
}

function shouldUseStructuredTaskTextLineLayout(state: TaskTextBlockState): boolean {
  return state.kind === "diff" || state.kind === "json" || state.kind === "log";
}

function shouldShowTaskTextLineNumbers(state: TaskTextBlockState): boolean {
  return shouldUseStructuredTaskTextLineLayout(state);
}

function resolveTaskTextLineClass(state: TaskTextBlockState, line: string): string {
  if (state.kind !== "diff") {
    return "task-text-block__line--plain";
  }

  if (/^[+][^+]/.test(line)) {
    return "task-text-block__line--addition";
  }

  if (/^[-][^-]/.test(line)) {
    return "task-text-block__line--removal";
  }

  if (/^(diff --git |@@ |--- |\+\+\+ |index )/.test(line)) {
    return "task-text-block__line--meta";
  }

  return "task-text-block__line--context";
}
