export interface TaskDetailPromptPreviewState {
  lineCount: number;
  expandable: boolean;
  collapsed: boolean;
  promptClassName: string;
  toggleHidden: boolean;
  toggleText: string;
  noteHidden: boolean;
  noteText: string;
}

const DEFAULT_COLLAPSED_LINE_LIMIT = 10;
const LONG_PROMPT_CHAR_THRESHOLD = 900;

export function buildTaskDetailPromptPreviewState(
  promptText: string,
  options: {
    expanded: boolean;
    collapsedLineLimit?: number;
  },
): TaskDetailPromptPreviewState {
  const normalizedText = normalizePromptText(promptText);
  const lineCount = normalizedText ? normalizedText.split("\n").length : 0;
  const collapsedLineLimit = options.collapsedLineLimit ?? DEFAULT_COLLAPSED_LINE_LIMIT;
  const expandable = lineCount > collapsedLineLimit || normalizedText.length > LONG_PROMPT_CHAR_THRESHOLD;
  const collapsed = expandable && !options.expanded;

  if (!expandable) {
    return {
      lineCount,
      expandable: false,
      collapsed: false,
      promptClassName: "detail-summary__text",
      toggleHidden: true,
      toggleText: "Show Full Prompt",
      noteHidden: true,
      noteText: "",
    };
  }

  return {
    lineCount,
    expandable: true,
    collapsed,
    promptClassName: collapsed ? "detail-summary__text detail-summary__text--clamped" : "detail-summary__text",
    toggleHidden: false,
    toggleText: collapsed
      ? `Show Full Prompt (${lineCount} ${pluralize("line", lineCount)})`
      : "Show Less Prompt",
    noteHidden: false,
    noteText: collapsed
      ? `Showing first ${collapsedLineLimit} of ${lineCount} ${pluralize("line", lineCount)}`
      : `Showing all ${lineCount} ${pluralize("line", lineCount)}`,
  };
}

function normalizePromptText(value: string): string {
  return value.replace(/\r\n/g, "\n").trim();
}

function pluralize(noun: string, count: number): string {
  return count === 1 ? noun : `${noun}s`;
}
