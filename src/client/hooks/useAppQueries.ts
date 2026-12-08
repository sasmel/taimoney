import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PanelType } from "@shared/schemas";
import { apiFetch } from "@/lib/api";

export interface SettingsResponse {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    platformRole: "USER" | "ADMIN";
    isDisabled: boolean;
  };
  profile: { id: string; name: string; currency: string };
  settings: { id: string; timezone: string; theme: "light" | "dark" | "system"; mosaGroupLabel?: string };
  people: Array<{ id: string; name: string; groupType: "self" | "mosa" | "other"; isDefault: boolean }>;
  categories: Array<{ id: string; name: string; color: string; isDefault: boolean }>;
}

export interface DashboardResponse {
  panel: PanelType;
  scope: "PERSONAL" | "SHARED";
  canWriteDirectly: boolean;
  partnerName: string | null;
  month: string;
  today: string;
  summary: {
    incomeCents: number;
    debitCents: number;
    pixExpenseCents: number;
    creditCardDueCents: number;
    pixLoansOutCents: number;
    pixLoanRecoveriesCents: number;
    totalOutflowsCents: number;
    projectedBalanceCents: number;
    futureCommittedCents: number;
  };
  creditByGroup: { self: number; mosa: number; other: number };
  nextInvoice: {
    id: string;
    cardId: string;
    cardName: string;
    bankName: string;
    closingDate: string;
    dueDate: string;
    dueMonth: string;
    totalCents: number;
    status: "open" | "closed" | "paid" | "overdue";
  } | null;
  pendingLoansTotalCents: number;
  vrSummary?: {
    incomeCents: number;
    spentCents: number;
    balanceCents: number;
    hasVr: boolean;
  };
  thirdPartyCardSummary?: {
    pendingCents: number;
    paidCents: number;
    assumedCents: number;
    totalCents: number;
  };
  thirdPartyCardByPerson?: Array<{
    personId: string;
    personName: string;
    totalCents: number;
    pendingCents: number;
    paidCents: number;
    assumedCents: number;
    itemCount: number;
    status: "PENDING" | "PAID" | "ASSUMED" | "MIXED";
  }>;
  recentCash: Array<{
    id: string;
    kind: "debit" | "pix";
    description: string;
    amountCents: number;
    date: string;
    categoryName: string;
  }>;
  recentCredit: Array<{
    id: string;
    kind: "credit";
    description: string;
    amountCents: number;
    date: string;
    installmentCount: number;
    cardName: string;
    personName: string;
  }>;
}

export interface IncomeItem {
  id: string;
  description: string;
  amountCents: number;
  receivedDate: string;
  referenceMonth: string;
  incomeType?: "regular" | "vr";
  notes: string | null;
  isRecurring: boolean;
  recurrenceGroupId: string | null;
  scope?: "PERSONAL" | "SHARED";
}

export interface CashExpenseItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  description: string;
  amountCents: number;
  purchaseDate: string;
  purchaseMonth: string;
  paymentMethod: "debit" | "pix";
  notes: string | null;
  isRecurring?: boolean;
  recurrenceGroupId?: string | null;
}

export interface CreditCardItem {
  id: string;
  name: string;
  bankName: string;
  identifier: string;
  cardType?: "credit" | "vr";
  rechargeDay?: number | null;
  limitCents: number | null;
  closingDay: number;
  dueDay: number;
  isActive: boolean;
}

export interface InstallmentItem {
  id: string;
  purchaseId: string;
  invoiceId: string;
  installmentNumber: number;
  totalInstallments: number;
  amountCents: number;
  dueDate: string;
  dueMonth: string;
  isManualInvoiceOverride: boolean;
}

export interface CreditPurchaseItem {
  id: string;
  cardId: string;
  cardName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  personId: string;
  personName: string;
  personGroupType: "self" | "mosa" | "other";
  description: string;
  totalAmountCents: number;
  purchaseDate: string;
  installmentCount: number;
  notes: string | null;
  installments: InstallmentItem[];
}

export interface InvoiceSummaryItem {
  id: string;
  cardId: string;
  cardName: string;
  bankName: string;
  identifier: string;
  cycleYear: number;
  cycleMonth: number;
  closingDate: string;
  dueDate: string;
  dueMonth: string;
  status: "open" | "closed" | "paid" | "overdue";
  groupTotals: { self: number; mosa: number; other: number };
  installmentsTotalCents: number;
  adjustmentsTotalCents: number;
  calculatedTotalCents: number;
  bankReportedTotalCents: number | null;
  differenceCents: number | null;
  matches: boolean | null;
  paidAt: string | null;
  paidAmountCents: number | null;
  paymentNotes: string | null;
  installmentCount?: number;
}

export interface InvoiceDetailItem extends InvoiceSummaryItem {
  installments: Array<
    InstallmentItem & {
      description: string;
      purchaseDate: string;
      totalPurchaseCents: number;
      personId: string;
      personName: string;
      personGroupType: "self" | "mosa" | "other";
      categoryName: string;
      categoryColor: string;
    }
  >;
  adjustments: Array<{
    id: string;
    description: string;
    amountCents: number;
    createdAt: string;
  }>;
}

export interface PixLoanItem {
  id: string;
  personName: string;
  amountCents: number;
  transferDate: string;
  transferMonth: string;
  description: string;
  notes: string | null;
  repaidCents: number;
  pendingCents: number;
  status: "pending" | "partially_repaid" | "repaid";
  repayments: Array<{
    id: string;
    amountCents: number;
    repaymentDate: string;
    repaymentMonth: string;
    notes: string | null;
  }>;
}

export interface BillingItemEntry {
  modality: "card" | "pix_loan" | "one_off";
  description: string;
  amountCents: number;
  detail?: string | null;
  debtorName?: string | null;
}

export interface BillingRecord {
  id: string;
  personName: string;
  referenceMonth: string;
  items: BillingItemEntry[];
  totalAmountCents: number;
  pixKey: string;
  pixReceiverName: string;
  pixBankName: string | null;
  status: "PENDING" | "CONFIRMED";
  confirmedAt: string | null;
  confirmedIncomeId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface BillingsResponse {
  month: string;
  cardScope?: "all" | "month";
  pixConfig: {
    pixKey: string;
    pixReceiverName: string;
    pixBankName: string;
  };
  pendingTotalCents: number;
  items: BillingRecord[];
  registeredPeople?: Array<{
    id: string;
    name: string;
    groupType: string;
  }>;
  cardDebtsByPerson: Array<{
    personId: string;
    name: string;
    groupType: string;
    totalCents: number;
    items: Array<{
      installmentId: string;
      description: string;
      amountCents: number;
      installmentNumber: number;
      totalInstallments: number;
      cardName: string;
      purchaseDate: string;
      dueDate: string;
      dueMonth?: string;
    }>;
  }>;
  pixLoansByPerson: Array<{
    personName: string;
    totalPendingCents: number;
    items: Array<{
      id: string;
      description: string;
      amountCents: number;
      repaidCents: number;
      pendingCents: number;
      transferDate: string;
    }>;
  }>;
}

export interface ReportsResponse {
  panel: PanelType;
  month: string;
  summary: DashboardResponse["summary"];
  byCategory: Array<{
    categoryId: string;
    name: string;
    color: string;
    cashCents: number;
    creditCents: number;
    totalCents: number;
  }>;
  creditByPerson: Array<{
    personId: string;
    name: string;
    groupType: string;
    totalCents: number;
  }>;
  creditDebtsByPerson?: Array<{
    personId: string;
    name: string;
    groupType: string;
    totalCents: number;
    items: Array<{
      installmentId: string;
      description: string;
      amountCents: number;
      installmentNumber: number;
      totalInstallments: number;
      cardName: string;
      purchaseDate: string;
      dueDate: string;
    }>;
  }>;
  pixLoansByPerson?: Array<{
    personName: string;
    totalLentCents: number;
    totalRepaidCents: number;
    totalPendingCents: number;
    items: Array<{
      id: string;
      description: string;
      amountCents: number;
      repaidCents: number;
      pendingCents: number;
      transferDate: string;
      status: "pending" | "partial" | "repaid";
    }>;
  }>;
  monthlySeries: Array<{
    month: string;
    label: string;
    incomeCents: number;
    outflowsCents: number;
    balanceCents: number;
    creditCardDueCents: number;
  }>;
  futureCommitments: Array<{
    month: string;
    label: string;
    totalCents: number;
  }>;
  monthInvoices: Array<{
    id: string;
    cardName: string;
    closingDate: string;
    dueDate: string;
    calculatedTotalCents: number;
    bankReportedTotalCents: number | null;
    status: "open" | "closed" | "paid" | "overdue";
  }>;
  loansSummary: {
    lentInMonthCents: number;
    repaidInMonthCents: number;
    totalAllTimeLentCents: number;
    totalAllTimeRepaidCents: number;
  };
  futureInstallmentDetails: Array<{
    id: string;
    description: string;
    purchaseDate: string;
    installmentLabel: string;
    amountCents: number;
    dueDate: string;
    dueMonth: string;
    cardName: string;
    personName: string;
  }>;
}

export interface FamilyStatusResponse {
  state: "NONE" | "PENDING" | "ACTIVE";
  family: {
    id: string;
    name: string;
    status: string;
    activatedAt: string | null;
    createdAt: string;
  } | null;
  myMember: {
    id: string;
    role: string;
    historicalSharingPreference: "SHARE_ALL" | "FROM_ACTIVATION";
    joinedAt: string;
  } | null;
  partner: {
    memberId: string;
    userId: string;
    name: string;
    email: string;
    historicalSharingPreference: "SHARE_ALL" | "FROM_ACTIVATION";
    joinedAt: string;
  } | null;
  sentInvitations: Array<{
    id: string;
    invitedEmail: string;
    status: string;
    expiresAt: string;
    createdAt: string;
  }>;
  receivedInvites: Array<{
    id: string;
    familyId: string;
    familyName: string;
    inviterName: string;
    inviterEmail: string;
    expiresAt: string;
    createdAt: string;
  }>;
}

export interface ApprovalRequestItem {
  id: string;
  familyId: string;
  requesterUserId: string;
  targetUserId: string;
  requesterName: string;
  targetName: string;
  direction: "received" | "sent";
  operationType: string;
  financialRecordId: string | null;
  proposedData: Record<string, unknown>;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  createdAt: string;
  resolvedAt: string | null;
  rejectionReason: string | null;
}

export interface NotificationItem {
  id: string;
  userId: string;
  familyId: string | null;
  type: string;
  title: string;
  body: string;
  referenceId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface FamilyMessagesResponse {
  familyId: string;
  partner: { id: string; name: string; email: string };
  unreadCount: number;
  items: Array<{
    id: string;
    familyId: string;
    senderUserId: string;
    senderName: string;
    isMine: boolean;
    message: string;
    createdAt: string;
  }>;
}

export function useSettingsQuery() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => apiFetch<SettingsResponse>("/api/settings"),
  });
}

export function useFamilyQuery() {
  return useQuery({
    queryKey: ["family"],
    queryFn: () => apiFetch<FamilyStatusResponse>("/api/family"),
  });
}

export function useDashboardQuery(month: string, panel: PanelType = "me") {
  return useQuery({
    queryKey: ["dashboard", month, panel],
    queryFn: () => apiFetch<DashboardResponse>(`/api/dashboard?month=${month}&panel=${panel}`),
  });
}

export function useIncomesQuery(month?: string, panel: PanelType = "me") {
  const qs = new URLSearchParams({ panel });
  if (month) qs.set("month", month);
  return useQuery({
    queryKey: ["incomes", month || "all", panel],
    queryFn: () => apiFetch<{ items: IncomeItem[] }>(`/api/incomes?${qs.toString()}`),
  });
}

export function useCashExpensesQuery(params: {
  month?: string;
  method?: string;
  categoryId?: string;
  q?: string;
  panel?: PanelType;
}) {
  const qs = new URLSearchParams({ panel: params.panel || "me" });
  if (params.month) qs.set("month", params.month);
  if (params.method) qs.set("method", params.method);
  if (params.categoryId) qs.set("categoryId", params.categoryId);
  if (params.q) qs.set("q", params.q);
  const queryStr = qs.toString();

  return useQuery({
    queryKey: ["cash-expenses", queryStr],
    queryFn: () => apiFetch<{ items: CashExpenseItem[] }>(`/api/cash-expenses?${queryStr}`),
  });
}

export function useCardsQuery(panel: PanelType = "me") {
  return useQuery({
    queryKey: ["cards", panel],
    queryFn: () => apiFetch<{ items: CreditCardItem[] }>(`/api/cards?panel=${panel}`),
  });
}

export function useCreditPurchasesQuery(params: {
  cardId?: string;
  personId?: string;
  purchaseMonth?: string;
  q?: string;
  panel?: PanelType;
}) {
  const qs = new URLSearchParams({ panel: params.panel || "me" });
  if (params.cardId) qs.set("cardId", params.cardId);
  if (params.personId) qs.set("personId", params.personId);
  if (params.purchaseMonth) qs.set("purchaseMonth", params.purchaseMonth);
  if (params.q) qs.set("q", params.q);
  const queryStr = qs.toString();

  return useQuery({
    queryKey: ["credit-purchases", queryStr],
    queryFn: () =>
      apiFetch<{ items: CreditPurchaseItem[] }>(`/api/credit-purchases?${queryStr}`),
  });
}

export function useInvoicesQuery(cardId?: string, dueMonth?: string, panel: PanelType = "me") {
  const qs = new URLSearchParams({ panel });
  if (cardId) qs.set("cardId", cardId);
  if (dueMonth) qs.set("dueMonth", dueMonth);
  const queryStr = qs.toString();

  return useQuery({
    queryKey: ["invoices", queryStr],
    queryFn: () => apiFetch<{ items: InvoiceSummaryItem[] }>(`/api/invoices?${queryStr}`),
  });
}

export function useInvoiceDetailQuery(invoiceId: string | null, panel: PanelType = "me") {
  return useQuery({
    queryKey: ["invoice-detail", invoiceId, panel],
    enabled: Boolean(invoiceId),
    queryFn: () =>
      apiFetch<{ item: InvoiceDetailItem }>(`/api/invoices/${invoiceId}?panel=${panel}`),
  });
}

export function usePixLoansQuery(month?: string, status?: string, panel: PanelType = "me") {
  const qs = new URLSearchParams({ panel });
  if (month) qs.set("month", month);
  if (status) qs.set("status", status);
  const queryStr = qs.toString();

  return useQuery({
    queryKey: ["pix-loans", queryStr],
    queryFn: () => apiFetch<{ items: PixLoanItem[] }>(`/api/pix-loans?${queryStr}`),
  });
}

export function useReportsQuery(month: string, months = 6, panel: PanelType = "me") {
  return useQuery({
    queryKey: ["reports", month, months, panel],
    queryFn: () =>
      apiFetch<ReportsResponse>(`/api/reports?month=${month}&months=${months}&panel=${panel}`),
  });
}

export function useBillingsQuery(
  month: string,
  panel: PanelType = "me",
  cardScope: "all" | "month" = "all",
) {
  return useQuery({
    queryKey: ["billings", month, panel, cardScope],
    queryFn: () =>
      apiFetch<BillingsResponse>(
        `/api/billings?month=${month}&panel=${panel}&cardScope=${cardScope}`,
      ),
  });
}

export function useApprovalsQuery(enabled = true) {
  return useQuery({
    queryKey: ["approvals"],
    enabled,
    queryFn: () => apiFetch<{ items: ApprovalRequestItem[] }>("/api/family/approval-requests"),
  });
}

export function useNotificationsQuery() {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: () =>
      apiFetch<{ items: NotificationItem[]; unreadCount: number }>("/api/notifications"),
    refetchInterval: 15_000,
  });
}

export function useFamilyMessagesQuery(enabled = true) {
  return useQuery({
    queryKey: ["family-messages"],
    enabled,
    queryFn: () => apiFetch<FamilyMessagesResponse>("/api/family/messages"),
    refetchInterval: 5_000,
  });
}

export function useAdminInvitationsQuery(enabled = true) {
  return useQuery({
    queryKey: ["admin-invitations"],
    enabled,
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          invitedName: string;
          invitedEmail: string;
          expiresAt: string;
          acceptedAt: string | null;
          revokedAt: string | null;
          status: string;
          createdAt: string;
        }>;
      }>("/api/admin/invitations"),
  });
}

export function useAdminUsersQuery(enabled = true) {
  return useQuery({
    queryKey: ["admin-users"],
    enabled,
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          name: string;
          email: string;
          platformRole: "USER" | "ADMIN";
          isDisabled: boolean;
          createdAt: string;
        }>;
      }>("/api/admin/users"),
  });
}

const ALL_FINANCE_KEYS = [
  "dashboard",
  "incomes",
  "cash-expenses",
  "cards",
  "credit-purchases",
  "invoices",
  "invoice-detail",
  "pix-loans",
  "billings",
  "reports",
  "settings",
  "family",
  "approvals",
  "notifications",
  "family-messages",
  "admin-invitations",
  "admin-users",
] as const;

export function useInvalidateFinance() {
  const qc = useQueryClient();
  return (activeKeys?: string[]) => {
    const activeSet = activeKeys ? new Set(activeKeys) : null;
    for (const key of ALL_FINANCE_KEYS) {
      const refetchType = !activeSet || activeSet.has(key) ? "active" : "none";
      void qc.invalidateQueries({ queryKey: [key], refetchType });
    }
  };
}
