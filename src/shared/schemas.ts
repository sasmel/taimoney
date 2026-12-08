import { z } from "zod";

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD)");

export const yearMonthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "Mês de referência inválido (use AAAA-MM)");

export const positiveCentsSchema = z
  .number()
  .int("Valor deve ser um número inteiro em centavos")
  .positive("Valor deve ser maior que zero")
  .max(100_000_000_00, "Valor excede o limite permitido");

export const nonNegativeCentsSchema = z
  .number()
  .int("Valor deve ser um número inteiro em centavos")
  .min(0, "Valor não pode ser negativo")
  .max(100_000_000_00, "Valor excede o limite permitido");

export const signedCentsSchema = z
  .number()
  .int("Valor deve ser um número inteiro em centavos")
  .refine((v) => v !== 0, "Valor não pode ser zero");

export const incomeInputSchema = z.object({
  description: z.string().trim().min(2, "Informe a descrição").max(120),
  amountCents: positiveCentsSchema,
  receivedDate: isoDateSchema,
  referenceMonth: yearMonthSchema,
  notes: z.string().trim().max(500).optional().nullable(),
  incomeType: z.enum(["regular", "vr"]).optional().default("regular"),
  isRecurring: z.boolean().optional().default(false),
  recurrenceMonths: z.number().int().min(1).max(36).optional().default(1),
});

export const incomeUpdateSchema = z.object({
  description: z.string().trim().min(2).max(120),
  amountCents: positiveCentsSchema,
  receivedDate: isoDateSchema,
  referenceMonth: yearMonthSchema,
  incomeType: z.enum(["regular", "vr"]).optional().default("regular"),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const cashExpenseSchema = z.object({
  description: z.string().trim().min(2, "Informe a descrição").max(120),
  categoryId: z.string().min(1, "Selecione uma categoria"),
  amountCents: positiveCentsSchema,
  purchaseDate: isoDateSchema,
  paymentMethod: z.enum(["debit", "pix"]),
  notes: z.string().trim().max(500).optional().nullable(),
  isRecurring: z.boolean().optional().default(false),
  recurrenceMonths: z.number().int().min(1).max(36).optional().default(1),
});

export const creditCardSchema = z.object({
  name: z.string().trim().max(80).optional().default(""),
  bankName: z.string().trim().min(2, "Informe o banco ou instituição").max(80),
  identifier: z.string().trim().max(30).optional().default(""),
  cardType: z.enum(["credit", "vr"]).optional().default("credit"),
  rechargeDay: z.number().int().min(1).max(31).optional().nullable(),
  limitCents: positiveCentsSchema.optional().nullable(),
  closingDay: z.number().int().min(1).max(31).optional().nullable(),
  dueDay: z.number().int().min(1).max(31).optional().default(1),
  isActive: z.boolean().optional().default(true),
});

export const creditPurchaseSchema = z.object({
  description: z.string().trim().min(2, "Informe a descrição da compra").max(140),
  totalAmountCents: positiveCentsSchema,
  purchaseDate: isoDateSchema,
  cardId: z.string().min(1, "Selecione o cartão"),
  categoryId: z.string().min(1, "Selecione a categoria"),
  personId: z.string().min(1, "Selecione o responsável"),
  installmentCount: z.number().int().min(1).max(48).default(1),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const invoiceBankTotalSchema = z.object({
  bankReportedTotalCents: nonNegativeCentsSchema.nullable(),
});

export const invoicePaySchema = z.object({
  paidAt: isoDateSchema,
  paidAmountCents: nonNegativeCentsSchema,
  paymentNotes: z.string().trim().max(500).optional().nullable(),
});

export const invoiceAdjustmentSchema = z.object({
  description: z.string().trim().min(2, "Informe a descrição do ajuste").max(140),
  amountCents: signedCentsSchema,
});

export const installmentOverrideSchema = z.object({
  targetCycleYear: z.number().int().min(2000).max(2100),
  targetCycleMonth: z.number().int().min(1).max(12),
});

export const pixLoanSchema = z.object({
  personName: z.string().trim().min(2, "Informe o nome da pessoa").max(100),
  amountCents: positiveCentsSchema,
  transferDate: isoDateSchema,
  description: z.string().trim().min(2, "Informe o motivo ou descrição").max(160),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const loanRepaymentSchema = z.object({
  amountCents: positiveCentsSchema,
  repaymentDate: isoDateSchema,
  notes: z.string().trim().max(400).optional().nullable(),
});

export const personSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(60),
  groupType: z.enum(["self", "mosa", "other"]),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da categoria").max(50),
  color: z.string().trim().max(20).optional().default("#059669"),
});

export const settingsSchema = z.object({
  timezone: z.string().trim().min(3).max(64),
  theme: z.enum(["light", "dark", "system"]),
  profileName: z.string().trim().min(2).max(80).optional(),
  mosaGroupLabel: z.string().trim().min(2).max(50).optional(),
});

export const pixConfigSchema = z.object({
  pixKey: z.string().trim().min(3, "Informe sua chave Pix").max(140),
  pixReceiverName: z.string().trim().min(2, "Informe o nome do titular do Pix").max(100),
  pixBankName: z.string().trim().max(80).optional().nullable(),
});

export const billingItemSchema = z.object({
  modality: z.enum(["card", "pix_loan", "one_off"]),
  description: z.string().trim().min(1, "Informe a descrição").max(160),
  amountCents: positiveCentsSchema,
  detail: z.string().trim().max(160).optional().nullable(),
  debtorName: z.string().trim().max(100).optional().nullable(),
});

export const billingCreateSchema = z.object({
  personName: z.string().trim().min(2, "Informe o nome da pessoa cobrada").max(100),
  referenceMonth: yearMonthSchema,
  items: z.array(billingItemSchema).min(1, "Adicione pelo menos um item à cobrança").max(100),
  notes: z.string().trim().max(500).optional().nullable(),
});

// ==================== CONVITES, FAMÍLIA, PAINÉIS, APROVAÇÕES E CHAT ====================

export type PanelType = "me" | "shared" | "partner";
export type MovementScope = "PERSONAL" | "SHARED";
export type HistoricalSharingPreference = "SHARE_ALL" | "FROM_ACTIVATION";

export const panelSchema = z.enum(["me", "shared", "partner"]).default("me");

export const platformInviteCreateSchema = z.object({
  invitedName: z.string().trim().min(2, "Informe o nome do convidado").max(100),
  invitedEmail: z.string().trim().email("Informe um e-mail válido").max(160),
  expiresInHours: z.number().int().min(1).max(720).optional().default(72),
});

export const acceptPlatformInviteSchema = z.object({
  token: z.string().trim().min(16, "Token de convite inválido"),
  name: z.string().trim().min(2, "Informe seu nome").max(100),
  email: z.string().trim().email("Informe um e-mail válido").max(160),
  password: z.string().min(8, "A senha deve ter no mínimo 8 caracteres").max(128),
});

export const familyInviteCreateSchema = z.object({
  familyName: z.string().trim().min(2, "Informe o nome da família").max(80).optional(),
  invitedEmail: z.string().trim().email("Informe o e-mail do parceiro").max(160),
  expiresInHours: z.number().int().min(1).max(720).optional().default(72),
});

export const acceptFamilyInviteSchema = z.object({
  token: z.string().trim().min(16, "Token de convite inválido"),
  email: z.string().trim().email("Informe um e-mail válido").max(160),
  name: z.string().trim().min(2).max(100).optional(),
  password: z.string().min(8, "A senha deve ter no mínimo 8 caracteres").max(128).optional(),
  historicalSharingPreference: z.enum(["SHARE_ALL", "FROM_ACTIVATION"]).default("FROM_ACTIVATION"),
});

export const sharingPreferenceSchema = z.object({
  historicalSharingPreference: z.enum(["SHARE_ALL", "FROM_ACTIVATION"]),
});

export const approvalOperationTypeSchema = z.enum([
  "CREATE_INCOME",
  "UPDATE_INCOME",
  "DELETE_INCOME",
  "CREATE_CASH_EXPENSE",
  "UPDATE_CASH_EXPENSE",
  "DELETE_CASH_EXPENSE",
  "CREATE_CREDIT_PURCHASE",
  "UPDATE_CREDIT_PURCHASE",
  "DELETE_CREDIT_PURCHASE",
]);

export const createApprovalRequestSchema = z.object({
  operationType: approvalOperationTypeSchema,
  financialRecordId: z.string().min(1).optional().nullable(),
  proposedData: z.record(z.unknown()).default({}),
});

export const rejectApprovalRequestSchema = z.object({
  rejectionReason: z.string().trim().max(400).optional().nullable(),
});

export const familyMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Digite uma mensagem")
    .max(1500, "Mensagem muito longa (máx. 1500 caracteres)"),
});

export const adminUserStatusSchema = z.object({
  isDisabled: z.boolean(),
});
