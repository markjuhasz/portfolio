import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  h1: ({ children, ...props }) => (
    <h1
      className="mt-8 border-b border-border/40 pb-2 text-2xl font-semibold tracking-tight text-foreground first:mt-0"
      {...props}
    >
      {children}
    </h1>
  ),
  h2: ({ children, ...props }) => (
    <h2
      className="mt-6 text-xl font-semibold tracking-tight text-foreground first:mt-0"
      {...props}
    >
      {children}
    </h2>
  ),
  h3: ({ children, ...props }) => (
    <h3 className="mt-4 text-lg font-medium text-foreground" {...props}>
      {children}
    </h3>
  ),
  p: ({ children, ...props }) => (
    <p className="mt-3 leading-relaxed text-foreground" {...props}>
      {children}
    </p>
  ),
  ul: ({ children, ...props }) => (
    <ul className="mt-3 list-disc space-y-1 pl-5 text-foreground" {...props}>
      {children}
    </ul>
  ),
  ol: ({ children, ...props }) => (
    <ol className="mt-3 list-decimal space-y-1 pl-5 text-foreground" {...props}>
      {children}
    </ol>
  ),
  li: ({ children, ...props }) => (
    <li className="leading-relaxed" {...props}>
      {children}
    </li>
  ),
  blockquote: ({ children, ...props }) => (
    <blockquote
      className="mt-3 border-l-2 border-border/55 pl-4 text-foreground/90 italic"
      {...props}
    >
      {children}
    </blockquote>
  ),
  a: ({ children, href, ...props }) => (
    <a
      href={href}
      className="text-sky-400 underline-offset-2 hover:text-sky-300 hover:underline"
      {...props}
    >
      {children}
    </a>
  ),
  code: ({ className, children, ...props }) => {
    const isFencedBlock = Boolean(className?.startsWith("language-"));
    if (!isFencedBlock) {
      return (
        <code
          className="rounded bg-muted/90 px-1.5 py-0.5 text-[0.9em] text-sky-200"
          {...props}
        >
          {children}
        </code>
      );
    }
    return (
      <code
        className={`block text-[13px] text-foreground ${className ?? ""}`}
        {...props}
      >
        {children}
      </code>
    );
  },
  pre: ({ children, ...props }) => (
    <pre
      className="mt-3 overflow-x-auto rounded-md border border-border/40 bg-background p-3"
      {...props}
    >
      {children}
    </pre>
  ),
  hr: () => <hr className="my-8 border-border/40" />,
  table: ({ children, ...props }) => (
    <div className="my-4 overflow-x-auto rounded-md border border-border/40">
      <table className="w-full border-collapse text-left text-sm text-foreground" {...props}>
        {children}
      </table>
    </div>
  ),
  thead: ({ children, ...props }) => (
    <thead className="bg-card/80 text-foreground" {...props}>
      {children}
    </thead>
  ),
  th: ({ children, ...props }) => (
    <th className="border-b border-border/40 px-3 py-2 font-medium" {...props}>
      {children}
    </th>
  ),
  td: ({ children, ...props }) => (
    <td className="border-b border-border/30 px-3 py-2 align-top" {...props}>
      {children}
    </td>
  )
};

export function DocumentMarkdown({ content }: { content: string }) {
  return (
    <article className="min-w-0 text-sm">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </article>
  );
}
