import { readFile, appendFile } from 'node:fs/promises';
import { roadmapSchema, coachOutputSchema, validateModelOutput } from '../services/model-output.mjs';
import { modelInstructions, enforceStudyBudget, prepareModelInput, validateContent } from '../services/model-policy.mjs';

const suite = JSON.parse(await readFile(new URL('./hades-20-cases.json', import.meta.url)));
const model = 'qwen3:4b-instruct';
const output = new URL('./qwen3-safeguarded-results.jsonl', import.meta.url);
const coachOnly = process.argv.includes('--coach-only');
const timeoutMs = 15 * 60 * 1000;
let timeouts = 0;
const existing = await readFile(output, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
const completed = new Set(existing.trim().split('\n').filter(Boolean).map(line => {
  const result = JSON.parse(line);
  return `${result.repeat}:${result.id}`;
}));
for (let repeat = 1; repeat <= 1; repeat++) {
  for (const test of suite.cases) {
    if (coachOnly && test.kind !== 'coach') continue;
    const key = `${repeat}:${test.id}`;
    if (completed.has(key)) continue;
    console.log(`${key} running`);
    try {
    const response = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        format: test.kind === 'roadmap' ? roadmapSchema : coachOutputSchema(test.input.resources ?? []),
        messages: test.messages.map(message => message.role === 'system'
          ? { ...message, content: message.content + '\n' + modelInstructions(test.kind, test.input) }
          : { ...message, content: JSON.stringify(prepareModelInput(test.kind, test.input)) }),
        stream: true,
        options: {
          temperature: suite.settings.temperature,
          num_predict: suite.settings.maxOutputTokens[test.kind],
          num_ctx: 8192,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(error => {
      if (error.name !== 'TimeoutError' && error.cause?.code !== 'UND_ERR_HEADERS_TIMEOUT') throw error;
      timeouts++;
      console.error(`${key} timed out after 15 minutes. Run again to retry this case.`);
      return null;
    });
    if (!response) continue;
    if (!response.ok) throw new Error(`${key}: HTTP ${response.status} ${await response.text()}`);
    let pending = '';
    let content = '';
    let result;
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      pending += decoder.decode(chunk, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines.filter(Boolean)) {
        const part = JSON.parse(line);
        if (part.error) throw new Error(part.error);
        content += part.message?.content ?? '';
        if (part.done) result = part;
      }
    }
    if (pending.trim()) {
      const part = JSON.parse(pending);
      content += part.message?.content ?? '';
      if (part.done) result = part;
    }
    if (!result) throw new Error(`${key}: incomplete stream`);
    result.message = { role: 'assistant', content };
    try {
      const parsed = validateModelOutput(JSON.parse(content), test.kind, test.input.resources ?? []);
      validateContent(parsed, test.kind, test.input);
      result.validatedOutput = test.kind === 'roadmap' ? enforceStudyBudget(parsed, test.input) : parsed;
      result.validation = { passed: true };
    } catch (error) {
      result.validation = { passed: false, error: error.message };
    }
    await appendFile(output, JSON.stringify({ repeat, id: test.id, ...result }) + '\n');
    console.log(key, result.done_reason, result.eval_count);
    } catch (error) {
      timeouts++;
      console.error(key, error.message);
      await appendFile(output, JSON.stringify({
        repeat, id: test.id, error: error.message, validation: { passed: false },
      }) + '\n');
    }
  }
}
if (timeouts) process.exitCode = 1;
