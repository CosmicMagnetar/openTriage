/** Shared shell for the public privacy and data-deletion pages. */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Logo from './Logo';

export const REPO_URL = 'https://github.com/CosmicMagnetar/openTriage';

export function LegalPage({ title, updated, children }) {
  useEffect(() => { document.title = `${title} · OpenTriage`; window.scrollTo(0, 0); }, [title]);
  return (
    <div className="ot min-h-screen" data-text="15" data-density="comfortable">
      <header className="ctx flex items-center gap-3 px-6">
        <Link to="/" className="flex items-center gap-2"><Logo size="sm" /><span className="fs-14 font-semibold">OpenTriage</span></Link>
      </header>
      <main className="max-w-2xl mx-auto px-6 py-10 space-y-8 fs-14 text-[var(--text-2)] leading-relaxed">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text)]">{title}</h1>
          <p className="fs-12-5 text-[var(--muted)] mt-1">Last updated {updated}</p>
        </div>
        {children}
      </main>
    </div>
  );
}

export function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="fs-16 font-semibold text-[var(--text)]">{title}</h2>
      {children}
    </section>
  );
}

export const List = ({ children }) => <ul className="list-disc pl-5 space-y-1.5">{children}</ul>;

export function A({ href, children }) {
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-[var(--link)] hover:underline">{children}</a>;
}
