export type AppId = "missions" | "workers" | "task-detail" | "approvals" | "settings";

export interface View {
  readonly root: HTMLElement;
  dispose(): void;
}

export interface AppView extends View {
  readonly id: AppId;
  readonly title: string;
  onActivate?(): void;
}
