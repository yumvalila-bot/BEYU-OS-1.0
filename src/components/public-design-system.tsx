import type { ReactNode } from "react";
import Link from "next/link";

/**
 * BEYU Signature Institutional Design System — Reusable Public Primitives
 *
 * Adapted to the canonical BEYU stylesheet (`src/app/globals.css`) and strict
 * same-origin CSP (`next.config.ts`). Every primitive is semantic, accessible,
 * zero-cost, and purely presentation-layer: none of these components reads or
 * modifies identity, session, tenant, RBAC/ABAC, or authorization state.
 */

export type BeyuTone = "light" | "ivory" | "ice" | "navy" | "deep-navy";

export function SectionContainer({
  id,
  tone = "light",
  labelledBy,
  className = "",
  children,
}: {
  id?: string;
  tone?: BeyuTone;
  labelledBy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={`beyu-ds-section beyu-ds-tone-${tone} ${className}`.trim()}
    >
      <div className="beyu-home-inner">{children}</div>
    </section>
  );
}

export function SectionHeader({
  id,
  eyebrow,
  title,
  subtitle,
  align = "left",
  inverse = false,
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  align?: "left" | "center";
  inverse?: boolean;
}) {
  const centered = align === "center";
  return (
    <div
      className={[
        "beyu-ds-section-header",
        centered ? "beyu-ds-section-header-center" : "",
        inverse ? "beyu-ds-section-header-inverse" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {eyebrow ? <p className="beyu-ds-eyebrow">{eyebrow}</p> : null}
      <h2 id={id} className="beyu-ds-heading">
        {title}
      </h2>
      <div className={centered ? "beyu-bar beyu-bar-center" : "beyu-bar"} />
      {subtitle ? <p className="beyu-ds-subtitle">{subtitle}</p> : null}
    </div>
  );
}

export function CTAButton({
  href,
  variant = "primary",
  internal = false,
  children,
  className = "",
}: {
  href: string;
  variant?: "primary" | "secondary" | "outline-navy" | "ghost";
  internal?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const variantClass =
    variant === "primary"
      ? "beyu-primary-btn"
      : variant === "secondary"
        ? "beyu-secondary-btn"
        : variant === "outline-navy"
          ? "beyu-ds-btn-outline-navy"
          : "beyu-ds-btn-ghost";

  const fullClass = `${variantClass} ${className}`.trim();

  if (internal || (href.startsWith("/") && !href.startsWith("/sign-in") && !href.startsWith("/os"))) {
    return (
      <Link href={href} className={fullClass}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={fullClass}>
      {children}
    </a>
  );
}

export function StatusPill({
  label,
  tone = "gold",
}: {
  label: string;
  tone?: "gold" | "green" | "navy" | "muted";
}) {
  return <span className={`beyu-ds-pill beyu-ds-pill-${tone}`}>{label}</span>;
}

export function InstitutionalCard({
  eyebrow,
  title,
  description,
  icon,
  href,
  ctaLabel = "Explore",
  accent = "gold",
  badge,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  icon?: ReactNode;
  href?: string;
  ctaLabel?: string;
  accent?: "gold" | "green" | "navy";
  badge?: string;
  children?: ReactNode;
}) {
  const isInternalRoute =
    href && href.startsWith("/") && !href.startsWith("/sign-in") && !href.startsWith("/os");

  return (
    <article className={`beyu-ds-card beyu-ds-card-${accent}`}>
      <div className="beyu-ds-card-top">
        {icon ? (
          <span className="beyu-ds-card-icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
        <div className="beyu-ds-card-meta">
          {eyebrow ? <span className="beyu-ds-card-eyebrow">{eyebrow}</span> : null}
          {badge ? <StatusPill label={badge} tone={accent === "green" ? "green" : "gold"} /> : null}
        </div>
      </div>
      <h3 className="beyu-ds-card-title">{title}</h3>
      <p className="beyu-ds-card-body">{description}</p>
      {children}
      {href ? (
        <div className="beyu-ds-card-footer">
          {isInternalRoute ? (
            <Link href={href} className="beyu-ds-card-link">
              <span>{ctaLabel}</span>
              <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <a href={href} className="beyu-ds-card-link">
              <span>{ctaLabel}</span>
              <span aria-hidden="true">→</span>
            </a>
          )}
        </div>
      ) : null}
    </article>
  );
}

export function ArchitecturePillarCard({
  index,
  title,
  layer,
  summary,
  invariants,
  icon,
}: {
  index: string;
  title: string;
  layer: string;
  summary: string;
  invariants: readonly string[];
  icon: ReactNode;
}) {
  return (
    <article className="beyu-ds-pillar-card">
      <div className="beyu-ds-pillar-head">
        <span className="beyu-ds-pillar-index">{index}</span>
        <span className="beyu-ds-pillar-icon" aria-hidden="true">
          {icon}
        </span>
      </div>
      <p className="beyu-ds-pillar-layer">{layer}</p>
      <h3 className="beyu-ds-pillar-title">{title}</h3>
      <p className="beyu-ds-pillar-summary">{summary}</p>
      <ul className="beyu-ds-pillar-list">
        {invariants.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </article>
  );
}

export function ValuePillarCard({
  title,
  statement,
  detail,
  icon,
  ordinal,
}: {
  title: string;
  statement: string;
  detail: string;
  icon: ReactNode;
  /** Optional editorial index (e.g. "01"). Presentation only. */
  ordinal?: string;
}) {
  return (
    <article className="beyu-ds-value-card">
      <div className="beyu-ds-value-head">
        <span className="beyu-ds-value-icon" aria-hidden="true">
          {icon}
        </span>
        {ordinal ? (
          <span className="beyu-ds-value-ordinal" aria-hidden="true">
            {ordinal}
          </span>
        ) : null}
      </div>
      <h3 className="beyu-ds-value-title">{title}</h3>
      <p className="beyu-ds-value-statement">{statement}</p>
      <p className="beyu-ds-value-detail">{detail}</p>
    </article>
  );
}

export function GovernanceCallout({
  eyebrow = "CONSTITUTIONAL BOUNDARY",
  title,
  items,
}: {
  eyebrow?: string;
  title: string;
  items: readonly string[];
}) {
  return (
    <aside className="beyu-ds-callout" aria-label={title}>
      <p className="beyu-ds-callout-eyebrow">{eyebrow}</p>
      <h3 className="beyu-ds-callout-title">{title}</h3>
      <ul className="beyu-ds-callout-list">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </aside>
  );
}

export function BreadcrumbTrail({
  apexHref,
  items,
}: {
  apexHref: string;
  items: ReadonlyArray<{ label: string; href?: string }>;
}) {
  return (
    <nav aria-label="Breadcrumb" className="beyu-ds-breadcrumb">
      <ol>
        <li>
          <a href={apexHref}>Home</a>
        </li>
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`}>
              <span className="beyu-ds-breadcrumb-sep" aria-hidden="true">
                /
              </span>
              {item.href && !isLast ? (
                item.href.startsWith("/") ? (
                  <Link href={item.href}>{item.label}</Link>
                ) : (
                  <a href={item.href}>{item.label}</a>
                )
              ) : (
                <span aria-current={isLast ? "page" : undefined}>{item.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function AccordionItem({
  question,
  answer,
  defaultOpen = false,
}: {
  question: string;
  answer: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details className="beyu-ds-accordion" open={defaultOpen || undefined}>
      <summary>
        <span>{question}</span>
        <span className="beyu-ds-accordion-chevron" aria-hidden="true">
          ▾
        </span>
      </summary>
      <div className="beyu-ds-accordion-body">{answer}</div>
    </details>
  );
}
