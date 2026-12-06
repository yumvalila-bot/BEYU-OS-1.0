"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { PublicEcosystemItem } from "./public-navigation";

export type ActivePublicRoute =
  | "home"
  | "about"
  | "our-story"
  | "governance"
  | "ecosystem"
  | "sectors"
  | "innovation"
  | "noelia"
  | "foundation"
  | "family-office"
  | "news"
  | "contact"
  | "legal";

type MenuGroup = {
  readonly id: string;
  readonly label: string;
  readonly activeKeys: readonly ActivePublicRoute[];
  readonly items: ReadonlyArray<{
    readonly title: string;
    readonly desc: string;
    readonly href: string;
    readonly routeKey?: ActivePublicRoute;
  }>;
};

function buildMenuGroups(apexRoot: string): readonly MenuGroup[] {
  const toCentral = (path: string) => (apexRoot === "/" ? path : `${apexRoot}${path.slice(1)}`);

  return [
    {
      id: "about",
      label: "About BEYU",
      activeKeys: ["about", "our-story", "governance", "family-office"],
      items: [
        {
          title: "About BEYU",
          desc: "Institutional purpose, philosophy, and mission",
          href: toCentral("/about"),
          routeKey: "about",
        },
        {
          title: "Our Story",
          desc: "African roots, global institutional standards",
          href: toCentral("/our-story"),
          routeKey: "our-story",
        },
        {
          title: "Institutional Structure & Governance",
          desc: "Charters, Segregation of Duties, and accountability",
          href: toCentral("/governance"),
          routeKey: "governance",
        },
        {
          title: "Family Office Stewardship",
          desc: "Shared capability across six canonical categories",
          href: toCentral("/family-office"),
          routeKey: "family-office",
        },
      ],
    },
    {
      id: "ecosystem",
      label: "Ecosystem & Sectors",
      activeKeys: ["ecosystem", "sectors"],
      items: [
        {
          title: "Our Ecosystem",
          desc: "Unified operating architecture and shared capabilities",
          href: toCentral("/ecosystem"),
          routeKey: "ecosystem",
        },
        {
          title: "Sectors & Destinations",
          desc: "All four Sector OSs and connected public destinations",
          href: toCentral("/sectors"),
          routeKey: "sectors",
        },
      ],
    },
    {
      id: "innovation",
      label: "Innovation & NOELIA",
      activeKeys: ["innovation", "noelia"],
      items: [
        {
          title: "Innovation & Architecture",
          desc: "Constitutional engineering, RLS, and hash-chained audit",
          href: toCentral("/innovation"),
          routeKey: "innovation",
        },
        {
          title: "NOELIA & HIVE Runtime",
          desc: "Single governed advisory intelligence identity",
          href: toCentral("/noelia"),
          routeKey: "noelia",
        },
      ],
    },
    {
      id: "impact",
      label: "Foundation & Impact",
      activeKeys: ["foundation", "news"],
      items: [
        {
          title: "BEYU Foundation & Impact",
          desc: "Independent nonprofit sister organization and stewardship",
          href: toCentral("/foundation"),
          routeKey: "foundation",
        },
        {
          title: "News & Events",
          desc: "Governed public communiqués and announcements",
          href: "/news",
          routeKey: "news",
        },
      ],
    },
  ];
}

/**
 * Accessible institutional desktop navigation bar with keyboard-operable
 * dropdown panels (`Escape`, click-outside, focus-out, and `aria-expanded`
 * semantics). Purely presentation-layer.
 */
export function PublicDesktopPrimaryNav({
  apexHref,
  activeRoute = "home",
  ecosystemDestinations,
}: {
  apexHref: string;
  activeRoute?: ActivePublicRoute;
  ecosystemDestinations: readonly PublicEcosystemItem[];
}) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const normalizedApex = apexHref.endsWith("/") ? apexHref : `${apexHref}/`;
  const toCentral = (path: string) =>
    normalizedApex === "/" ? path : `${normalizedApex}${path.replace(/^\//, "")}`;

  const groups = buildMenuGroups(normalizedApex);

  useEffect(() => {
    if (!openMenuId) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenuId(null);
      }
    }
    function onPointerDown(event: MouseEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [openMenuId]);

  return (
    <nav
      ref={navRef}
      className="beyu-main-nav beyu-inst-nav"
      aria-label="Main institutional navigation"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setOpenMenuId(null);
        }
      }}
    >
      <a
        href={normalizedApex === "/" ? (activeRoute === "home" ? "#top" : "/") : normalizedApex}
        aria-current={activeRoute === "home" ? "page" : undefined}
        className={activeRoute === "home" ? "beyu-nav-active" : undefined}
      >
        Home
      </a>

      {groups.map((group) => {
        const isOpen = openMenuId === group.id;
        const isGroupActive = group.activeKeys.includes(activeRoute);
        return (
          <div
            key={group.id}
            className="beyu-nav-dropdown"
            onMouseEnter={() => setOpenMenuId(group.id)}
            onMouseLeave={() => setOpenMenuId((prev) => (prev === group.id ? null : prev))}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={`beyu-menu-${group.id}`}
              onClick={() => setOpenMenuId((prev) => (prev === group.id ? null : group.id))}
              className={[
                "beyu-nav-trigger",
                isGroupActive ? "beyu-nav-active" : "",
                isOpen ? "is-open" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span>{group.label}</span>
              <span className="beyu-nav-caret" aria-hidden="true">
                ▾
              </span>
            </button>

            <div
              id={`beyu-menu-${group.id}`}
              role="region"
              aria-label={`${group.label} submenu`}
              hidden={!isOpen}
              className={
                group.id === "ecosystem"
                  ? "beyu-dropdown-panel beyu-dropdown-mega"
                  : "beyu-dropdown-panel"
              }
            >
              <div className="beyu-dropdown-links">
                {group.items.map((item) => {
                  const isLocal = item.href.startsWith("/");
                  const isItemActive = item.routeKey === activeRoute;
                  return isLocal ? (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={isItemActive ? "page" : undefined}
                      onClick={() => setOpenMenuId(null)}
                      className="beyu-dropdown-item"
                    >
                      <strong>{item.title}</strong>
                      <span>{item.desc}</span>
                    </Link>
                  ) : (
                    <a
                      key={item.href}
                      href={item.href}
                      aria-current={isItemActive ? "page" : undefined}
                      onClick={() => setOpenMenuId(null)}
                      className="beyu-dropdown-item"
                    >
                      <strong>{item.title}</strong>
                      <span>{item.desc}</span>
                    </a>
                  );
                })}
              </div>

              {group.id === "ecosystem" ? (
                <div className="beyu-dropdown-destinations">
                  <p className="beyu-dropdown-kicker">Eight Connected Destinations</p>
                  <div className="beyu-dropdown-dest-grid">
                    {ecosystemDestinations.map((dest) => (
                      <a
                        key={dest.code}
                        href={dest.href}
                        onClick={() => setOpenMenuId(null)}
                        className="beyu-dropdown-dest-pill"
                      >
                        <strong>{dest.shortLabel}</strong>
                        <small>{dest.categoryLabel}</small>
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}

      {normalizedApex === "/" ? (
        <Link
          href="/news"
          aria-current={activeRoute === "news" ? "page" : undefined}
          className={activeRoute === "news" ? "beyu-nav-active" : undefined}
        >
          News
        </Link>
      ) : (
        <Link
          href="/news"
          aria-current={activeRoute === "news" ? "page" : undefined}
          className={activeRoute === "news" ? "beyu-nav-active" : undefined}
        >
          News
        </Link>
      )}

      {normalizedApex === "/" ? (
        <Link
          href="/contact"
          aria-current={activeRoute === "contact" ? "page" : undefined}
          className={activeRoute === "contact" ? "beyu-nav-active" : undefined}
        >
          Contact
        </Link>
      ) : (
        <a
          href={toCentral("/contact")}
          aria-current={activeRoute === "contact" ? "page" : undefined}
          className={activeRoute === "contact" ? "beyu-nav-active" : undefined}
        >
          Contact
        </a>
      )}
    </nav>
  );
}
