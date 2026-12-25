/** Any address the app doesn't know. */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from './Logo';
import './workspace/theme.css';

export default function NotFoundPage() {
  const { pathname } = useLocation();
  useEffect(() => { document.title = 'Page not found · OpenTriage'; }, []);
  return (
    <div className="ot min-h-screen" data-text="15" data-density="comfortable">
      <header className="ctx flex items-center gap-3 px-6">
        <Link to="/" className="flex items-center gap-2"><Logo size="sm" /><span className="fs-14 font-semibold">OpenTriage</span></Link>
      </header>
      <main className="max-w-2xl mx-auto px-6 py-8">
        <section className="card p-10 text-center">
          <h1 className="fs-19 font-semibold">Page not found</h1>
          <p className="fs-14 text-[var(--muted)] mt-1 break-words">There is nothing at {pathname}. The link may be old or mistyped.</p>
          <Link to="/" className="inline-block mt-4 fs-14 text-[var(--link)] hover:underline">Go to the home page</Link>
        </section>
      </main>
    </div>
  );
}
