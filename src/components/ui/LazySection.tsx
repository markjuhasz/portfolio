"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const ROOT_MARGIN_PX = 120;

function isInExpandedViewport(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return (
    rect.top < window.innerHeight + ROOT_MARGIN_PX &&
    rect.bottom > -ROOT_MARGIN_PX
  );
}

export function LazySection({
  children,
  className = "",
  minHeight = "200px",
}: {
  children: ReactNode;
  className?: string;
  minHeight?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let done = false;

    const reveal = () => {
      if (done) return;
      done = true;
      setVisible(true);
      window.dispatchEvent(new CustomEvent("lazysection:visible"));
    };

    if (isInExpandedViewport(el)) {
      reveal();
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          reveal();
          observer.disconnect();
        }
      },
      { rootMargin: `${ROOT_MARGIN_PX}px`, threshold: 0 },
    );

    observer.observe(el);

    const fallback = window.setTimeout(reveal, 2500);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, []);

  return (
    <div ref={ref} className={className} style={{ minHeight }}>
      {visible ? children : null}
    </div>
  );
}
