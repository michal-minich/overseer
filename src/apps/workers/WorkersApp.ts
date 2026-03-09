import { H } from "../../helpers/h";
import type { Worker } from "../../../shared/protocol";
import { OverseerClient } from "../../system/overseer-client";
import type { OverseerState } from "../../system/overseer-store";
import { OverseerStore } from "../../system/overseer-store";
import type { AppView } from "../../system/common";
import { formatClockTime, normalizeError } from "../../system/ui-format";

export class WorkersApp implements AppView {
  readonly id = "workers" as const;
  readonly title = "Workers";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly listElement: HTMLDivElement;
  private readonly inFlight = new Set<string>();
  private readonly actionNoteByWorkerId = new Map<string, string>();
  private unsubscribeFromStore: (() => void) | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
  ) {
    const heading = H.create("h2").class("section-title").text("Workers").el();
    this.hintElement = H.create("p").class("section-hint").text("Loading worker status...").el();

    this.listElement = H.div().class("workers-grid").el();

    this.root = H.div().class("app-view", "workers-view").append(heading, this.hintElement, this.listElement).el();

    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.render(state);
    });
  }

  dispose(): void {
    this.unsubscribeFromStore?.();
  }

  private render(state: OverseerState): void {
    const workers = state.workers;

    if (workers.length === 0) {
      this.hintElement.hidden = false;
      this.hintElement.textContent = state.connected
        ? "No workers reported yet."
        : "Backend not connected. Workers will appear after runtime starts.";
      this.listElement.replaceChildren(this.createEmptyCard().el());
      return;
    }

    if (state.connected) {
      this.hintElement.textContent = "";
      this.hintElement.hidden = true;
    } else {
      this.hintElement.textContent = "Showing last known workers while backend reconnects.";
      this.hintElement.hidden = false;
    }

    const cards = workers.map((worker) => this.createWorkerCard(worker).el());
    this.listElement.replaceChildren(...cards);
  }

  private createEmptyCard() {
    return H.create("article")
      .class("worker-card")
      .append(
        H.div()
          .class("worker-card__header")
          .append(H.strong().class("worker-card__name").text("waiting").el(), H.span().class("worker-card__status", "worker-card__status--offline").text("offline").el())
          .el(),
        H.create("p").class("worker-card__runtime").text("start server with npm run dev:server").el(),
        H.create("p").class("worker-card__focus").text("No runtime connection").el(),
      );
  }

  private createWorkerCard(worker: Worker) {
    const status = H.span()
      .class("worker-card__status", `worker-card__status--${worker.status}`)
      .text(worker.status)
      .el();

    const title = H.strong().class("worker-card__name").text(worker.id).el();
    const runtime = H.create("p").class("worker-card__runtime").text(worker.runtime).el();

    const focusText = worker.currentTaskId
      ? `Current task: ${worker.currentTaskId}`
      : worker.status === "idle"
        ? "Waiting for new task"
        : "No active task";

    const focus = H.create("p").class("worker-card__focus").text(focusText).el();

    const updatedAt = H.create("p")
      .class("worker-card__updated")
      .text(`Updated ${formatClockTime(worker.updatedAt)}`)
      .el();

    const unsupportedReason = describeStatusControlLimit(worker);
    const canToggle = !unsupportedReason && (worker.status === "idle" || worker.status === "offline");
    const action = H.button()
      .class("worker-card__action")
      .attr("type", "button")
      .text(worker.status === "offline" ? "Bring Online" : "Set Offline")
      .el();

    action.hidden = !canToggle;
    action.disabled = this.inFlight.has(worker.id);
    action.addEventListener("click", () => {
      void this.toggleWorkerStatus(worker);
    });

    const noteText = this.actionNoteByWorkerId.get(worker.id) ?? unsupportedReason ?? "";
    const note = H.create("p").class("worker-card__note").text(noteText).el();
    note.hidden = !noteText;

    return H.create("article")
      .class("worker-card")
      .append(H.div().class("worker-card__header").append(title, status).el(), runtime, focus, updatedAt, action, note);
  }

  private async toggleWorkerStatus(worker: Worker): Promise<void> {
    if (this.inFlight.has(worker.id)) {
      return;
    }

    if (worker.status !== "idle" && worker.status !== "offline") {
      return;
    }

    const nextStatus = worker.status === "idle" ? "offline" : "idle";
    this.inFlight.add(worker.id);
    this.actionNoteByWorkerId.set(worker.id, `Setting ${nextStatus}...`);
    this.render(this.store.getState());

    try {
      await this.client.updateWorkerStatus(worker.id, nextStatus);
      this.actionNoteByWorkerId.set(worker.id, `Worker set to ${nextStatus}.`);
    } catch (error) {
      this.actionNoteByWorkerId.set(worker.id, `Update failed: ${normalizeError(error)}`);
    } finally {
      this.inFlight.delete(worker.id);
      this.render(this.store.getState());
    }
  }
}

function describeStatusControlLimit(worker: Worker): string | undefined {
  if (worker.runtime === "local-runtime") {
    return "Local automation runtime is not implemented yet.";
  }

  if (worker.status === "busy") {
    return "Busy worker cannot be changed right now.";
  }

  return undefined;
}
