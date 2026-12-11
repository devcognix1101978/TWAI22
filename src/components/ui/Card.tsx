import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  padded?: boolean;
  as?: "section" | "div" | "article";
  headingLevel?: 2 | 3;
}

/** Card / Panel: the base surface of the terminal. */
export function Panel({
  title,
  eyebrow,
  actions,
  footer,
  padded = true,
  as: As = "section",
  headingLevel = 2,
  className,
  children,
  ...rest
}: PanelProps) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <As className={cn("panel flex min-w-0 flex-col", className)} {...rest}>
      {(title || actions || eyebrow) && (
        <header className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
          <div className="min-w-0">
            {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
            {title ? <H className="truncate text-[15px] font-semibold">{title}</H> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      )}
      <div className={cn("min-w-0 flex-1", padded && "p-4")}>{children}</div>
      {footer ? <footer className="border-t border-line px-4 py-2.5 text-xs text-fg-muted">{footer}</footer> : null}
    </As>
  );
}

export const Card = Panel;
