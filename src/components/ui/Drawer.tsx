import type { ReactNode } from "react";

/**
 * The one drop-down box used across the site and the game: a title, what is chosen inside
 * it, and a chevron. A native `<details>`, so keyboard and screen readers get it for free.
 */
export function Drawer({
  title,
  value,
  open = false,
  className = "",
  children,
}: {
  title: string;
  value?: string;
  open?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details className={`drawer${className ? ` ${className}` : ""}`} open={open}>
      <summary>
        <span className="drawer-title">{title}</span>
        {value ? <span className="drawer-value">{value}</span> : null}
      </summary>
      <div className="drawer-body">{children}</div>
    </details>
  );
}
