import type { Task } from "../../../shared/protocol";

export interface TaskStatusDisplayState {
  text: string;
  className: string;
}

export function buildTaskStatusDisplayState(options: {
  status: Task["status"] | undefined;
  baseClassName: string;
}): TaskStatusDisplayState {
  if (!options.status) {
    return {
      text: "",
      className: options.baseClassName,
    };
  }

  return {
    text: options.status,
    className: `${options.baseClassName} ${options.baseClassName}--${options.status}`,
  };
}
