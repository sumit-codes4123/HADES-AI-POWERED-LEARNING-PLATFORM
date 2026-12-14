import { readFile, writeFile } from 'node:fs/promises';
import { validateModelOutput } from '../services/model-output.mjs';
import { validateContent, enforceStudyBudget } from '../services/model-policy.mjs';

// Recheck saved raw generations with the final backend validators, without model calls.
const suite = JSON.parse(await readFile(new URL('./hades-20-cases.json', import.meta.url)));
const rows = (await readFile(new URL('./qwen3-safeguarded-results.jsonl', import.meta.url), 'utf8'))
  .trim().split('\n').filter(Boolean).map(JSON.parse);
const cases = suite.cases.map(test => {
  const row = rows.findLast(row => row.id === test.id);
  if (!row?.message?.content) return { id: test.id, accepted: false, error: row?.error ?? 'Pending' };
  try {
    const value = validateModelOutput(JSON.parse(row.message.content), test.kind, test.input.resources ?? []);
    validateContent(value, test.kind, test.input);
    const output = test.kind === 'roadmap' ? enforceStudyBudget(value, test.input) : value;
    return { id: test.id, accepted: true, output };
  } catch (error) {
    return { id: test.id, accepted: false, error: error.message };
  }
});
const report = {
  generated: rows.filter(row => row.message?.content).length,
  accepted: cases.filter(row => row.accepted).length,
  note: 'Backend acceptance is not a factual-quality score. Content review is required before activation.',
  cases,
};
await writeFile(new URL('./qwen3-safeguarded-validation.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ generated: report.generated, accepted: report.accepted, rejected: cases.filter(row => !row.accepted) }));
if (report.generated !== suite.cases.length || report.accepted !== suite.cases.length) process.exitCode = 1;
