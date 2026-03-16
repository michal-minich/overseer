import { Codex } from '@openai/codex-sdk';

const SMOKE_TIMEOUT_MS = parseTimeoutMs(process.env.SMOKE_CODEX_TIMEOUT_MS);
const codex = new Codex();
const thread = codex.startThread({ workingDirectory: process.cwd() });
const controller = new AbortController();
const timeout = setTimeout(() => {
  controller.abort();
}, SMOKE_TIMEOUT_MS);

try {
  const turn = await thread.run('Reply with exactly: SUBSCRIPTION_OK', {
    signal: controller.signal,
  });
  const response = (turn.finalResponse || '').trim();
  if (response !== 'SUBSCRIPTION_OK') {
    throw new Error(`Unexpected smoke response: ${JSON.stringify(response)}`);
  }

  console.log(response);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (controller.signal.aborted) {
    console.error(`smoke:codex timed out after ${SMOKE_TIMEOUT_MS}ms`);
    process.exitCode = 1;
  } else {
    console.error(`smoke:codex failed: ${message}`);
    process.exitCode = 1;
  }
} finally {
  clearTimeout(timeout);
}

function parseTimeoutMs(rawValue) {
  const parsed = Number.parseInt(rawValue || '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 15_000;
  }

  return parsed;
}
