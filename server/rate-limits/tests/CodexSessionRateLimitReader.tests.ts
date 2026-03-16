import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CodexSessionRateLimitReader } from "../CodexSessionRateLimitReader.js";

export async function testCodexSessionRateLimitReader(): Promise<void> {
  await testReadLatestSnapshotFromSessionLogs();
  await testReadLatestSnapshotWithFractionalRateLimitValues();
  await testReadLatestSnapshotWithoutSessionData();
  console.log("CODEX_SESSION_RATE_LIMIT_READER_TESTS_OK");
}

async function testReadLatestSnapshotFromSessionLogs(): Promise<void> {
  const codexHome = await mkdtemp(join(tmpdir(), "overseer-rate-limit-reader-"));

  try {
    const latestSessionId = "11111111-1111-1111-1111-111111111111";
    const olderSessionId = "22222222-2222-2222-2222-222222222222";
    await writeSessionIndex(codexHome, [
      { id: latestSessionId, updatedAt: "2026-03-11T11:30:00.000Z" },
      { id: olderSessionId, updatedAt: "2026-03-10T11:30:00.000Z" },
    ]);
    await writeSessionLog(codexHome, latestSessionId, [
      {
        timestamp: "2026-03-11T11:31:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          rate_limits: {
            primary: {
              used_percent: 44,
              window_minutes: 300,
              resets_at: 1_768_489_124,
            },
            secondary: {
              used_percent: 70,
              window_minutes: 10080,
              resets_at: 1_769_075_924,
            },
          },
        },
      },
    ]);
    await writeSessionLog(codexHome, olderSessionId, [
      {
        timestamp: "2026-03-10T11:31:00.000Z",
        type: "event_msg",
        payload: {
          type: "message",
          text: "no token count",
        },
      },
    ]);

    const reader = new CodexSessionRateLimitReader(codexHome);
    const result = await reader.readLatestSnapshot();

    assert.equal(result.available, true);
    assert.equal(result.snapshot?.sessionId, latestSessionId);
    assert.equal(result.snapshot?.fiveHour?.remainingPercent, 56);
    assert.equal(result.snapshot?.weekly?.remainingPercent, 30);
  } finally {
    await rm(codexHome, { recursive: true, force: true });
  }
}

async function testReadLatestSnapshotWithFractionalRateLimitValues(): Promise<void> {
  const codexHome = await mkdtemp(join(tmpdir(), "overseer-rate-limit-reader-fractional-"));

  try {
    const latestSessionId = "33333333-3333-3333-3333-333333333333";
    await writeSessionIndex(codexHome, [{ id: latestSessionId, updatedAt: "2026-03-11T12:30:00.000Z" }]);
    await writeSessionLog(codexHome, latestSessionId, [
      {
        timestamp: "2026-03-11T12:31:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          rate_limits: {
            primary: {
              used_percent: 0.44,
              window_minutes: 300,
              resets_at: 1_768_489_124,
            },
            secondary: {
              remaining_percent: 0.3,
              window_minutes: 10080,
              resets_at: 1_769_075_924,
            },
          },
        },
      },
    ]);

    const reader = new CodexSessionRateLimitReader(codexHome);
    const result = await reader.readLatestSnapshot();

    assert.equal(result.available, true);
    assert.equal(result.snapshot?.fiveHour?.usedPercent, 44);
    assert.equal(result.snapshot?.fiveHour?.remainingPercent, 56);
    assert.equal(result.snapshot?.weekly?.remainingPercent, 30);
    assert.equal(result.snapshot?.weekly?.usedPercent, 70);
    assert.equal(result.snapshot?.fiveHour?.resetsAt, 1_768_489_124_000);
    assert.equal(result.snapshot?.weekly?.resetsAt, 1_769_075_924_000);
  } finally {
    await rm(codexHome, { recursive: true, force: true });
  }
}

async function testReadLatestSnapshotWithoutSessionData(): Promise<void> {
  const codexHome = await mkdtemp(join(tmpdir(), "overseer-rate-limit-reader-empty-"));

  try {
    await writeSessionIndex(codexHome, []);
    const reader = new CodexSessionRateLimitReader(codexHome);
    const result = await reader.readLatestSnapshot();
    assert.equal(result.available, false);
    assert.match(result.message, /No local Codex sessions/i);
  } finally {
    await rm(codexHome, { recursive: true, force: true });
  }
}

async function writeSessionIndex(
  codexHome: string,
  entries: ReadonlyArray<{ id: string; updatedAt: string }>,
): Promise<void> {
  const lines = entries.map((entry) =>
    JSON.stringify({
      id: entry.id,
      updated_at: entry.updatedAt,
    })
  );
  await writeFile(join(codexHome, "session_index.jsonl"), `${lines.join("\n")}\n`, "utf8");
}

async function writeSessionLog(
  codexHome: string,
  sessionId: string,
  records: readonly unknown[],
): Promise<void> {
  const directory = join(codexHome, "sessions", "2026", "03", "11");
  await mkdir(directory, { recursive: true });
  const filePath = join(directory, `session-${sessionId}.jsonl`);
  const lines = records.map((record) => JSON.stringify(record));
  await writeFile(filePath, `${lines.join("\n")}\n`, "utf8");
}
