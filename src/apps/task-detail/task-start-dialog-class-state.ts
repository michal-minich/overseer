export interface ClassToggleRenderState {
  className: string;
  enabled: boolean;
}

export interface TaskStartDialogClassRenderState {
  rootStartTaskMode: ClassToggleRenderState;
  selectorsSessionMode: ClassToggleRenderState;
}

export function buildTaskStartDialogClassRenderState(options: {
  rootStartTaskMode: boolean;
  selectorsSessionMode: boolean;
}): TaskStartDialogClassRenderState {
  return {
    rootStartTaskMode: {
      className: "task-detail-view--start-task",
      enabled: options.rootStartTaskMode,
    },
    selectorsSessionMode: {
      className: "task-start-panel__selectors--session",
      enabled: options.selectorsSessionMode,
    },
  };
}
