import {
  describeTaskCreateResultCopy,
  type TaskCreateCopyInput,
} from "./task-action-copy";

export function describeTaskCreateResult(options: TaskCreateCopyInput): string {
  return describeTaskCreateResultCopy(options);
}
