import type { ReactNode } from "react";
import { cx } from "../lib/format";

export interface CardProps {
  title?: ReactNode;
  desc?: ReactNode;
  actions?: ReactNode;
  tone?: "default" | "accent" | "warn" | "danger";
  bare?: boolean;
  className?: string;
  bodyClassName?: string;
  id?: string;
  children?: ReactNode;
}

export default function Card({
  title,
  desc,
  actions,
  tone = "default",
  bare = false,
  className,
  bodyClassName,
  id,
  children,
}: CardProps) {
  const hasHead = Boolean(title || desc || actions);
  return (
    <section id={id} className={cx("card", bare && "card-bare", tone !== "default" && `card-${tone}`, className)}>
      {hasHead ? (
        <header className="card-head">
          <div className="grow">
            {title ? <h2 className="card-title">{title}</h2> : null}
            {desc ? <p className="card-desc">{desc}</p> : null}
          </div>
          {actions ? <div className="card-actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cx("card-body", bodyClassName)}>{children}</div>
    </section>
  );
}
