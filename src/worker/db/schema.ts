import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

// ==================== BETTER AUTH ====================

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  platformRole: text("platform_role").notNull().default("USER"), // 'USER' | 'ADMIN'
  isDisabled: integer("is_disabled", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("idx_session_user_id").on(table.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [index("idx_account_user_id").on(table.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }),
    updatedAt: integer("updated_at", { mode: "timestamp" }),
  },
  (table) => [index("idx_verification_identifier").on(table.identifier)],
);

// ==================== CONVITES, FAMÍLIA, APROVAÇÕES E CHAT ====================

export const platformInvitations = sqliteTable(
  "platform_invitations",
  {
    id: text("id").primaryKey(),
    invitedName: text("invited_name").notNull(),
    invitedEmail: text("invited_email").notNull(),
    invitedByAdminId: text("invited_by_admin_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    acceptedAt: text("accepted_at"),
    acceptedUserId: text("accepted_user_id").references(() => user.id, { onDelete: "set null" }),
    revokedAt: text("revoked_at"),
    status: text("status").notNull().default("PENDING"), // 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED'
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_platform_invitations_email").on(table.invitedEmail),
    index("idx_platform_invitations_status").on(table.status),
  ],
);

export const familyGroups = sqliteTable(
  "family_groups",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("PENDING"), // 'PENDING' | 'ACTIVE' | 'CLOSED'
    activatedAt: text("activated_at"),
    closedAt: text("closed_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_family_groups_status").on(table.status)],
);

export const familyMembers = sqliteTable(
  "family_members",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => familyGroups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("MEMBER"), // 'OWNER' | 'MEMBER'
    status: text("status").notNull().default("ACTIVE"), // 'ACTIVE' | 'LEFT'
    historicalSharingPreference: text("historical_sharing_preference")
      .notNull()
      .default("FROM_ACTIVATION"), // 'SHARE_ALL' | 'FROM_ACTIVATION'
    joinedAt: text("joined_at").notNull(),
    leftAt: text("left_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_family_members_family_user").on(table.familyId, table.userId),
    index("idx_family_members_family_status").on(table.familyId, table.status),
  ],
);

export const familyInvitations = sqliteTable(
  "family_invitations",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => familyGroups.id, { onDelete: "cascade" }),
    inviterUserId: text("inviter_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    invitedEmail: text("invited_email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    acceptedAt: text("accepted_at"),
    acceptedUserId: text("accepted_user_id").references(() => user.id, { onDelete: "set null" }),
    revokedAt: text("revoked_at"),
    status: text("status").notNull().default("PENDING"), // 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED'
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_family_invitations_family").on(table.familyId),
    index("idx_family_invitations_email").on(table.invitedEmail),
  ],
);

export const financialApprovalRequests = sqliteTable(
  "financial_approval_requests",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => familyGroups.id, { onDelete: "cascade" }),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    targetUserId: text("target_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    operationType: text("operation_type").notNull(),
    financialRecordId: text("financial_record_id"),
    originalUpdatedAt: text("original_updated_at"),
    proposedData: text("proposed_data").notNull(),
    status: text("status").notNull().default("PENDING"), // 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
    createdAt: text("created_at").notNull(),
    resolvedAt: text("resolved_at"),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    rejectionReason: text("rejection_reason"),
  },
  (table) => [
    index("idx_approval_requests_family").on(table.familyId, table.status),
    index("idx_approval_requests_target").on(table.targetUserId, table.status),
    index("idx_approval_requests_requester").on(table.requesterUserId, table.status),
  ],
);

export const familyMessages = sqliteTable(
  "family_messages",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => familyGroups.id, { onDelete: "cascade" }),
    senderUserId: text("sender_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_family_messages_family_created").on(table.familyId, table.createdAt)],
);

export const familyMessageReads = sqliteTable(
  "family_message_reads",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => familyGroups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    lastReadAt: text("last_read_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("idx_family_message_reads_unique").on(table.familyId, table.userId)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    referenceId: text("reference_id"),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_notifications_user_read").on(table.userId, table.readAt, table.createdAt)],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    metadata: text("metadata"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_audit_logs_actor").on(table.actorUserId, table.createdAt),
    index("idx_audit_logs_family").on(table.familyId, table.createdAt),
  ],
);

// ==================== TAIMONEY DOMAIN ====================

export const financialProfiles = sqliteTable(
  "financial_profiles",
  {
    id: text("id").primaryKey(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    currency: text("currency").notNull().default("BRL"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_financial_profiles_owner").on(table.ownerUserId)],
);

export const financialSettings = sqliteTable("financial_settings", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => financialProfiles.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("America/Bahia"),
  theme: text("theme").notNull().default("system"),
  mosaGroupLabel: text("mosa_group_label").notNull().default("Gastos de Mozi"),
  pixKey: text("pix_key"),
  pixReceiverName: text("pix_receiver_name"),
  pixBankName: text("pix_bank_name"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const expenseCategories = sqliteTable(
  "expense_categories",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("#059669"),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_categories_user").on(table.userId)],
);

export const people = sqliteTable(
  "people",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    groupType: text("group_type").notNull(), // 'self' | 'mosa' | 'other'
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [index("idx_people_user").on(table.userId)],
);

export const incomes = sqliteTable(
  "incomes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"), // 'PERSONAL' | 'SHARED'
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    updatedByUserId: text("updated_by_user_id"),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    receivedDate: text("received_date").notNull(),
    referenceMonth: text("reference_month").notNull(), // YYYY-MM
    incomeType: text("income_type").notNull().default("regular"), // 'regular' | 'vr'
    notes: text("notes"),
    isRecurring: integer("is_recurring", { mode: "boolean" }).notNull().default(false),
    recurrenceGroupId: text("recurrence_group_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_incomes_user_month").on(table.userId, table.referenceMonth),
    index("idx_incomes_family_scope").on(table.familyId, table.scope, table.referenceMonth),
  ],
);

export const cashExpenses = sqliteTable(
  "cash_expenses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    updatedByUserId: text("updated_by_user_id"),
    categoryId: text("category_id")
      .notNull()
      .references(() => expenseCategories.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    purchaseDate: text("purchase_date").notNull(),
    purchaseMonth: text("purchase_month").notNull(), // YYYY-MM
    paymentMethod: text("payment_method").notNull(), // 'debit' | 'pix'
    notes: text("notes"),
    isRecurring: integer("is_recurring", { mode: "boolean" }).notNull().default(false),
    recurrenceGroupId: text("recurrence_group_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_cash_expenses_user_month").on(table.userId, table.purchaseMonth),
    index("idx_cash_expenses_user_date").on(table.userId, table.purchaseDate),
    index("idx_cash_expenses_family_scope").on(table.familyId, table.scope, table.purchaseMonth),
  ],
);

export const creditCards = sqliteTable(
  "credit_cards",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    updatedByUserId: text("updated_by_user_id"),
    name: text("name").notNull(),
    bankName: text("bank_name").notNull(),
    identifier: text("identifier").notNull(),
    cardType: text("card_type").notNull().default("credit"), // 'credit' | 'vr'
    rechargeDay: integer("recharge_day"),
    limitCents: integer("limit_cents"),
    closingDay: integer("closing_day").notNull(),
    dueDay: integer("due_day").notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_credit_cards_user").on(table.userId),
    index("idx_credit_cards_family_scope").on(table.familyId, table.scope),
  ],
);

export const invoices = sqliteTable(
  "invoices",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    cardId: text("card_id")
      .notNull()
      .references(() => creditCards.id, { onDelete: "cascade" }),
    cycleYear: integer("cycle_year").notNull(),
    cycleMonth: integer("cycle_month").notNull(),
    closingDate: text("closing_date").notNull(),
    dueDate: text("due_date").notNull(),
    dueMonth: text("due_month").notNull(), // YYYY-MM
    bankReportedTotalCents: integer("bank_reported_total_cents"),
    paidAt: text("paid_at"),
    paidAmountCents: integer("paid_amount_cents"),
    paymentNotes: text("payment_notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_invoices_card_cycle").on(table.cardId, table.cycleYear, table.cycleMonth),
    index("idx_invoices_user_due_month").on(table.userId, table.dueMonth),
    index("idx_invoices_family_scope").on(table.familyId, table.scope, table.dueMonth),
  ],
);

export const creditPurchases = sqliteTable(
  "credit_purchases",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    updatedByUserId: text("updated_by_user_id"),
    cardId: text("card_id")
      .notNull()
      .references(() => creditCards.id, { onDelete: "cascade" }),
    categoryId: text("category_id")
      .notNull()
      .references(() => expenseCategories.id, { onDelete: "restrict" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    totalAmountCents: integer("total_amount_cents").notNull(),
    purchaseDate: text("purchase_date").notNull(),
    installmentCount: integer("installment_count").notNull().default(1),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_credit_purchases_user_date").on(table.userId, table.purchaseDate),
    index("idx_credit_purchases_card").on(table.cardId),
    index("idx_credit_purchases_family_scope").on(
      table.familyId,
      table.scope,
      table.purchaseDate,
    ),
  ],
);

export const installments = sqliteTable(
  "installments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    purchaseId: text("purchase_id")
      .notNull()
      .references(() => creditPurchases.id, { onDelete: "cascade" }),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    installmentNumber: integer("installment_number").notNull(),
    totalInstallments: integer("total_installments").notNull(),
    amountCents: integer("amount_cents").notNull(),
    dueDate: text("due_date").notNull(),
    dueMonth: text("due_month").notNull(),
    isManualInvoiceOverride: integer("is_manual_invoice_override", { mode: "boolean" })
      .notNull()
      .default(false),
    thirdPartyStatus: text("third_party_status").notNull().default("PENDING"), // 'PENDING' | 'PAID' | 'ASSUMED'
    thirdPartyResolvedAt: text("third_party_resolved_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_installments_user_due_month").on(table.userId, table.dueMonth),
    index("idx_installments_invoice").on(table.invoiceId),
    index("idx_installments_purchase").on(table.purchaseId),
    index("idx_installments_family_scope").on(table.familyId, table.scope, table.dueMonth),
  ],
);

export const invoiceAdjustments = sqliteTable(
  "invoice_adjustments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    invoiceId: text("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_invoice_adjustments_invoice").on(table.invoiceId)],
);

export const pixLoans = sqliteTable(
  "pix_loans",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    updatedByUserId: text("updated_by_user_id"),
    direction: text("direction").notNull().default("lent"),
    personName: text("person_name").notNull(),
    amountCents: integer("amount_cents").notNull(),
    transferDate: text("transfer_date").notNull(),
    transferMonth: text("transfer_month").notNull(), // YYYY-MM
    description: text("description").notNull(),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_pix_loans_user_month").on(table.userId, table.transferMonth),
    index("idx_pix_loans_family_scope").on(table.familyId, table.scope, table.transferMonth),
  ],
);

export const loanRepayments = sqliteTable(
  "loan_repayments",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id"),
    loanId: text("loan_id")
      .notNull()
      .references(() => pixLoans.id, { onDelete: "cascade" }),
    amountCents: integer("amount_cents").notNull(),
    repaymentDate: text("repayment_date").notNull(),
    repaymentMonth: text("repayment_month").notNull(), // YYYY-MM
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_loan_repayments_loan").on(table.loanId),
    index("idx_loan_repayments_user_month").on(table.userId, table.repaymentMonth),
  ],
);

export const billings = sqliteTable(
  "billings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileId: text("profile_id")
      .notNull()
      .references(() => financialProfiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull().default("PERSONAL"),
    familyId: text("family_id").references(() => familyGroups.id, { onDelete: "set null" }),
    personName: text("person_name").notNull(),
    referenceMonth: text("reference_month").notNull(),
    itemsJson: text("items_json").notNull(),
    totalAmountCents: integer("total_amount_cents").notNull(),
    pixKey: text("pix_key").notNull(),
    pixReceiverName: text("pix_receiver_name").notNull(),
    pixBankName: text("pix_bank_name"),
    status: text("status").notNull().default("PENDING"), // 'PENDING' | 'CONFIRMED'
    confirmedAt: text("confirmed_at"),
    confirmedIncomeId: text("confirmed_income_id").references(() => incomes.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_billings_user_month").on(table.userId, table.referenceMonth),
    index("idx_billings_user_status").on(table.userId, table.status),
  ],
);

export const schema = {
  user,
  session,
  account,
  verification,
  platformInvitations,
  familyGroups,
  familyMembers,
  familyInvitations,
  financialApprovalRequests,
  familyMessages,
  familyMessageReads,
  notifications,
  auditLogs,
  financialProfiles,
  financialSettings,
  expenseCategories,
  people,
  incomes,
  cashExpenses,
  creditCards,
  invoices,
  creditPurchases,
  installments,
  invoiceAdjustments,
  pixLoans,
  loanRepayments,
  billings,
};
