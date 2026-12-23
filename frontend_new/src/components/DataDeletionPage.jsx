/** How to delete an account, and the confirmation shown after it is done. */
import { Link, useSearchParams } from 'react-router-dom';
import useAuthStore from '../stores/authStore';
import { GITHUB_LOGIN_URL } from '../lib/config';
import { A, LegalPage, List, REPO_URL, Section } from './legal';

const GITHUB_APPS = 'https://github.com/settings/applications';

export default function DataDeletionPage() {
  const user = useAuthStore((s) => s.user);
  const [params] = useSearchParams();
  const done = !user && params.get('done');
  return (
    <LegalPage title="Delete your data" updated="23 December 2026">
      {done && (
        <section role="status" className="card p-4 space-y-1">
          <p className="font-semibold text-[var(--text)]">Your account and its data were deleted.</p>
          {done === 'all'
            ? <p>OpenTriage's access to your GitHub was removed too.</p>
            : <p>We could not confirm that GitHub removed OpenTriage's access. Please check <A href={GITHUB_APPS}>your authorized apps on GitHub</A> and revoke OpenTriage if it is listed.</p>}
        </section>
      )}

      {!done && (
        <Section title="How to delete it">
          <ol className="list-decimal pl-5 space-y-1.5">
            <li>{user
              ? <Link to="/dashboard/settings#delete" className="text-[var(--link)] hover:underline">Open Settings</Link>
              : <><a href={GITHUB_LOGIN_URL} className="text-[var(--link)] hover:underline">Sign in with GitHub</a>, then open Settings</>} and go to <strong>Delete account</strong>.</li>
            <li>Type your GitHub username and press <strong>Delete my account</strong>.</li>
          </ol>
          <p>It happens straight away and cannot be undone.</p>
        </Section>
      )}

      <Section title="What gets deleted">
        <List>
          <li>Your account and GitHub access token. We also ask GitHub to remove OpenTriage's access.</li>
          <li>Your goals, saved items, programs, notes, profile settings and AI key.</li>
          <li>Repositories you track and the copies of their issues and pull requests.</li>
          <li>Recorded activity under your username, and cached GitHub answers made for you.</li>
          <li>Messages, mentor profiles and shared resources from older versions. Conversations you took part in are removed for the other person too.</li>
          <li>Preferences and drafts in the browser you delete from. For other browsers, clear this site's data there.</li>
        </List>
      </Section>

      <Section title="What stays">
        <List>
          <li>Everything on GitHub: your comments, issues, pull requests and repositories.</li>
          <li>Public GitHub data about repositories, which may mention your username.</li>
          <li>Backups and logs kept by our hosting services, until those services remove them.</li>
        </List>
      </Section>

      <Section title="If you cannot sign in">
        <p><A href={`${REPO_URL}/security/advisories/new`}>Send a private report</A> from the GitHub account you used, and we will delete it for you. You can also revoke OpenTriage in <A href={GITHUB_APPS}>your GitHub settings</A>, which ends its access at once.</p>
      </Section>
    </LegalPage>
  );
}
