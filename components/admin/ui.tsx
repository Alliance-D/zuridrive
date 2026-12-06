/**
 * Shared presentational pieces for the admin console.
 *
 * Server-component safe — nothing here uses hooks or handlers.
 */

import { Link } from "@/i18n/navigation";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.01em] text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-ink-soft">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "dark" | "warn" | "danger";
}) {
  const tones = {
    default: "bg-white text-ink",
    dark: "bg-brand-darkest text-white",
    warn: "bg-warning-bg text-warning",
    danger: "bg-danger-bg text-danger",
  } as const;

  const hintTones = {
    default: "text-ink-faint",
    dark: "text-brand-tint",
    warn: "text-warning-strong",
    danger: "text-danger-strong",
  } as const;

  return (
    <div className={`rounded-[1.25rem] p-5 ${tone === "default" ? "border border-sand-dark" : ""} ${tones[tone]}`}>
      <p
        className={`text-[13px] ${tone === "dark" ? "text-brand-tint" : tone === "default" ? "text-ink-soft" : ""}`}
      >
        {label}
      </p>
      <p className="mt-1 text-[26px] font-bold leading-8">{value}</p>
      {hint && <p className={`mt-1 text-xs ${hintTones[tone]}`}>{hint}</p>}
    </div>
  );
}

export function Card({
  title,
  action,
  children,
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[1.25rem] border border-sand-dark bg-white p-5">
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && (
            <h2 className="text-base font-bold text-ink">{title}</h2>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "success" | "warn" | "danger" | "info";
}) {
  const tones = {
    neutral: "bg-bone text-ink-soft",
    success: "bg-success-bg text-success",
    warn: "bg-warning-tint text-warning-dark",
    danger: "bg-danger-bg text-danger",
    info: "bg-info-bg text-info",
  } as const;

  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function EmptyRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-bone px-4 py-8 text-center text-[15px] text-ink-soft">
      {children}
    </div>
  );
}

/** Horizontally scrollable table wrapper — admin tables are wide. */
export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="-mx-4 overflow-x-auto px-4">{children}</div>;
}

export function Th({
  children,
  align = "left",
}: {
  children: React.ReactNode;
  align?: "left" | "right";
}) {
  return (
    <th
      className={`whitespace-nowrap border-b border-sand-dark pb-2.5 pr-4 text-${align} text-[11px] font-bold uppercase tracking-[0.06em] text-ink-soft`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  align = "left",
  muted = false,
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  muted?: boolean;
}) {
  return (
    <td
      className={`whitespace-nowrap border-b border-sand-dark py-3 pr-4 text-${align} text-sm ${
        muted ? "text-ink-soft" : "text-ink"
      }`}
    >
      {children}
    </td>
  );
}

export function SubNav({
  items,
  active,
}: {
  items: { label: string; href: string; count?: number }[];
  active: string;
}) {
  return (
    <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold no-underline transition-colors ${
            active === item.href
              ? "border-brand bg-brand-wash text-brand"
              : "border-sand-dark bg-white text-ink-soft hover:text-ink"
          }`}
        >
          {item.label}
          {item.count !== undefined && item.count > 0 && (
            <span
              className={`rounded-full px-1.5 text-[10px] ${
                active === item.href
                  ? "bg-brand text-white"
                  : "bg-accent text-ink"
              }`}
            >
              {item.count}
            </span>
          )}
        </Link>
      ))}
    </div>
  );
}
