"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Progressive scroll-reveal wrapper that renders visible SSR HTML by default
 * (never hiding content if scripts are disabled or reduced-motion is active)
 * and synchronizes `data-reveal` directly on the DOM element via
 * IntersectionObserver without extra React state cascades.
 */
export function ScrollReveal({
  children,
  className = "",
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const prefersReduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.classList.contains("beyu-reduce-motion");

    if (prefersReduced || typeof IntersectionObserver === "undefined") {
      el.dataset.reveal = "visible";
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      el.dataset.reveal = "visible";
      return;
    }

    el.dataset.reveal = "pending";
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            el.dataset.reveal = "visible";
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-reveal="ssr"
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`beyu-scroll-reveal ${className}`.trim()}
    >
      {children}
    </div>
  );
}
