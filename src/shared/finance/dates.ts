export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) {
    throw new Error(`Mês inválido: ${month}`);
  }
  const days = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[month - 1];
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseISODate(isoDate: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Data ISO inválida: ${isoDate}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new Error(`Dia inválido para o mês: ${isoDate}`);
  }
  return { year, month, day };
}

export function toISODate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function clampDate(year: number, month: number, desiredDay: number): string {
  const safeDay = Math.min(Math.max(1, Math.trunc(desiredDay)), daysInMonth(year, month));
  return toISODate(year, month, safeDay);
}

export function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = (((zeroBased % 12) + 12) % 12) + 1;
  return { year: nextYear, month: nextMonth };
}

export function toYearMonth(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

export function parseYearMonth(yearMonth: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) {
    throw new Error(`Competência inválida: ${yearMonth}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new Error(`Mês inválido: ${yearMonth}`);
  }
  return { year, month };
}

export function shiftYearMonth(yearMonth: string, delta: number): string {
  const { year, month } = parseYearMonth(yearMonth);
  const shifted = addMonths(year, month, delta);
  return toYearMonth(shifted.year, shifted.month);
}

export function formatDateBR(isoDate: string): string {
  const { year, month, day } = parseISODate(isoDate);
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const MONTH_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function formatMonthBR(yearMonth: string, short = false): string {
  const { year, month } = parseYearMonth(yearMonth);
  const label = short ? MONTH_SHORT_PT[month - 1] : MONTH_NAMES_PT[month - 1];
  return `${label} de ${year}`;
}

export function formatMonthCompactBR(yearMonth: string): string {
  const { year, month } = parseYearMonth(yearMonth);
  return `${MONTH_SHORT_PT[month - 1]}/${String(year).slice(-2)}`;
}

export function getTodayInTimezone(timeZone = "America/Bahia", now = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

export function getCurrentYearMonth(timeZone = "America/Bahia", now = new Date()): string {
  return getTodayInTimezone(timeZone, now).slice(0, 7);
}
