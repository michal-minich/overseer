import 'dotenv/config';
import { Agent, run } from '@openai/agents';

if (!process.env.OPENAI_API_KEY) {
  console.error('OPENAI_API_KEY is not set');
  process.exit(1);
}

const agent = new Agent({
  name: 'Assistant',
  instructions: 'Reply with exactly API_OK',
});

const result = await run(agent, 'Reply with exactly API_OK');
console.log(String(result.finalOutput || '').trim());
