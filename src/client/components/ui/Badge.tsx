import React from "react";
import { cn } from "@/lib/utils";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "pink" | "lime" | "emerald" | "navy" | "amber" | "rose" | "slate";
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  const styles: Record<NonNullable<BadgeProps["variant"]>, string> = {
    default:
      "bg-[var(--color-pink-soft)] text-[var(--color-text)] border border-[var(--color-border)]",
    pink:
      "bg-[var(--color-pink-soft)] text-[var(--color-primary-strong)] border border-[var(--color-primary)]/30",
    lime:
      "bg-[var(--color-lime-soft)] text-[#4e610d] border border-[#cfe35b] dark:text-[#e4f482] dark:border-[#6a7f1f]",
    emerald:
      "bg-[var(--color-lime-soft)] text-[#4e610d] border border-[#cfe35b] dark:text-[#e4f482] dark:border-[#6a7f1f]",
    navy:
      "bg-[var(--color-primary)] text-[var(--color-primary-ink)] font-bold",
    amber:
      "bg-[var(--color-warning-soft)] text-[var(--color-warning)] border border-[var(--color-warning)]/25",
    rose:
      "bg-[var(--color-danger-soft)] text-[var(--color-danger)] border border-[var(--color-danger)]/25",
    slate:
      "bg-[var(--color-surface-subtle)] text-[var(--color-text-muted)] border border-[var(--color-border)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
