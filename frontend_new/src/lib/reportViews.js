/** Other ways to use a report: things to tick off, and a question for the person's own harness. */
const KEY = 'ot:report-checks';
const KEEP = 20;

/** Steps, problems and tests as one list. Ids are positions, so ticks can be saved without the report's text. */
export function checklist(report) {
  return [
    { title: 'Steps', items: report.steps.map((s, i) => ({ id: `s${i}`, text: s.text, path: s.path })) },
    { title: 'Problems to check', items: report.findings.map((f, i) => ({ id: `f${i}`, text: f.title, path: f.evidence[0]?.path })) },
    { title: 'Tests to write', items: report.tests.map((text, i) => ({ id: `t${i}`, text })) },
  ].filter((g) => g.items.length);
}

/** A new run of the report starts a new list: its items may differ. */
const idOf = (data) => `${data.repo}|${data.kind}${data.number ?? ''}|${data.generatedAt}`.toLowerCase();
function readAll() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => Array.isArray(x?.done)) : [];
  } catch { return []; }
}

export const readChecks = (data) => readAll().find((x) => x.id === idOf(data))?.done ?? [];
export function saveChecks(data, done) {
  const id = idOf(data);
  try {
    localStorage.setItem(KEY, JSON.stringify([{ id, done }, ...readAll().filter((x) => x.id !== id)].slice(0, KEEP)));
  } catch { /* storage is full or blocked: the ticks last until the page closes */ }
}

/** The same question for a harness, with what the report says. Fills Workshop's message box; nothing is sent. */
export function askTask(data, question) {
  const { report: r } = data;
  const about = `${data.repo}${data.number ? `#${data.number}` : ''}`;
  const problems = r.findings.slice(0, 5).map((f) => `- ${f.title} (${f.evidence[0].path}:${f.evidence[0].start})`);
  return [
    question.trim() || 'Explain this report simply, then ask me one question to check that I understood it.',
    `It is about a report on ${about} at commit ${data.sha.slice(0, 7)}. An AI wrote the report, so check it against the code in this folder. Explain and name files and lines. Do not change any files.`,
    `What the report says:\n${r.summary}${problems.length ? `\n${problems.join('\n')}` : ''}`,
  ].join('\n\n');
}
