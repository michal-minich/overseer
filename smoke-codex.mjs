import { Codex } from '@openai/codex-sdk';

const codex = new Codex();
const thread = codex.startThread({ workingDirectory: process.cwd() });
const turn = await thread.run('Reply with exactly: SUBSCRIPTION_OK');
console.log((turn.finalResponse || '').trim());
