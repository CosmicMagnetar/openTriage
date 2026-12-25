/** What OpenTriage stores. Keep in step with backend-ts/src/lib/account/delete.ts. */
import { Link } from 'react-router-dom';
import { A, LegalPage, List, REPO_URL, Section } from './legal';

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="23 December 2026">
      <p>OpenTriage is an open-source project, not a company. It has no ads and no analytics, and it does not sell data. You can <A href={REPO_URL}>read the code</A>.</p>

      <Section title="What we store">
        <List>
          <li><strong>Your GitHub identity:</strong> user ID, username and avatar link.</li>
          <li><strong>A GitHub access token:</strong> it lets OpenTriage read and act on GitHub as you. It is encrypted before it is stored in our database. Remove it at any time by <Link to="/data-deletion" className="text-[var(--link)] hover:underline">deleting your account</Link>.</li>
          <li><strong>Your choices:</strong> workspace, goals, pull request rules, saved and hidden items, programs you joined and any notes on them, profile settings, and repositories you track.</li>
          <li><strong>Your learning notes:</strong> what you write about your own pull requests, and any review comments you sorted yourself. Only you can see them in OpenTriage, and they never appear on your public profile. They are not encrypted the way your access token is, so whoever runs the database could read them.</li>
          <li><strong>Copies of GitHub data:</strong> issues and pull requests from repositories you track, and recent GitHub answers kept to make pages load faster. If you use OpenTriage with private repositories, this can include their content.</li>
          <li><strong>Activity on tracked repositories:</strong> for example when an issue was claimed or closed, with the GitHub username involved.</li>
          <li><strong>Your own AI key, if you add one:</strong> stored encrypted. We only ever show you its last four characters.</li>
          <li><strong>Older features:</strong> accounts from earlier versions may still have messages, mentor profiles or shared resources.</li>
        </List>
      </Section>

      <Section title="What GitHub access we ask for">
        <p>GitHub will ask you to allow reading your email addresses, profile, organizations and projects, and <strong>reading and writing your repositories, including private ones</strong>. GitHub has no smaller permission that lets this kind of app comment, label and merge for you. OpenTriage does not store your email address, and it changes something on GitHub only when you press a button to do it.</p>
      </Section>

      <Section title="Where it is kept">
        <List>
          <li><strong>Turso</strong> hosts the database.</li>
          <li><strong>Hugging Face Spaces</strong> runs the server, which keeps a working copy of the database.</li>
          <li><strong>Vercel</strong> serves this website.</li>
          <li><strong>GitHub</strong> provides sign-in and the data you see.</li>
          <li><strong>Google Fonts</strong> serves the fonts, so Google receives your IP address.</li>
          <li><strong>Your AI provider</strong> receives the repository content you ask it to analyse, including source files, only if you add your own key. If you ask for a summary on the Learning page, it receives that pull request's title, folder names and review comments, never your notes, and the summary is not saved. If you ask a question about a report, it receives the question, the report and the files it cites, and the answer is not saved. We keep a finished repository, issue or pull request report for about a month so you can reopen it.</li>
          <li><strong>Your coding harness, if you use Workshop chat:</strong> messages go between your browser and a helper on your computer, not through our server. The harness sends them, and the code it reads, to its own provider.</li>
        </List>
        <p>These services may keep their own technical logs, such as IP addresses.</p>
      </Section>

      <Section title="In your browser">
        <p>Your browser keeps your sign-in, preferences, drafts and recent lists, including your learning notes, in local storage. A short-lived cookie protects the GitHub sign-in step. There are no tracking cookies.</p>
      </Section>

      <Section title="What other people can see">
        <p>Your public profile page is off until you turn it on in Settings. Comments and other actions you take on GitHub through OpenTriage are visible there like any others.</p>
      </Section>

      <Section title="How long we keep it">
        <p>Until you delete your account. Copies of GitHub answers stop being used after about a day or two, and AI reports after about a month. Both are cleared from time to time.</p>
      </Section>

      <Section title="Delete it or ask a question">
        <p><Link to="/data-deletion" className="text-[var(--link)] hover:underline">Delete your data</Link> yourself at any time. For questions, <A href={`${REPO_URL}/issues`}>open an issue</A>. For anything private, <A href={`${REPO_URL}/security/advisories/new`}>send a private report</A>.</p>
      </Section>
    </LegalPage>
  );
}
