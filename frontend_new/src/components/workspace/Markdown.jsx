import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ExtLink } from './ui';

/**
 * Markdown written by a model. Raw HTML is not rendered, and images are shown
 * as text: loading one would let text hidden in a repo send data to its host.
 */
const components = {
  a: ({ href, children }) => (/^https?:\/\//.test(href ?? '') ? <ExtLink href={href} className="text-[var(--link)]">{children}</ExtLink> : <span>{children}</span>),
  img: ({ alt }) => <span className="text-[var(--muted)]">[image{alt ? `: ${alt}` : ''}]</span>,
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>,
  h1: ({ children }) => <h3 className="fs-14 font-semibold mt-3 mb-1">{children}</h3>,
  h2: ({ children }) => <h3 className="fs-14 font-semibold mt-3 mb-1">{children}</h3>,
  h3: ({ children }) => <h4 className="fs-13 font-semibold mt-3 mb-1">{children}</h4>,
  pre: ({ children }) => <pre className="mono fs-12 my-2 p-3 rounded-md bg-[var(--inset)] border border-[var(--line-soft)] overflow-x-auto">{children}</pre>,
  code: ({ children }) => <code className="mono">{children}</code>,
  table: ({ children }) => <div className="overflow-x-auto my-2"><table className="fs-12-5 [&_td]:border [&_th]:border [&_td]:border-[var(--line)] [&_th]:border-[var(--line)] [&_td]:px-2 [&_th]:px-2 [&_td]:py-1 [&_th]:py-1">{children}</table></div>,
};

/** Memoised: only the reply being streamed is parsed again. */
export default memo(function Markdown({ children }) {
  return (
    <div className="[overflow-wrap:anywhere]">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{children}</ReactMarkdown>
    </div>
  );
});
