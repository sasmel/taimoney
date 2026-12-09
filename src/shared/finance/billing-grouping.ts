export type BillingModality = "card" | "pix_loan" | "one_off";

export interface BillingGroupableItem {
  modality: BillingModality;
  description: string;
  amountCents: number;
  detail?: string | null;
  debtorName?: string | null;
}

export interface DebtorGroup<T extends BillingGroupableItem = BillingGroupableItem> {
  name: string;
  totalCents: number;
  items: T[];
  isNamedDebtor: boolean;
}

export const MODALITY_LABELS: Record<BillingModality, string> = {
  card: "Cartão",
  pix_loan: "Empréstimo Pix",
  one_off: "Cobrança pontual",
};

export function normalizeDebtorName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export const MULTI_BILLING_LABEL = "Cobrança múltipla";

export function isMultiBillingLabel(value: string): boolean {
  return normalizeDebtorName(value) === normalizeDebtorName(MULTI_BILLING_LABEL);
}

export function groupBillingItemsByDebtor<T extends BillingGroupableItem>(
  items: T[],
  fallbackPersonName: string,
): {
  groups: DebtorGroup<T>[];
  namedDebtorCount: number;
  isMultiDebtor: boolean;
} {
  const groups: DebtorGroup<T>[] = [];
  const idxMap = new Map<string, number>();
  const isGenericMulti = isMultiBillingLabel(fallbackPersonName);

  for (const item of items) {
    const explicitName = item.debtorName?.trim();
    const isNamedDebtor = Boolean(explicitName) || !isGenericMulti;
    const rawName = explicitName || (isGenericMulti ? "Outros lançamentos" : fallbackPersonName.trim());
    const key = `${isNamedDebtor ? "named" : "other"}:${normalizeDebtorName(rawName)}`;

    const idx = idxMap.get(key);
    if (idx === undefined) {
      idxMap.set(key, groups.length);
      groups.push({
        name: rawName,
        totalCents: item.amountCents,
        items: [item],
        isNamedDebtor,
      });
    } else {
      groups[idx].totalCents += item.amountCents;
      groups[idx].items.push(item);
    }
  }

  const namedDebtorCount = groups.filter((g) => g.isNamedDebtor).length;
  const isMultiDebtor = namedDebtorCount > 1 || (isGenericMulti && groups.length > 0);

  return { groups, namedDebtorCount, isMultiDebtor };
}
