export type PictogramVariant =
  | "intro"
  | "tier-1"
  | "tier-2"
  | "tier-3"
  | "timeline"
  | "terminal"
  | "project-a"
  | "project-b"
  | "project-c"
  | "project-d"
  | "project-e"
  | "detail";

type Size = "small" | "medium" | "large";

const sizes: Record<Size, number> = {
  small: 48,
  medium: 72,
  large: 96,
};

export function PictogramSvg({
  variant,
  size = "medium",
}: {
  variant: PictogramVariant;
  size?: Size;
}) {
  const dim = sizes[size];
  const common = { width: dim, height: dim, viewBox: "0 0 80 80", className: "pictogram-draw" };

  switch (variant) {
    case "intro":
      return (
        <svg {...common} aria-hidden>
          <line x1="40" y1="68" x2="40" y2="28" />
          <circle className="pictogram-node" cx="40" cy="20" r="4" />
          <line x1="40" y1="36" x2="24" y2="48" />
          <circle className="pictogram-node" cx="20" cy="52" r="3" />
        </svg>
      );
    case "tier-1":
      return (
        <svg {...common} aria-hidden>
          <line x1="40" y1="68" x2="40" y2="24" />
          <circle className="pictogram-node" cx="40" cy="16" r="4" />
          <line x1="40" y1="40" x2="22" y2="52" />
          <circle className="pictogram-node" cx="18" cy="56" r="3" />
          <line x1="40" y1="40" x2="58" y2="52" />
          <circle className="pictogram-node" cx="62" cy="56" r="3" />
        </svg>
      );
    case "tier-2":
      return (
        <svg {...common} aria-hidden>
          <line x1="40" y1="68" x2="40" y2="20" />
          <circle className="pictogram-node" cx="40" cy="12" r="4" />
          <line x1="40" y1="32" x2="18" y2="44" />
          <circle className="pictogram-node" cx="14" cy="48" r="3" />
          <line x1="40" y1="32" x2="62" y2="44" />
          <circle className="pictogram-node" cx="66" cy="48" r="3" />
          <line x1="40" y1="44" x2="28" y2="58" />
          <circle className="pictogram-node" cx="24" cy="64" r="3" />
          <line x1="40" y1="44" x2="52" y2="58" />
          <circle className="pictogram-node" cx="56" cy="64" r="3" />
        </svg>
      );
    case "tier-3":
      return (
        <svg {...common} aria-hidden>
          <line x1="40" y1="68" x2="40" y2="16" />
          <circle className="pictogram-node" cx="40" cy="8" r="4" />
          <line x1="40" y1="28" x2="14" y2="38" />
          <circle className="pictogram-node" cx="10" cy="42" r="3" />
          <line x1="40" y1="28" x2="66" y2="38" />
          <circle className="pictogram-node" cx="70" cy="42" r="3" />
          <line x1="40" y1="36" x2="22" y2="50" />
          <circle className="pictogram-node" cx="18" cy="54" r="3" />
          <line x1="40" y1="36" x2="58" y2="50" />
          <circle className="pictogram-node" cx="62" cy="54" r="3" />
          <line x1="40" y1="48" x2="30" y2="62" />
          <circle className="pictogram-node" cx="26" cy="68" r="3" />
          <line x1="40" y1="48" x2="50" y2="62" />
          <circle className="pictogram-node" cx="54" cy="68" r="3" />
          <line x1="14" y1="42" x2="8" y2="52" />
          <circle className="pictogram-node" cx="6" cy="56" r="2.5" />
          <line x1="66" y1="42" x2="72" y2="52" />
          <circle className="pictogram-node" cx="74" cy="56" r="2.5" />
        </svg>
      );
    case "timeline":
      return (
        <svg {...common} aria-hidden>
          <line x1="24" y1="12" x2="24" y2="68" />
          <circle className="pictogram-node" cx="24" cy="16" r="3" />
          <circle className="pictogram-node" cx="24" cy="32" r="3" />
          <circle className="pictogram-node" cx="24" cy="48" r="3" />
          <circle className="pictogram-node" cx="24" cy="64" r="3" />
          <line x1="24" y1="16" x2="52" y2="24" />
          <line x1="24" y1="32" x2="58" y2="36" />
          <line x1="24" y1="48" x2="48" y2="52" />
          <line x1="24" y1="64" x2="54" y2="60" />
        </svg>
      );
    case "terminal":
      return (
        <svg {...common} aria-hidden>
          <rect x="12" y="16" width="56" height="48" rx="6" stroke="var(--pictogram-stroke)" fill="none" strokeWidth="1.5" />
          <circle className="pictogram-node" cx="24" cy="40" r="4" />
          <line x1="34" y1="40" x2="58" y2="40" />
          <line x1="34" y1="48" x2="50" y2="48" />
        </svg>
      );
    case "project-a":
      return (
        <svg {...common} aria-hidden>
          <path d="M20 56 L40 20 L60 56 Z" />
          <circle className="pictogram-node" cx="40" cy="28" r="3" />
        </svg>
      );
    case "project-b":
      return (
        <svg {...common} aria-hidden>
          <rect x="16" y="20" width="48" height="40" rx="4" />
          <line x1="24" y1="32" x2="56" y2="32" />
          <line x1="24" y1="44" x2="48" y2="44" />
        </svg>
      );
    case "project-c":
      return (
        <svg {...common} aria-hidden>
          <line x1="20" y1="60" x2="60" y2="60" />
          <line x1="28" y1="60" x2="28" y2="24" />
          <line x1="52" y1="60" x2="52" y2="32" />
          <circle className="pictogram-node" cx="28" cy="20" r="3" />
        </svg>
      );
    case "project-d":
      return (
        <svg {...common} aria-hidden>
          <circle cx="40" cy="40" r="22" />
          <line x1="40" y1="40" x2="40" y2="24" />
          <line x1="40" y1="40" x2="52" y2="46" />
          <circle className="pictogram-node" cx="40" cy="18" r="3" />
        </svg>
      );
    case "project-e":
      return (
        <svg {...common} aria-hidden>
          <line x1="16" y1="20" x2="64" y2="20" />
          <line x1="16" y1="36" x2="48" y2="36" />
          <line x1="16" y1="52" x2="56" y2="52" />
          <circle className="pictogram-node" cx="12" cy="20" r="3" />
        </svg>
      );
    case "detail":
    default:
      return (
        <svg {...common} aria-hidden>
          <line x1="40" y1="68" x2="40" y2="22" />
          <circle className="pictogram-node" cx="40" cy="14" r="4" />
          <line x1="40" y1="38" x2="20" y2="50" />
          <line x1="40" y1="38" x2="60" y2="50" />
        </svg>
      );
  }
}
