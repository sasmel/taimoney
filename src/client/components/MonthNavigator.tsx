import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonthBR, getCurrentYearMonth } from "@shared/finance/dates";
import { useMonth } from "@/contexts/MonthContext";
import { Button } from "./ui/Button";

export function MonthNavigator() {
  const { month, setMonth, prevMonth, nextMonth, resetToCurrentMonth, timezone } = useMonth();
  const isCurrent = month === getCurrentYearMonth(timezone);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div className="flex items-center rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-0.5">
        <button
          type="button"
          onClick={prevMonth}
          className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--color-text-muted)] hover:bg-[var(--color-pink-soft)] hover:text-[var(--color-text)] cursor-pointer transition-colors"
          aria-label="Mês anterior"
          title="Mês anterior"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="relative flex items-center gap-1.5 px-2.5 text-sm font-bold text-[var(--color-text)]">
          <Calendar className="h-3.5 w-3.5 text-[var(--color-primary)]" />
          <span className="min-w-[122px] text-center">{formatMonthBR(month)}</span>
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
            aria-label="Selecionar mês"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        <button
          type="button"
          onClick={nextMonth}
          className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--color-text-muted)] hover:bg-[var(--color-pink-soft)] hover:text-[var(--color-text)] cursor-pointer transition-colors"
          aria-label="Próximo mês"
          title="Próximo mês"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {!isCurrent && (
        <Button size="sm" variant="secondary" onClick={resetToCurrentMonth}>
          Mês atual
        </Button>
      )}
    </div>
  );
}
