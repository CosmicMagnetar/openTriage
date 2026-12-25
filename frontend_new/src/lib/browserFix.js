const request = ({ task, source, example }) => `Task: ${task}\nFailing case: ${example}\nCode:\n${source}`;

// Plain code with one worked example. Asking this small model for JSON gave
// broken JSON, or only the function body, and more wrong fixes.
const LESSON = [
  { role: 'system', content: 'You fix one small bug in a code snippet. Reply with the complete corrected snippet only, from its first line to its last, including the function line. No explanation, no JSON. Handle every case the task mentions.' },
  { role: 'user', content: request({
    task: 'first() must return null for an empty list',
    example: 'first([]) returns undefined, expected null.',
    source: 'function first(list) {\n  return list[0];\n}',
  }) },
  { role: 'assistant', content: 'function first(list) {\n  if (list.length === 0) return null;\n  return list[0];\n}' },
];

// Only use an already installed model. Never start a download or a paid fallback.
export async function browserFix({ task, source, example }) {
  const signal = AbortSignal.timeout(30000);
  const session = await globalThis.LanguageModel.create({ signal, initialPrompts: LESSON });
  try {
    const output = await session.prompt(request({ task, source, example }), { signal });
    const fenced = output.match(/```[^\n]*\n([\s\S]*?)\n?```/);
    const code = (fenced ? fenced[1] : output).trim();
    if (!code || code === source.trim()) throw new Error('No change suggested');
    return { code };
  } finally {
    session.destroy();
  }
}
