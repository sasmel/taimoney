import React, { createContext, useContext, useState } from "react";
import { getCurrentYearMonth, shiftYearMonth } from "@shared/finance/dates";

interface MonthContextValue {
  month: string;
  setMonth: (month: string) => void;
  prevMonth: () => void;
  nextMonth: () => void;
  resetToCurrentMonth: () => void;
  timezone: string;
  setTimezone: (tz: string) => void;
}

const MonthContext = createContext<MonthContextValue | null>(null);

export function MonthProvider({ children }: { children: React.ReactNode }) {
  const [timezone, setTimezone] = useState("America/Bahia");
  const [month, setMonth] = useState(() => getCurrentYearMonth("America/Bahia"));

  const prevMonth = () => setMonth((m) => shiftYearMonth(m, -1));
  const nextMonth = () => setMonth((m) => shiftYearMonth(m, 1));
  const resetToCurrentMonth = () => setMonth(getCurrentYearMonth(timezone));

  return (
    <MonthContext.Provider
      value={{
        month,
        setMonth,
        prevMonth,
        nextMonth,
        resetToCurrentMonth,
        timezone,
        setTimezone,
      }}
    >
      {children}
    </MonthContext.Provider>
  );
}

export function useMonth() {
  const ctx = useContext(MonthContext);
  if (!ctx) throw new Error("useMonth deve ser usado dentro de MonthProvider");
  return ctx;
}
