import type { ReactNode } from "react";

interface BadgeProps {
  /** Visible text label; state is conveyed by this text, never by colour alone. */
  children: ReactNode;
  /** Optional extra class names for colour or spacing. */
  className?: string;
}

/** Small text badge. Always renders a visible text label (NFR-011). */
export function Badge({ children, className }: BadgeProps) {
  const classes = ["badge", className].filter(Boolean).join(" ");
  return (
    <span
      className={classes}
      style={{
        display: "inline-block",
        padding: "2px 8px",
        borderRadius: 4,
        border: "1px solid currentColor",
        fontSize: "0.75rem",
        fontWeight: 600,
      }}
    >
      {children}
    </span>
  );
}
