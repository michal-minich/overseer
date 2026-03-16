export interface MissionLoopCycleResult {
  continueLoop: boolean;
  nextRepairOnly?: boolean;
  retryAfterMs?: number;
}

export type MissionLoopRunner = (
  missionId: string,
  options: { repairOnly: boolean },
) => Promise<MissionLoopCycleResult>;

export class MissionLoopScheduler {
  private readonly activeLoops = new Map<string, Promise<void>>();

  constructor(private readonly runCycle: MissionLoopRunner) {}

  schedule(missionId: string): void {
    if (this.activeLoops.has(missionId)) {
      return;
    }

    const loop = this.runLoop(missionId)
      .catch((error) => {
        console.error(`[mission-loop] cycle loop failed for ${missionId}`, error);
      })
      .finally(() => {
        this.activeLoops.delete(missionId);
      });
    this.activeLoops.set(missionId, loop);
  }

  isActive(missionId: string): boolean {
    return this.activeLoops.has(missionId);
  }

  activeMissionIds(): string[] {
    return [...this.activeLoops.keys()];
  }

  private async runLoop(missionId: string): Promise<void> {
    let repairOnly = false;

    while (true) {
      const cycleResult = await this.runCycle(missionId, { repairOnly });
      if (!cycleResult.continueLoop) {
        return;
      }

      if (cycleResult.retryAfterMs && cycleResult.retryAfterMs > 0) {
        await delay(cycleResult.retryAfterMs);
      }

      repairOnly = cycleResult.nextRepairOnly === true;
    }
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
