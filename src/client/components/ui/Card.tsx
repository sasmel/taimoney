import React from "react";
import { cn } from "@/lib/utils";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: "default" | "pink" | "lime";
}

export function Card({ className, tone = "default", children, ...props }: CardProps) {
  const tones = {
    default: "border-[var(--color-border)] bg-[var(--color-surface)]",
    pink: "border-[var(--color-primary)]/30 bg-[var(--color-pink-soft)]",
    lime: "border-[#cfe35b] bg-[var(--color-lime-soft)] dark:border-[#6a7f1f]",
  };

  return (
    <div
      className={cn(
        "rounded-3xl border p-5 shadow-[0_2px_10px_-4px_rgba(53,38,48,0.06)] transition-colors",
        tones[tone],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-sm font-bold text-[var(--color-text)]", className)}
      {...props}
    >
      {children}
    </h3>
  );
}
