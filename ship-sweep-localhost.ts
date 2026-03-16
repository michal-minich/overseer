import { createServer as createNetServer } from "node:net";
import { join, resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { shouldRequireLocalhostBind } from "./server/network-bind-capability.js";
import {
  resolveShipSweepGate,
  shouldSkipShipSweepForBind,
  type ShipSweepGate,
} from "./server/ship-sweep-model.js";

const APP_URL = process.env["SHIP_SWEEP_APP_URL"] || "http://127.0.0.1:4173";
const API_URL = process.env["SHIP_SWEEP_API_URL"] || "http://127.0.0.1:8787";
const WAIT_FOR_TIMEOUT_MS = 30_000;
const SCREENSHOT_OK_PATH = resolve("screenshots/ship-sweep-localhost.png");
const SCREENSHOT_FAIL_PATH = resolve("screenshots/ship-sweep-localhost-failure.png");
const AUTH_TOKEN_STORAGE_KEY = "overseer.auth.sessionToken";

async function main(): Promise<void> {
  const canListenOnLoopback = await canListenOnLoopbackPortProbe();
  const requireLocalhostBind = shouldRequireLocalhostBind();
  if (shouldSkipShipSweepForBind({ canListenOnLoopback, requireLocalhostBind })) {
    console.log("SHIP_SWEEP_LOCALHOST_SKIPPED_BIND_UNAVAILABLE");
    return;
  }
  if (!canListenOnLoopback && requireLocalhostBind) {
    throw new Error(
      "Localhost bind unavailable while OVERSEER_REQUIRE_LOCALHOST_BIND is enabled.",
    );
  }

  const playwright = await loadPlaywrightModule();
  const { chromium } = playwright;

  await assertAppAndApiReady();

  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 } });
  await page.addInitScript((tokenKey) => {
    sessionStorage.removeItem(tokenKey);
  }, AUTH_TOKEN_STORAGE_KEY);

  let gate: ShipSweepGate = "ready";
  let taskId = "";
  let missionId = "";
  let stateResetVerified = false;

  try {
    await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: WAIT_FOR_TIMEOUT_MS });
    gate = await completeAuthGate(page);
    await waitForConnectedBadge(page);

    taskId = await createTaskFromTasksView(page);
    missionId = await runMissionPauseResumeAndPromptFlow(page);

    const authToken = await page.evaluate((tokenKey) => sessionStorage.getItem(tokenKey), AUTH_TOKEN_STORAGE_KEY);
    if (!authToken || !authToken.trim()) {
      throw new Error("Missing auth session token after unlock/setup flow.");
    }

    await resetStateWithSession(authToken);
    const snapshot = await fetchJson<StateSnapshot>({
      url: `${API_URL}/api/state`,
      authToken,
    });
    stateResetVerified = snapshot.tasks.length === 0 && snapshot.missions.length === 0;
    if (!stateResetVerified) {
      throw new Error("State reset did not clear tasks and missions.");
    }

    await mkdir(join("screenshots"), { recursive: true });
    await page.screenshot({ path: SCREENSHOT_OK_PATH, fullPage: true });

    console.log(
      JSON.stringify(
        {
          ok: true,
          appUrl: APP_URL,
          apiUrl: API_URL,
          gate,
          taskId,
          missionId,
          stateResetVerified,
          screenshotPath: SCREENSHOT_OK_PATH,
        },
        null,
        2,
      ),
    );
    console.log("SHIP_SWEEP_LOCALHOST_OK");
  } catch (error) {
    await mkdir(join("screenshots"), { recursive: true });
    await page.screenshot({ path: SCREENSHOT_FAIL_PATH, fullPage: true }).catch(() => {});
    throw error;
  } finally {
    await browser.close();
  }
}

async function completeAuthGate(page: PageLike): Promise<ShipSweepGate> {
  const authStatus = await fetchJson<AuthStatusResponse>({
    url: `${API_URL}/api/auth/status`,
  });
  const gate = resolveShipSweepGate({
    authenticated: authStatus.authenticated,
    setupRequired: authStatus.setupRequired,
  });
  const password = process.env["SHIP_SWEEP_PASSWORD"]?.trim();
  const setupPassword = password || process.env["SHIP_SWEEP_SETUP_PASSWORD"]?.trim() || "overseer-local-ship-sweep";

  if (gate === "setup") {
    await page.locator("#overseer-setup-password").fill(setupPassword);
    await page.locator('button:has-text("Save password and continue")').click();
    return "setup";
  }

  if (gate === "unlock") {
    if (!password) {
      throw new Error("Set SHIP_SWEEP_PASSWORD when unlock is required.");
    }
    await page.locator("#overseer-unlock-password").fill(password);
    await page.locator('button:has-text("Unlock Overseer")').click();
    return "unlock";
  }

  return "ready";
}

async function createTaskFromTasksView(page: PageLike): Promise<string> {
  await page.locator('.taskbar-button[aria-label="Tasks"]').click();
  await page.waitForSelector(".task-detail-view", { timeout: WAIT_FOR_TIMEOUT_MS });

  await page.locator(".task-detail-header__start").click();
  await page.waitForFunction(() => {
    const view = document.querySelector(".task-detail-view");
    return !!view && view.classList.contains("task-detail-view--start-task");
  }, { timeout: WAIT_FOR_TIMEOUT_MS });

  const projectName = process.env["SHIP_SWEEP_PROJECT_NAME"] || `ship-sweep-${Date.now()}`;
  page.once("dialog", async (dialog) => {
    await dialog.accept(projectName);
  });

  await page
    .locator('.task-start-dialog__label:has-text("Project Name") + .task-start-dialog__project')
    .selectOption("__new_project__");
  await page.locator(".task-start-dialog__prompt").fill("Ship-sweep verification one-off task.");
  await page.locator('.task-start-dialog__actions button:has-text("Queue Task")').click();

  await page.waitForFunction(() => {
    const meta = document.querySelector(".detail-summary__meta");
    return !!meta && /\btask-\d+\b/i.test(meta.textContent || "");
  }, { timeout: WAIT_FOR_TIMEOUT_MS });

  const taskId = await page.evaluate(() => {
    const text = (document.querySelector(".detail-summary__meta")?.textContent || "").trim();
    const match = text.match(/\b(task-\d+)\b/i);
    return match ? match[1].toLowerCase() : "";
  });
  if (!taskId) {
    throw new Error("Could not parse created task id from task detail meta.");
  }
  return taskId;
}

async function runMissionPauseResumeAndPromptFlow(page: PageLike): Promise<string> {
  await page.locator('.taskbar-button[aria-label="Missions"]').click();
  await page.waitForSelector(".missions-view", { timeout: WAIT_FOR_TIMEOUT_MS });

  await page.locator(".missions-header__start").click();
  await page.waitForFunction(() => {
    const dialog = document.querySelector(".mission-start-dialog");
    return !!dialog && !dialog.hasAttribute("hidden");
  }, { timeout: WAIT_FOR_TIMEOUT_MS });

  const projectName = process.env["SHIP_SWEEP_PROJECT_NAME"] || `ship-sweep-${Date.now()}`;
  page.once("dialog", async (dialog) => {
    await dialog.accept(projectName);
  });
  await page
    .locator('.mission-start-dialog__label:has-text("Project Name") + .mission-start-dialog__project')
    .selectOption("__new_project__");
  await page
    .locator('.mission-start-dialog__label:has-text("Initial Prompt") + .mission-start-dialog__prompt')
    .fill("Ship-sweep verification mission flow.");
  await page.locator('.mission-start-dialog__card button:has-text("Start Mission")').click();

  await page.waitForFunction(() => {
    const meta = document.querySelector(".mission-detail__meta");
    return !!meta && /\bmission-\d+\b/i.test(meta.textContent || "");
  }, { timeout: 60_000 });

  const missionId = await page.evaluate(() => {
    const text = (document.querySelector(".mission-detail__meta")?.textContent || "").trim();
    const match = text.match(/\b(mission-\d+)\b/i);
    return match ? match[1].toLowerCase() : "";
  });
  if (!missionId) {
    throw new Error("Could not parse mission id from mission detail.");
  }

  const pauseButton = page.locator('.mission-card--active button:has-text("Pause")').first();
  if (await pauseButton.isVisible()) {
    await pauseButton.click();
    await page.waitForFunction(() => {
      const badge = document.querySelector(".mission-detail__status");
      return !!badge && /paused/i.test(badge.textContent || "");
    }, { timeout: 60_000 });
  }

  const resumeButton = page.locator('.mission-card--active button:has-text("Resume")').first();
  if (await resumeButton.isVisible()) {
    await resumeButton.click();
    await page.waitForFunction(() => {
      const badge = document.querySelector(".mission-detail__status");
      return !!badge && !/paused/i.test(badge.textContent || "");
    }, { timeout: 60_000 });
  }

  const marker = `\n\n[Ship Sweep Marker] ${new Date().toISOString()}`;
  const promptInput = page.locator(".mission-note__input").first();
  await promptInput.waitFor({ state: "visible", timeout: WAIT_FOR_TIMEOUT_MS });
  const promptText = await promptInput.inputValue();
  await promptInput.fill(`${promptText}${marker}`);
  await page.locator('button:has-text("Save Prompt")').first().click();
  await page.waitForFunction(() => {
    const hint = document.querySelector(".mission-detail__memory-hint");
    return !!hint && /saved/i.test(hint.textContent || "");
  }, { timeout: WAIT_FOR_TIMEOUT_MS });

  return missionId;
}

async function resetStateWithSession(authToken: string): Promise<void> {
  await fetchJson({
    url: `${API_URL}/api/state/reset`,
    method: "POST",
    authToken,
    body: {
      importCodexSessions: false,
    },
  });
}

async function assertAppAndApiReady(): Promise<void> {
  await waitFor(async () => {
    const response = await fetch(`${API_URL}/api/health`);
    return response.ok;
  }, "API health endpoint did not become ready.");

  await waitFor(async () => {
    const response = await fetch(APP_URL, { method: "GET", redirect: "follow" });
    return response.ok;
  }, "Frontend app URL did not become ready.");
}

async function waitForConnectedBadge(page: PageLike): Promise<void> {
  await page.waitForFunction(() => {
    const status = document.querySelector(".shell-header__status");
    return !!status && /connected/i.test((status.textContent || "").trim());
  }, { timeout: WAIT_FOR_TIMEOUT_MS });
}

async function waitFor(check: () => Promise<boolean>, errorMessage: string, timeoutMs = WAIT_FOR_TIMEOUT_MS): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(errorMessage);
}

async function canListenOnLoopbackPortProbe(): Promise<boolean> {
  return await new Promise((resolve) => {
    const server = createNetServer();
    const done = (value: boolean) => {
      server.removeAllListeners();
      try {
        server.close();
      } catch {
        // no-op
      }
      resolve(value);
    };
    server.once("error", () => done(false));
    server.listen(0, "127.0.0.1", () => done(true));
  });
}

async function loadPlaywrightModule(): Promise<{ chromium: { launch(options: unknown): Promise<BrowserLike> } }> {
  try {
    return await import("playwright");
  } catch {
    throw new Error("Playwright is not available. Run with: npx -y -p playwright node --import tsx ship-sweep-localhost.ts");
  }
}

async function fetchJson<T>(options: {
  url: string;
  method?: "GET" | "POST";
  body?: unknown;
  authToken?: string;
}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (options.authToken) {
    headers["authorization"] = `Bearer ${options.authToken}`;
  }
  const response = await fetch(options.url, {
    method: options.method || "GET",
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const raw = await response.text();
  const payload = raw ? JSON.parse(raw) : {};
  if (!response.ok) {
    const message =
      typeof payload?.error === "string"
        ? payload.error
        : `${response.status} ${response.statusText}`;
    throw new Error(`Request failed for ${options.url}: ${message}`);
  }
  return payload as T;
}

interface AuthStatusResponse {
  authenticated: boolean;
  setupRequired: boolean;
}

interface StateSnapshot {
  tasks: unknown[];
  missions: unknown[];
}

interface BrowserLike {
  newPage(options: unknown): Promise<PageLike>;
  close(): Promise<void>;
}

interface PageLike {
  goto(url: string, options: { waitUntil: string; timeout: number }): Promise<void>;
  addInitScript<T>(script: (value: T) => void, value: T): Promise<void>;
  locator(selector: string): LocatorLike;
  waitForSelector(selector: string, options: { timeout: number }): Promise<void>;
  waitForFunction(pageFunction: () => boolean, options: { timeout: number }): Promise<void>;
  waitForFunction<T>(pageFunction: (arg: T) => boolean, arg: T, options: { timeout: number }): Promise<void>;
  evaluate<T, V>(pageFunction: (value: V) => T, value: V): Promise<T>;
  evaluate<T>(pageFunction: () => T): Promise<T>;
  once(event: string, callback: (dialog: DialogLike) => Promise<void>): void;
  screenshot(options: { path: string; fullPage: boolean }): Promise<void>;
}

interface LocatorLike {
  click(): Promise<void>;
  fill(value: string): Promise<void>;
  selectOption(value: string): Promise<void>;
  first(): LocatorLike;
  waitFor(options: { state: "visible"; timeout: number }): Promise<void>;
  inputValue(): Promise<string>;
  isVisible(): Promise<boolean>;
}

interface DialogLike {
  accept(promptText?: string): Promise<void>;
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exit(1);
});
