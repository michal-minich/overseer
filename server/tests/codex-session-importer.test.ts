import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CodexSessionImporter } from "../integrations/CodexSessionImporter.js";

const FIRST_ID = "11111111-1111-1111-1111-111111111111";
const SECOND_ID = "22222222-2222-2222-2222-222222222222";

async function main(): Promise<void> {
  const codexHome = await mkdtemp(join(tmpdir(), "overseer-codex-importer-test-"));

  try {
    await seedSession(codexHome, {
      id: FIRST_ID,
      title: "First imported thread",
      updatedAt: "2026-03-08T09:00:00.000Z",
      cwd: "/workspace/first",
      source: "vscode",
      userMessages: [
        "# AGENTS.md instructions for /tmp/project\n\n<INSTRUCTIONS>...</INSTRUCTIONS>",
        "Please implement the session importer endpoint.",
      ],
      assistantMessages: [
        {
          text: "I am checking files and preparing edits.",
          phase: "commentary",
        },
        {
          text: "Importer endpoint has been implemented.",
        },
      ],
    });

    const importer = new CodexSessionImporter(codexHome);

    await testListSessionsAndPromptSelection(importer);
    await testSessionIndexRefreshOnMiss(importer, codexHome);

    console.log("IMPORTER_TESTS_OK");
  } finally {
    await rm(codexHome, { recursive: true, force: true });
  }
}

async function testListSessionsAndPromptSelection(importer: CodexSessionImporter): Promise<void> {
  const sessions = await importer.listSessions(10);
  assert.equal(sessions.length, 1, "expected one listed session");
  assert.equal(sessions[0]?.id, FIRST_ID);
  assert.equal(sessions[0]?.cwd, "/workspace/first");
  assert.equal(sessions[0]?.source, "vscode");

  const imported = await importer.importSession(FIRST_ID);
  assert.ok(imported, "expected import to succeed");
  assert.equal(imported?.prompt, "Please implement the session importer endpoint.");
  assert.equal(imported?.output, "Importer endpoint has been implemented.");
  assert.equal(imported?.cwd, "/workspace/first");
}

async function testSessionIndexRefreshOnMiss(
  importer: CodexSessionImporter,
  codexHome: string,
): Promise<void> {
  await seedSession(codexHome, {
    id: SECOND_ID,
    title: "Second imported thread",
    updatedAt: "2026-03-08T10:00:00.000Z",
    cwd: "/workspace/second",
    source: "cli",
    userMessages: [
      "Continue the deployment workstream.",
    ],
    assistantMessages: [
      {
        text: "Deployment checks are complete.",
      },
    ],
  });

  const imported = await importer.importSession(SECOND_ID);
  assert.ok(imported, "expected second import to succeed after cache miss");
  assert.equal(imported?.id, SECOND_ID);
  assert.equal(imported?.cwd, "/workspace/second");
  assert.equal(imported?.source, "cli");
}

interface SessionSeed {
  id: string;
  title: string;
  updatedAt: string;
  cwd: string;
  source: "vscode" | "cli";
  userMessages: string[];
  assistantMessages: Array<{
    text: string;
    phase?: "commentary";
  }>;
}

async function seedSession(codexHome: string, seed: SessionSeed): Promise<void> {
  const indexPath = join(codexHome, "session_index.jsonl");
  const sessionsDir = join(codexHome, "sessions", "2026", "03", "08");
  await mkdir(sessionsDir, { recursive: true });

  const indexRecord = JSON.stringify({
    id: seed.id,
    thread_name: seed.title,
    updated_at: seed.updatedAt,
  });
  await appendFile(indexPath, `${indexRecord}\n`, "utf8");

  const sessionPath = join(
    sessionsDir,
    `rollout-2026-03-08T10-00-00-${seed.id}.jsonl`,
  );

  const lines: string[] = [];
  lines.push(JSON.stringify({
    timestamp: seed.updatedAt,
    type: "session_meta",
    payload: {
      id: seed.id,
      timestamp: seed.updatedAt,
      cwd: seed.cwd,
      source: seed.source,
    },
  }));

  for (const message of seed.userMessages) {
    lines.push(JSON.stringify({
      timestamp: seed.updatedAt,
      type: "response_item",
      payload: {
        type: "message",
        role: "user",
        content: [
          {
            type: "input_text",
            text: message,
          },
        ],
      },
    }));
  }

  for (const message of seed.assistantMessages) {
    const payload: Record<string, unknown> = {
      type: "message",
      role: "assistant",
      content: [
        {
          type: "output_text",
          text: message.text,
        },
      ],
    };

    if (message.phase) {
      payload["phase"] = message.phase;
    }

    lines.push(JSON.stringify({
      timestamp: seed.updatedAt,
      type: "response_item",
      payload,
    }));
  }

  await writeFile(sessionPath, `${lines.join("\n")}\n`, "utf8");
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
