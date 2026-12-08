import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ToastItem {
  id: string;
  message: string;
  type: "success" | "error";
}

interface ToastContextValue {
  toast: {
    success: (message: string) => void;
    error: (message: string) => void;
  };
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((message: string, type: "success" | "error") => {
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
    setItems((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const toast = {
    success: (message: string) => push(message, "success"),
    error: (message: string) => push(message, "error"),
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        className="no-print pointer-events-none fixed right-4 bottom-20 z-50 flex max-w-sm flex-col gap-2 md:bottom-4"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              "pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm shadow-md transition-all",
              item.type === "success"
                ? "border-[#cfe35b] bg-[var(--color-lime-soft)] text-[var(--color-text)] dark:border-[#6a7f1f]"
                : "border-[var(--color-danger)]/40 bg-[var(--color-danger-soft)] text-[var(--color-danger)]",
            )}
          >
            {item.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5c7211] dark:text-[#e4f482]" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--color-danger)]" />
            )}
            <span className="flex-1 text-xs font-bold">{item.message}</span>
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
              className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast deve ser usado dentro de ToastProvider");
  return ctx.toast;
}
