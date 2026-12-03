import React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-[var(--color-primary)] text-[var(--color-primary-ink)] font-bold hover:bg-[var(--color-primary-hover)] active:bg-[var(--color-primary-active)] shadow-[0_2px_0_0_rgba(184,13,87,0.22)]",
      secondary:
        "bg-[var(--color-secondary)] text-[#352630] font-bold hover:bg-[var(--color-secondary-hover)] border border-[#cfe35b] dark:border-[#9fb433]",
      outline:
        "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] font-semibold hover:bg-[var(--color-pink-soft)] hover:border-[var(--color-primary)]/40",
      ghost:
        "text-[var(--color-text-muted)] font-semibold hover:bg-[var(--color-pink-soft)] hover:text-[var(--color-text)]",
      danger:
        "bg-[var(--color-danger)] text-white font-bold hover:opacity-90",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "h-8 px-3 text-xs rounded-xl",
      md: "h-10 px-4 text-sm rounded-2xl",
      lg: "h-11 px-5 text-sm rounded-2xl",
      icon: "h-9 w-9 rounded-xl",
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      />
    );
  },
);

Button.displayName = "Button";
