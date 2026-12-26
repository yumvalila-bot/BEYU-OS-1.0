"use client";

/**
 * The approved public primary navigation.
 *
 * INFORMATION ARCHITECTURE (approved):
 *   Home · Our Sectors ▾ · About BEYU ▾ · Contact · Sign In
 *
 * The `Our Sectors` panel is populated from the server with the four approved
 * sectors only. This component never imports the destination catalogue or the
 * public content registry: a client bundle must not carry internal registry,
 * capability or permission vocabulary (see src/lib/public-site-content.ts).
 *
 * ACCESSIBILITY: keyboard-operable disclosure panels — Escape, click-outside,
 * focus-out and `aria-expanded` — with `aria-current="page"` on the active item.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/**
 * Route keys used for active-item marking. The union stays wide because
 * superseded public pages are retained in the repository (not deleted) and the
 * approved primary navigation is expected to remain a strict subset of it.
 */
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

/** A server-prepared navigation entry. Serializable — no server imports here. */
export type PublicNavLink = {
  readonly label: string;
  readonly description: string;
  readonly href: string;
  readonly routeKey?: ActivePublicRoute;
};

type MenuGroup = {
  readonly id: string;
  readonly label: string;
  readonly activeKeys: readonly ActivePublicRoute[];
  readonly items: readonly PublicNavLink[];
};

export function PublicDesktopPrimaryNav({
  apexHref,
  activeRoute = "home",
  sectorLinks,
}: {
  apexHref: string;
  activeRoute?: ActivePublicRoute;
  /** The four approved sectors, prepared on the server. */
  sectorLinks: readonly PublicNavLink[];
}) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const normalizedApex = apexHref.endsWith("/") ? apexHref : `${apexHref}/`;
  const toCentral = (path: string) =>
    normalizedApex === "/" ? path : `${normalizedApex}${path.replace(/^\//, "")}`;

  const groups: readonly MenuGroup[] = [
    {
      id: "sectors",
      label: "Our Sectors",
      activeKeys: ["sectors"],
      items: [
        ...sectorLinks,
        {
          label: "All sectors",
          description: "How healthcare, finance, agriculture and infrastructure connect",
          href: toCentral("/sectors"),
          routeKey: "sectors",
        },
      ],
    },
    {
      id: "about",
      label: "About BEYU",
      activeKeys: ["about", "our-story", "news"],
      items: [
        {
          label: "About BEYU",
          description: "Mission, values and institutional purpose",
          href: toCentral("/about"),
          routeKey: "about",
        },
        {
          label: "Our Story",
          description: "African roots, long-term institutional standards",
          href: toCentral("/our-story"),
          routeKey: "our-story",
        },
        {
          label: "News & Announcements",
          description: "Published institutional communiqués",
          href: "/news",
          routeKey: "news",
        },
      ],
    },
  ];

  useEffect(() => {
    if (!openMenuId) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenuId(null);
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

  const clearMenuOnLeave = (groupId: string) =>
    setOpenMenuId((previous) => (previous === groupId ? null : previous));

  return (
    <nav
      ref={navRef}
      className="beyu-main-nav beyu-inst-nav"
      aria-label="Main navigation"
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
            onMouseLeave={() => clearMenuOnLeave(group.id)}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={`beyu-menu-${group.id}`}
              onClick={() => setOpenMenuId((prev) => (prev === group.id ? null : group.id))}
              className={["beyu-nav-trigger", isGroupActive ? "beyu-nav-active" : "", isOpen ? "is-open" : ""]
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
                group.id === "sectors" ? "beyu-dropdown-panel beyu-dropdown-mega" : "beyu-dropdown-panel"
              }
            >
              <div className="beyu-dropdown-links">
                {group.items.map((item) => {
                  const isLocal = item.href.startsWith("/");
                  const isItemActive = item.routeKey === activeRoute;
                  const content = (
                    <>
                      <strong>{item.label}</strong>
                      <span>{item.description}</span>
                    </>
                  );
                  return isLocal ? (
                    <Link
                      key={`${item.href}:${item.label}`}
                      href={item.href}
                      aria-current={isItemActive ? "page" : undefined}
                      onClick={() => setOpenMenuId(null)}
                      className="beyu-dropdown-item"
                    >
                      {content}
                    </Link>
                  ) : (
                    <a
                      key={`${item.href}:${item.label}`}
                      href={item.href}
                      aria-current={isItemActive ? "page" : undefined}
                      onClick={() => setOpenMenuId(null)}
                      className="beyu-dropdown-item"
                    >
                      {content}
                    </a>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}

      <a
        href={toCentral("/contact")}
        aria-current={activeRoute === "contact" ? "page" : undefined}
        className={activeRoute === "contact" ? "beyu-nav-active" : undefined}
      >
        Contact
      </a>
    </nav>
  );
}
