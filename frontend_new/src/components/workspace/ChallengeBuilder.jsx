import { useState } from 'react';
import { Input, Textarea } from './ui';

export default function ChallengeBuilder() {
  const [repo, setRepo] = useState('');
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');
  const [rules, setRules] = useState('');
  const valid = /^[a-z\d][a-z\d-]{0,38}\/[\w.-]{1,100}$/i.test(repo) && !/\/\.{1,2}$/.test(repo);
  const body = `## Open-source challenge\nDue by ${deadline} at 23:59 UTC\n\n${rules.trim()}\n\nComment here to find teammates. Link your pull request and include the test command and result.`;
  const ready = valid && title.trim() && rules.trim() && deadline >= new Date().toISOString().slice(0, 10);
  return (
    <details className="card p-4 my-4">
      <summary className="cursor-pointer font-semibold">Draft a contributor challenge</summary>
      <div className="mt-3 grid gap-3">
        <p>Review the issue on GitHub before publishing. Add the opentriage-challenge label so contributors can find it.</p>
        <label>Repository<Input className="w-full" placeholder="owner/repo" value={repo} onChange={e => setRepo(e.target.value)} /></label>
        {repo && !valid && <p role="alert">Use owner/repo.</p>}
        <label>Challenge title<Input className="w-full" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label>Deadline at 23:59 UTC<Input type="date" className="w-full" min={new Date().toISOString().slice(0, 10)} value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
        <label>Rules and acceptance tests<Textarea className="w-full" rows={4} maxLength={800} placeholder="Describe the fix, difficulty, eligibility, team size, rewards and how to run the tests." value={rules} onChange={e => setRules(e.target.value)} /></label>
        {ready && <a className="underline" target="_blank" rel="noopener noreferrer" href={`https://github.com/${repo}/issues/new?${new URLSearchParams({ title: title.trim(), body })}`}>Review on GitHub</a>}
      </div>
    </details>
  );
}
