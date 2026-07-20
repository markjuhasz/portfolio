import type { SectionBlock } from "@/content/case-studies";

function FigurePlaceholder({
  alt,
  caption,
  layout = "inline",
}: {
  alt: string;
  caption: string;
  layout?: "inline" | "wide" | "full";
}) {
  const layoutClass =
    layout === "full"
      ? "article-full"
      : layout === "wide"
        ? "article-wide"
        : "article-content";

  return (
    <figure className={layoutClass}>
      <div
        className="figure-placeholder"
        role="img"
        aria-label={alt}
      />
      <figcaption className="figure-caption">{caption}</figcaption>
    </figure>
  );
}

export function CaseStudyBlocks({ blocks }: { blocks: SectionBlock[] }) {
  return (
    <div className="article-blocks">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "lead":
            return (
              <p key={i} className="article-lead article-content">
                {block.text}
              </p>
            );
          case "paragraph":
            return (
              <p key={i} className="article-body article-content">
                {block.text}
              </p>
            );
          case "list":
            return (
              <div key={i} className="article-content">
                {block.title ? (
                  <p className="article-list-title">{block.title}</p>
                ) : null}
                <ul className="article-list">
                  {block.items.map((item, j) => (
                    <li key={j}>{item}</li>
                  ))}
                </ul>
              </div>
            );
          case "pullquote":
            return (
              <blockquote key={i} className="article-pullquote article-wide">
                <p>&ldquo;{block.text}&rdquo;</p>
                {block.attribution ? (
                  <footer>— {block.attribution}</footer>
                ) : null}
              </blockquote>
            );
          case "metrics":
            return (
              <div key={i} className="article-metrics article-wide">
                {block.items.map((m, j) => (
                  <div key={j} className="article-metric">
                    <span className="article-metric-value">{m.value}</span>
                    <span className="article-metric-label">{m.label}</span>
                  </div>
                ))}
              </div>
            );
          case "figure":
            return (
              <FigurePlaceholder
                key={i}
                alt={block.alt}
                caption={block.caption}
                layout={block.layout}
              />
            );
          case "callout":
            return (
              <aside key={i} className="article-callout article-content">
                {block.title ? (
                  <p className="article-callout-title">{block.title}</p>
                ) : null}
                <p>{block.text}</p>
              </aside>
            );
          case "divider":
            return <hr key={i} className="article-divider article-content" />;
          default:
            return null;
        }
      })}
    </div>
  );
}
