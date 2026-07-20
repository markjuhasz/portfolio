"use client";

import Lottie, { type LottieRefCurrentProps } from "lottie-react";
import { useEffect, useRef, useState } from "react";
import type { PictogramVariant } from "@/components/animated/pictogram-paths";
import { CLAUDE_LOTTIES } from "@/lib/claude-assets";
import { recolorLottieForDarkBg } from "@/lib/recolor-lottie";
import type { LottieAnimationData } from "@/types/lottie";

type Size = "small" | "medium" | "large";

const SIZE_PX: Record<Size, number> = {
  small: 56,
  medium: 88,
  large: 112,
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Pictogram({
  variant,
  size = "medium",
  className = "",
}: {
  variant: PictogramVariant;
  size?: Size;
  className?: string;
}) {
  const asset = CLAUDE_LOTTIES[variant];
  const px = SIZE_PX[size];
  const lottieRef = useRef<LottieRefCurrentProps>(null);
  const [animationData, setAnimationData] = useState<LottieAnimationData | null>(
    null,
  );
  const [showFallback, setShowFallback] = useState(true);
  const reducedMotion = prefersReducedMotion();

  useEffect(() => {
    if (reducedMotion) return;

    let cancelled = false;

    fetch(asset.lottiePath)
      .then((res) => {
        if (!res.ok) throw new Error(`Lottie ${res.status}`);
        return res.json() as Promise<LottieAnimationData>;
      })
      .then((raw) => {
        if (cancelled) return;
        setAnimationData(recolorLottieForDarkBg(raw));
      })
      .catch(() => {
        if (!cancelled) setAnimationData(null);
      });

    return () => {
      cancelled = true;
    };
  }, [asset.lottiePath, reducedMotion]);

  const handleLottieLoaded = () => {
    setShowFallback(false);
    lottieRef.current?.play();
  };

  if (reducedMotion || !animationData) {
    return (
      <div
        className={`pictogram-media ${className}`.trim()}
        style={{ width: px, height: px }}
        aria-hidden
        title={asset.name}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={asset.fallbackUrl}
          alt=""
          width={px}
          height={px}
          className="pictogram-fallback h-full w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`pictogram-media ${className}`.trim()}
      style={{ width: px, height: px }}
      aria-hidden
      title={asset.name}
    >
      {showFallback ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={asset.fallbackUrl}
          alt=""
          width={px}
          height={px}
          className="pictogram-fallback absolute inset-0 h-full w-full object-contain"
        />
      ) : null}
      <Lottie
        lottieRef={lottieRef}
        animationData={animationData}
        loop
        autoplay
        onDOMLoaded={handleLottieLoaded}
        className="pictogram-lottie absolute inset-0 h-full w-full"
        style={{ width: px, height: px }}
        rendererSettings={{
          preserveAspectRatio: "xMidYMid meet",
          progressiveLoad: false,
        }}
      />
    </div>
  );
}
