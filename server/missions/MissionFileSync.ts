import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Mission } from "../../shared/protocol.js";

const TODO_BOOTSTRAP = [
  "# Todo",
  "",
  "This is the short execution cursor. The full plan lives in `docs/todo.md`.",
  "",
  "## Now",
  "",
  "- [ ] Confirm project goal and constraints from the mission prompt",
  "- [ ] Execute the highest-value safe package and keep this list current",
  "",
  "## After That",
  "",
  "- [ ] Capture follow-up verification and release tasks discovered during execution",
  "",
].join("\n");

export class MissionFileSync {
  async initializeForMissionStart(mission: Mission): Promise<void> {
    await this.ensureTodoFile(mission.todoFilePath);
  }

  async ensureMissionFiles(mission: Mission): Promise<void> {
    await this.ensureTodoFile(mission.todoFilePath);
  }

  private async ensureTodoFile(todoFilePath: string): Promise<void> {
    if (await fileExists(todoFilePath)) {
      return;
    }

    await mkdir(dirname(todoFilePath), { recursive: true });
    await writeFile(todoFilePath, TODO_BOOTSTRAP, "utf8");
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}
