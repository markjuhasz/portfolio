"use client";

import { useMemo } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CitationSourcePill } from "@web/components/citation-source-pill";
import type { ProjectChatSource } from "@web/components/project-chat-sources-context";
import {
  buildRefKeyToCitationIndex1Based,
  replaceBracketRegistryRefsWithCitations
} from "@web/lib/chat-markdown-registry-refs";
import { transformChatMarkdownUrl } from "@web/lib/chat-markdown-url-transform";

const UX_CITE_PREFIX = "uxcite:";

/**
 * Each `[n]` becomes a `uxcite:n` link. Adjacent markers merge into one link (`uxcite:1,2,3`)
 * so the pill can show one session label + `+x` for the rest.
 */
function replaceCitationMarkers(segment: string): string {
  return segment.replace(/\[(\d+)\]/g, (_, d: string) => {
    return `[\u200B](${UX_CITE_PREFIX}${d})`;
  });
}

/** Merge consecutive `[\u200B](uxcite:n)` into `[\u200B](uxcite:n,m,…)`. */
function mergeAdjacentCitationLinks(segment: string): string {
  let s = segment;
  const re = /\[\u200B\]\(uxcite:([\d,]+)\)\[\u200B\]\(uxcite:(\d+)\)/;
  while (re.test(s)) {
    s = s.replace(
      re,
      (_m, nums: string, next: string) => `[\u200B](${UX_CITE_PREFIX}${nums},${next})`
    );
  }
  return s;
}

function preprocessAssistantCitationSegment(
  segment: string,
  refToCitation1Based: Map<string, number>
): string {
  let s = replaceBracketRegistryRefsWithCitations(segment, refToCitation1Based);
  s = replaceCitationMarkers(s);
  s = mergeAdjacentCitationLinks(s);
  return s;
}

/** Skip fenced ``` blocks so literal [n] / registry refs in code examples stay untouched. */
function preprocessAssistantCitations(
  content: string,
  sources: ProjectChatSource[]
): string {
  const refMap = buildRefKeyToCitationIndex1Based(sources);
  const fenceRe = /```[\s\S]*?```/g;
  let last = 0;
  let out = "";
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(content)) !== null) {
    out += preprocessAssistantCitationSegment(content.slice(last, m.index), refMap);
    out += m[0];
    last = m.index + m[0].length;
  }
  out += preprocessAssistantCitationSegment(content.slice(last), refMap);
  return out;
}

function createMarkdownComponents(opts: {
  citationSources?: ProjectChatSource[];
  contextLine: string;
}): Components {
  return {
    h1: ({ children, ...props }) => (
      <h1 className="mt-3 border-b border-border/35 pb-1 text-base font-semibold tracking-tight text-foreground first:mt-0" {...props}>
        {children}
      </h1>
    ),
    h2: ({ children, ...props }) => (
      <h2 className="mt-3 text-sm font-semibold tracking-tight text-foreground first:mt-0" {...props}>
        {children}
      </h2>
    ),
    h3: ({ children, ...props }) => (
      <h3 className="mt-2 text-sm font-medium text-foreground first:mt-0" {...props}>
        {children}
      </h3>
    ),
    p: ({ children, ...props }) => (
      <p className="mt-2 leading-relaxed text-foreground first:mt-0" {...props}>
        {children}
      </p>
    ),
    ul: ({ children, ...props }) => (
      <ul className="mt-2 list-disc space-y-1 pl-5 text-foreground first:mt-0" {...props}>
        {children}
      </ul>
    ),
    ol: ({ children, ...props }) => (
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-foreground first:mt-0" {...props}>
        {children}
      </ol>
    ),
    li: ({ children, ...props }) => (
      <li className="leading-relaxed [&>p]:mt-1 [&>p:first-child]:mt-0" {...props}>
        {children}
      </li>
    ),
    blockquote: ({ children, ...props }) => (
      <blockquote className="mt-2 border-l-2 border-border/55 pl-3 text-foreground/90 italic first:mt-0" {...props}>
        {children}
      </blockquote>
    ),
    a: ({ href, children, ...props }) => {
      const raw = typeof href === "string" ? href : "";
      const cite = raw.startsWith(UX_CITE_PREFIX)
        ? raw.slice(UX_CITE_PREFIX.length)
        : null;
      if (cite) {
        const indices = cite
          .split(",")
          .map(s => Number.parseInt(s.trim(), 10))
          .filter(n => Number.isFinite(n) && n > 0);
        const sources = opts.citationSources ?? [];
        const cited = indices
          .map(index1Based => ({
            index1Based,
            src: sources[index1Based - 1]
          }))
          .filter(
            (x): x is { index1Based: number; src: ProjectChatSource } =>
              Boolean(x.src)
          );
        if (cited.length > 0) {
          return (
            <CitationSourcePill
              messageSources={sources}
              cited={cited}
              contextLine={opts.contextLine}
            />
          );
        }
        // Never fail silently: show a small visible token so we can spot
        // when citation numbers exist but sources weren't provided/aligned.
        const n = indices[0];
        return (
          <span
            className="ml-0.5 inline-flex h-[1.125rem] min-h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-md border border-border/35 bg-muted/40 px-1 py-px align-super text-[10px] font-semibold tabular-nums leading-none text-muted-foreground"
            title={
              Number.isFinite(n)
                ? `Citation [${n}] could not be resolved to a source`
                : "Citation could not be resolved"
            }
            aria-label={
              Number.isFinite(n)
                ? `Unresolved citation ${n}`
                : "Unresolved citation"
            }
          >
            {Number.isFinite(n) ? n : "?"}
          </span>
        );
      }
      return (
        <a
          href={href}
          className="text-primary underline-offset-2 hover:underline"
          target="_blank"
          rel="noopener noreferrer"
          {...props}
        >
          {children}
        </a>
      );
    },
    strong: ({ children, ...props }) => (
      <strong className="font-semibold text-foreground" {...props}>
        {children}
      </strong>
    ),
    em: ({ children, ...props }) => (
      <em className="italic text-foreground/95" {...props}>
        {children}
      </em>
    ),
    del: ({ children, ...props }) => (
      <del className="text-muted-foreground line-through" {...props}>
        {children}
      </del>
    ),
    code: ({ className, children, ...props }) => {
      const isFencedBlock = Boolean(className?.startsWith("language-"));
      if (!isFencedBlock) {
        return (
          <code
            className="rounded bg-muted/90 px-1 py-px text-[0.92em] text-foreground/95"
            {...props}
          >
            {children}
          </code>
        );
      }
      return (
        <code className={`block text-[13px] text-foreground ${className ?? ""}`} {...props}>
          {children}
        </code>
      );
    },
    pre: ({ children, ...props }) => (
      <pre
        className="mt-2 overflow-x-auto rounded-md border border-border/40 bg-background/80 p-2.5 first:mt-0"
        {...props}
      >
        {children}
      </pre>
    ),
    hr: () => <hr className="my-3 border-border/40" />,
    table: ({ children, ...props }) => (
      <div className="my-2 overflow-x-auto rounded-md border border-border/40 first:mt-0">
        <table className="w-full border-collapse text-left text-[13px] text-foreground" {...props}>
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
      <th className="border-b border-border/40 px-2 py-1.5 font-medium" {...props}>
        {children}
      </th>
    ),
    td: ({ children, ...props }) => (
      <td className="border-b border-border/30 px-2 py-1.5 align-top" {...props}>
        {children}
      </td>
    ),
    input: ({ type, checked, ...props }) => {
      if (type === "checkbox") {
        return (
          <input
            type="checkbox"
            checked={checked}
            readOnly
            className="mr-1.5 align-middle"
            {...props}
          />
        );
      }
      return <input type={type} {...props} />;
    }
  };
}

export function ChatMarkdown({
  content,
  citationSources,
  contextLine = ""
}: {
  content: string;
  /** When non-empty, numeric [n] markers become citation pills (1-based indexes into this list). */
  citationSources?: ProjectChatSource[];
  contextLine?: string;
}) {
  const md = useMemo(() => {
    if (citationSources && citationSources.length > 0) {
      return preprocessAssistantCitations(content, citationSources);
    }
    return content;
  }, [content, citationSources]);

  const components = useMemo(
    () =>
      createMarkdownComponents({
        citationSources,
        contextLine
      }),
    [citationSources, contextLine]
  );

  return (
    <div className="min-w-0 text-sm leading-6 text-foreground [&>*:first-child]:mt-0">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={transformChatMarkdownUrl}
      >
        {md}
      </ReactMarkdown>
    </div>
  );
}
