import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const healthUrl = process.env.DEV_SERVER_HEALTH_URL ?? "http://127.0.0.1:8787/api/health";
const timeoutMs = Number.parseInt(process.env.DEV_SERVER_HEALTH_TIMEOUT_MS ?? "30000", 10);
const pollMs = Number.parseInt(process.env.DEV_SERVER_HEALTH_POLL_MS ?? "250", 10);

await waitForServer();
startVite();

async function waitForServer() {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(healthUrl);
      if (response.ok) {
        console.log(`[dev] backend ready at ${healthUrl}`);
        return;
      }
    } catch {
      // Backend not ready yet.
    }
    await delay(pollMs);
  }

  throw new Error(`[dev] backend did not become ready within ${timeoutMs}ms (${healthUrl})`);
}

function startVite() {
  const vite = spawn("npm", ["run", "dev:client"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  vite.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });
}
