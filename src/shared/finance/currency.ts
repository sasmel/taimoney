export function formatBRL(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  const value = safeCents / 100;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function parseBRLToCents(raw: string | number): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return 0;
    return Math.round(raw * 100);
  }
  const trimmed = raw.trim();
  if (!trimmed) return 0;

  // Remove currency symbol, spaces and keep digits, comma, dot and minus
  const cleaned = trimmed.replace(/R\$\s?/gi, "").replace(/\s+/g, "");

  // Handle Brazilian format (1.234,56) vs US/plain decimal (1234.56)
  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = cleaned;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.round(parsed * 100);
}
