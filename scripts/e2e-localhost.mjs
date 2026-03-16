#!/usr/bin/env node

import { mkdir, readFile } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import { join, resolve } from "node:path";
import {
  resolveE2eTargetUrls,
  resolveE2eEffectiveUnlockPassword,
  resolveE2eOnboardingGate,
  resolveE2eUnlockPassword,
  shouldTreatResetStateStatusAsSkippable,
} from "./e2e-localhost-model.mjs";

const TARGET_URLS = resolveE2eTargetUrls(process.env);
const APP_URL = TARGET_URLS.appUrl;
const API_URL = TARGET_URLS.apiUrl;
const MISSION_GOAL = process.env["E2E_MISSION_GOAL"] || "E2E mission orchestration browser smoke";
const SKIP_STATE_RESET = process.env["E2E_SKIP_RESET"] === "1";

const WAIT_FOR_TIMEOUT_MS = 30_000;
const SCREENSHOT_OK_PATH = resolve("screenshots/mission-e2e-localhost.png");
const SCREENSHOT_FAIL_PATH = resolve("screenshots/mission-e2e-localhost-failure.png");
const REQUIRE_LOCALHOST_BIND = isStrictModeEnabled(process.env["OVERSEER_REQUIRE_LOCALHOST_BIND"]);
const SETUP_PASSWORD = process.env["E2E_SETUP_PASSWORD"]?.trim() || "overseer-e2e-password";
const SETUP_PASSWORD_PROVIDED_BY_ENV = !!process.env["E2E_SETUP_PASSWORD"]?.trim();
const EXPLICIT_UNLOCK_PASSWORD = resolveE2eUnlockPassword({
  E2E_UNLOCK_PASSWORD: process.env["E2E_UNLOCK_PASSWORD"],
});
let setupPasswordAppliedThisRun = false;

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});

async function main() {
  if (!(await canListenOnLoopback())) {
    if (REQUIRE_LOCALHOST_BIND) {
      throw new Error(
        "Localhost bind unavailable while OVERSEER_REQUIRE_LOCALHOST_BIND is enabled.",
      );
    }
    console.log("E2E_LOCALHOST_SKIPPED_BIND_UNAVAILABLE");
    return;
  }

  const playwright = await loadPlaywrightModule();
  const { chromium } = playwright;

  await assertLocalhostReady();

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 } });

  let missionId = "";
  let pausedByScript = false;
  let resetStateSkippedAuth = false;
  let onboardingGate = "app";

  try {
    await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: WAIT_FOR_TIMEOUT_MS });
    if (!SKIP_STATE_RESET) {
      resetStateSkippedAuth = await resetState();
    }
    onboardingGate = await ensureReadyForMissionsFlow(page);

    await page.locator('.taskbar-button[aria-label="Missions"]').click();
    await page.waitForSelector(".missions-view", { timeout: WAIT_FOR_TIMEOUT_MS });

    await page.locator(".missions-header__start").click();
    await page.waitForFunction(() => {
      const dialog = document.querySelector(".mission-start-dialog");
      return !!dialog && !dialog.hasAttribute("hidden");
    }, { timeout: WAIT_FOR_TIMEOUT_MS });

    const projectName = process.env["E2E_PROJECT_NAME"] || `e2e-mission-${Date.now()}`;
    page.once("dialog", async (dialog) => {
      await dialog.accept(projectName);
    });
    await page
      .locator('.mission-start-dialog__label:has-text("Project Name") + .mission-start-dialog__project')
      .selectOption("__new_project__");

    await page
      .locator('.mission-start-dialog__label:has-text("Initial Prompt") + .mission-start-dialog__prompt')
      .fill(MISSION_GOAL);
    await page.locator('.mission-start-dialog__card button:has-text("Start Mission")').click();

    await page.waitForFunction(() => {
      const meta = document.querySelector(".mission-detail__meta");
      return !!meta && /mission-\d+/.test(meta.textContent || "");
    }, { timeout: 60_000 });

    missionId = await readMissionIdFromMissionDetail(page);
    if (!missionId) {
      throw new Error("Could not parse mission id from mission detail.");
    }

    await page.waitForFunction((targetId) => {
      const meta = document.querySelector(".mission-detail__meta");
      return !!meta && (meta.textContent || "").includes(targetId);
    }, missionId, { timeout: WAIT_FOR_TIMEOUT_MS });

    const pauseButton = page.locator('.mission-card--active button:has-text("Pause")').first();
    if (await pauseButton.isVisible()) {
      await pauseButton.click();
      await page.waitForFunction(() => {
        const status = document.querySelector(".mission-detail__status");
        return !!status && /paused/i.test(status.textContent || "");
      }, { timeout: 60_000 });
      pausedByScript = true;
    }

    const memoryInput = page.locator(".mission-note__input").first();
    await memoryInput.waitFor({ state: "visible", timeout: WAIT_FOR_TIMEOUT_MS });
    const memoryDraft = await memoryInput.inputValue();
    const e2eSection = "\n\n## E2E Validation\n- Localhost browser flow passed.\n";
    await memoryInput.fill(`${memoryDraft}${e2eSection}`);
    await page.locator('button:has-text("Save Memory")').first().click();

    await page.waitForFunction(() => {
      const hint = document.querySelector(".mission-detail__memory-hint");
      return !!hint && /Memory synced\./i.test(hint.textContent || "");
    }, { timeout: WAIT_FOR_TIMEOUT_MS });

    const missionRecordForMemoryPath = await readMissionRecord(missionId);
    const memoryFile = join(missionRecordForMemoryPath.projectPath, "OVERSEER_MISSION.md");
    const memoryRaw = await readFile(memoryFile, "utf8");
    if (!memoryRaw.includes("## E2E Validation")) {
      throw new Error("Mission memory file did not include E2E marker after UI save.");
    }

    const missionNote = "Mission detail note from localhost E2E.";
    const missionNoteInput = page.locator(".mission-note__input").first();
    await missionNoteInput.fill(missionNote);
    await page.locator('button:has-text("Send Note")').first().click();
    await page.waitForFunction((targetId) => {
      const hints = [...document.querySelectorAll(".mission-detail__note-hint")]
        .map((node) => (node.textContent || "").trim());
      return hints.some((hint) => hint.includes(`Note queued for ${targetId}`));
    }, missionId, { timeout: WAIT_FOR_TIMEOUT_MS });

    await waitFor(async () => {
      const missionMessages = await readMissionMessages(missionId);
      return missionMessages.some((message) => message.role === "operator" && message.text.includes(missionNote));
    }, "Mission note from detail composer was not persisted.");

    await mkdir(join("screenshots"), { recursive: true });
    await page.screenshot({ path: SCREENSHOT_OK_PATH, fullPage: true });

    const detailStatus = await page.locator(".mission-detail__status").innerText();
    const missionRecord = await readMissionRecord(missionId);
    const cycleTask = missionRecord.lastTaskId ? await readTaskRecord(missionRecord.lastTaskId) : undefined;

    console.log(JSON.stringify({
      ok: true,
      appUrl: APP_URL,
      apiUrl: API_URL,
      missionId,
      projectPath: missionRecord.projectPath,
      pausedByScript,
      detailStatus,
      missionStatus: missionRecord.status,
      latestSummary: missionRecord.latestSummary || "",
      lastTaskId: missionRecord.lastTaskId || "",
      lastTaskStatus: cycleTask?.status || "",
      missionNoteQueued: true,
      resetStateSkippedAuth,
      onboardingGate,
      screenshotPath: SCREENSHOT_OK_PATH,
      memoryFile,
    }, null, 2));
  } catch (error) {
    await mkdir(join("screenshots"), { recursive: true });
    await page.screenshot({ path: SCREENSHOT_FAIL_PATH, fullPage: true }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}

async function loadPlaywrightModule() {
  try {
    return await import("playwright");
  } catch {
    throw new Error(
      "Playwright is not available. Run with: npx -y -p playwright node scripts/e2e-localhost.mjs",
    );
  }
}

async function assertLocalhostReady() {
  await waitFor(async () => {
    const response = await fetch(`${API_URL}/api/health`);
    return response.ok;
  }, "API health endpoint did not become ready.");

  await waitFor(async () => {
    const response = await fetch(APP_URL, {
      method: "GET",
      redirect: "follow",
    });
    return response.ok;
  }, "Frontend app URL did not become ready.");
}

async function resetState() {
  const response = await fetch(`${API_URL}/api/state/reset`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      importCodexSessions: false,
    }),
  });

  if (shouldTreatResetStateStatusAsSkippable(response.status)) {
    console.log("E2E_LOCALHOST_RESET_SKIPPED_AUTH_REQUIRED");
    return true;
  }

  if (!response.ok) {
    const body = await readResponseBody(response);
    throw new Error(`State reset failed (${response.status}): ${body}`);
  }

  return false;
}

async function ensureReadyForMissionsFlow(page) {
  const gate = await page.evaluate(() => {
    const heading = document.querySelector(".onboarding__title");
    return {
      headingText: (heading?.textContent || "").trim(),
    };
  });
  const onboardingGate = resolveE2eOnboardingGate(gate);

  if (onboardingGate === "setup") {
    await completeSetupFlow(page);
  } else if (onboardingGate === "unlock") {
    await completeUnlockFlow(page);
  }

  await page.waitForFunction(() => {
    const status = document.querySelector(".shell-header__status");
    return !!status && /connected/i.test((status.textContent || "").trim());
  }, { timeout: WAIT_FOR_TIMEOUT_MS });

  return onboardingGate;
}

async function completeSetupFlow(page) {
  const setupPasswordInput = page.locator("#overseer-setup-password");
  await setupPasswordInput.waitFor({ state: "visible", timeout: WAIT_FOR_TIMEOUT_MS });
  await setupPasswordInput.fill(SETUP_PASSWORD);
  setupPasswordAppliedThisRun = true;
  await page.locator('button[type="submit"]:has-text("Save password and continue")').click();
}

async function completeUnlockFlow(page) {
  const unlockPassword = resolveE2eEffectiveUnlockPassword({
    explicitUnlockPassword: EXPLICIT_UNLOCK_PASSWORD,
    setupPassword: SETUP_PASSWORD,
    setupPasswordProvidedByEnv: SETUP_PASSWORD_PROVIDED_BY_ENV,
    setupPasswordAppliedThisRun,
  });
  if (!unlockPassword) {
    throw new Error(
      "Unlock screen detected but no password provided. Set E2E_UNLOCK_PASSWORD (or E2E_SETUP_PASSWORD).",
    );
  }
  const unlockPasswordInput = page.locator("#overseer-unlock-password");
  await unlockPasswordInput.waitFor({ state: "visible", timeout: WAIT_FOR_TIMEOUT_MS });
  await unlockPasswordInput.fill(unlockPassword);
  await page.locator('button[type="submit"]:has-text("Unlock app")').click();
}

async function readMissionIdFromMissionDetail(page) {
  return await page.evaluate(() => {
    const meta = document.querySelector(".mission-detail__meta");
    const text = (meta?.textContent || "").trim();
    const match = text.match(/\b(mission-\d+)\b/i);
    if (match) {
      return match[1].toLowerCase();
    }

    return "";
  });
}

async function readMissionRecord(missionId) {
  const response = await fetch(`${API_URL}/api/missions/${encodeURIComponent(missionId)}`);
  if (!response.ok) {
    const body = await readResponseBody(response);
    throw new Error(`Failed to read mission ${missionId} (${response.status}): ${body}`);
  }

  const payload = await response.json();
  return payload.mission;
}

async function readTaskRecord(taskId) {
  const response = await fetch(`${API_URL}/api/tasks`);
  if (!response.ok) {
    const body = await readResponseBody(response);
    throw new Error(`Failed to read task list (${response.status}): ${body}`);
  }

  const payload = await response.json();
  return Array.isArray(payload.tasks)
    ? payload.tasks.find((task) => task.id === taskId)
    : undefined;
}

async function readMissionMessages(missionId) {
  const response = await fetch(`${API_URL}/api/missions/${encodeURIComponent(missionId)}/messages`);
  if (!response.ok) {
    const body = await readResponseBody(response);
    throw new Error(`Failed to read mission messages for ${missionId} (${response.status}): ${body}`);
  }

  const payload = await response.json();
  return Array.isArray(payload.messages) ? payload.messages : [];
}

async function waitFor(check, errorMessage, timeoutMs = WAIT_FOR_TIMEOUT_MS, pollMs = 300) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await check()) {
        return;
      }
    } catch {
      // Ignore transient errors until timeout.
    }

    await sleep(pollMs);
  }

  throw new Error(errorMessage);
}

async function readResponseBody(response) {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

async function sleep(milliseconds) {
  await new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

async function canListenOnLoopback() {
  return await new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", (error) => {
      if (isLoopbackListenDeniedError(error)) {
        resolve(false);
        return;
      }
      reject(error);
    });
    server.listen(0, "127.0.0.1", () => {
      server.close((closeError) => {
        if (closeError) {
          reject(closeError);
          return;
        }
        resolve(true);
      });
    });
  });
}

function isLoopbackListenDeniedError(error) {
  if (!error || typeof error !== "object") {
    return false;
  }
  return (
    (error.code === "EPERM" || error.code === "EACCES") &&
    error.syscall === "listen"
  );
}

function isStrictModeEnabled(rawValue) {
  if (typeof rawValue !== "string") {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
