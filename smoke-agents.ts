import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { Agent, run } from "@openai/agents";
import { resolveAgentsSmokeCredentialPolicy } from "./server/smoke/smoke.js";

loadLocalEnvironment();

const credentialPolicy = resolveAgentsSmokeCredentialPolicy();
if (credentialPolicy.shouldSkip) {
  console.log(credentialPolicy.skipMessage);
  process.exit(0);
}

if (!credentialPolicy.hasCredentials) {
  console.error("OPENAI_API_KEY is not set");
  process.exit(1);
}

const agent = new Agent({
  name: "Assistant",
  instructions: "Reply with exactly API_OK",
});

const result = await run(agent, "Reply with exactly API_OK");
console.log(String(result.finalOutput || "").trim());

function loadLocalEnvironment() {
  for (const label of [".env.local", ".env"]) {
    const path = resolve(process.cwd(), label);
    if (!existsSync(path)) {
      continue;
    }

    loadDotenv({ path, quiet: true });
  }
}
