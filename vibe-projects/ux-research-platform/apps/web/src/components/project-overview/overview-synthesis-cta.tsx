import Link from "next/link";
import { Sparkles } from "lucide-react";

import { cn } from "@web/lib/utils";

type Props = {
  base: string;
  disabled: boolean;
};

const primaryCtaClass = cn(
  "inline-flex h-9 min-w-[200px] items-center justify-center rounded-md border-0 bg-primary-gradient px-4 text-sm font-medium text-primary-gradient-foreground shadow-none transition-all outline-none hover:opacity-95 focus-visible:ring-2 focus-visible:ring-ring/55 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px"
);

export function OverviewSynthesisCta({ base, disabled }: Props) {
  return (
    <div className="rounded-lg bg-card/50 p-5 ring-1 ring-border/25">
      <div className="flex flex-col items-center text-center sm:flex-row sm:items-start sm:text-left sm:gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary ring-1 ring-primary/20">
          <Sparkles className="size-6" aria-hidden />
        </div>
        <div className="mt-4 min-w-0 flex-1 sm:mt-0">
          <h3 className="text-sm font-semibold text-foreground">
            Ready to synthesize?
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Run synthesis to create observations, surface themes, and feed your
            deliverables and README.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            {disabled ? (
              <span
                className="inline-flex h-9 min-w-[200px] cursor-not-allowed items-center justify-center rounded-md border border-border/35 bg-muted/40 px-4 text-sm font-medium text-muted-foreground"
                role="status"
              >
                Synthesis disabled (restricted mode)
              </span>
            ) : (
              <Link href={`${base}/synthesis`} className={primaryCtaClass}>
                Open synthesis
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
