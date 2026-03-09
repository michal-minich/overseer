import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { StateSnapshot } from "../../shared/protocol.js";
import { StateFileStore } from "../store/StateFileStore.js";

async function main(): Promise<void> {
  const tempDirectory = await mkdtemp(join(tmpdir(), "overseer-state-file-store-test-"));
  const filePath = join(tempDirectory, "state.json");

  try {
    await testMissingState(filePath);
    await testLatestPendingSnapshotWins(filePath);
    console.log("STATE_FILE_STORE_TESTS_OK");
  } finally {
    await rm(tempDirectory, { recursive: true, force: true });
  }
}

async function testMissingState(filePath: string): Promise<void> {
  const store = new StateFileStore(filePath, 5);
  const loaded = await store.loadState();
  assert.equal(loaded, undefined, "missing state file should load as undefined");
}

async function testLatestPendingSnapshotWins(filePath: string): Promise<void> {
  const store = new StateFileStore(filePath, 5);
  const firstSnapshot = createSnapshot("task-1");
  const secondSnapshot = createSnapshot("task-2");

  store.scheduleSave(firstSnapshot, {
    taskNextId: 2,
    eventNextId: 1,
    approvalNextId: 1,
  });
  store.scheduleSave(secondSnapshot, {
    taskNextId: 3,
    eventNextId: 4,
    approvalNextId: 5,
  });
  await store.flush();

  const raw = await readFile(filePath, "utf8");
  assert.ok(raw.includes("\"task-2\""), "persisted file should contain the latest scheduled snapshot");

  const reloadedStore = new StateFileStore(filePath, 5);
  const loaded = await reloadedStore.loadState();
  assert.deepEqual(loaded?.snapshot, secondSnapshot);
  assert.deepEqual(loaded?.counters, {
    taskNextId: 3,
    eventNextId: 4,
    approvalNextId: 5,
  });
}

function createSnapshot(taskId: string): StateSnapshot {
  return {
    tasks: [
      {
        id: taskId,
        title: `Task ${taskId}`,
        prompt: `Prompt ${taskId}`,
        status: "queued",
        assignedWorkerId: "coder-1",
        createdAt: "2026-03-09T00:00:00.000Z",
        updatedAt: "2026-03-09T00:00:00.000Z",
      },
    ],
    workers: [],
    events: [],
    approvals: [],
  };
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
