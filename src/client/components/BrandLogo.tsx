import { cn } from "@/lib/utils";
import { useOptionalTheme } from "@/contexts/ThemeContext";

interface BrandLogoProps {
  variant?: "full" | "symbol" | "compact" | "pink" | "mono";
  className?: string;
}

export function BrandLogo({ variant = "compact", className }: BrandLogoProps) {
  const themeCtx = useOptionalTheme();
  const resolvedTheme = themeCtx?.resolvedTheme ?? "light";

  if (variant === "symbol") {
    return (
      <img
        src="/branding/taimoney-symbol.svg"
        alt="Taimoney"
        className={cn("h-10 w-auto select-none", className)}
      />
    );
  }

  if (variant === "full") {
    return (
      <img
        src="/branding/taimoney-logo.svg"
        alt="Taimoney"
        className={cn("h-24 w-auto select-none", className)}
      />
    );
  }

  if (variant === "pink") {
    return (
      <img
        src="/branding/taimoney-logo-pink.svg"
        alt="Taimoney"
        className={cn("h-11 w-auto select-none", className)}
      />
    );
  }

  if (variant === "mono") {
    return (
      <img
        src="/branding/taimoney-logo-mono.svg"
        alt="Taimoney"
        className={cn("h-10 w-auto select-none", className)}
      />
    );
  }

  return (
    <img
      src={
        resolvedTheme === "dark"
          ? "/branding/taimoney-logo-dark.svg"
          : "/branding/taimoney-logo-light.svg"
      }
      alt="Taimoney"
      className={cn("h-10 w-auto select-none", className)}
    />
  );
}
