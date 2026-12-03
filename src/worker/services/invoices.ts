import { and, eq, inArray, isNull } from "drizzle-orm";
import type { MovementScope } from "../../shared";
import {
  buildCycleDates,
  generateInstallmentPlan,
} from "../../shared/finance/credit-card";
import type { AppDb } from "../db";
import {
  creditCards,
  creditPurchases,
  installments,
  invoiceAdjustments,
  invoices,
} from "../db/schema";

export async function getOrCreateInvoice(
  db: AppDb,
  params: {
    userId: string;
    profileId: string;
    scope?: MovementScope;
    familyId?: string | null;
    cardId: string;
    cycleYear: number;
    cycleMonth: number;
    closingDate: string;
    dueDate: string;
    dueMonth: string;
  },
) {
  const existing = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.cardId, params.cardId),
        eq(invoices.cycleYear, params.cycleYear),
        eq(invoices.cycleMonth, params.cycleMonth),
      ),
    )
    .get();

  if (existing) {
    return existing;
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const created = {
    id,
    userId: params.userId,
    profileId: params.profileId,
    scope: params.scope ?? "PERSONAL",
    familyId: params.familyId ?? null,
    cardId: params.cardId,
    cycleYear: params.cycleYear,
    cycleMonth: params.cycleMonth,
    closingDate: params.closingDate,
    dueDate: params.dueDate,
    dueMonth: params.dueMonth,
    bankReportedTotalCents: null,
    paidAt: null,
    paidAmountCents: null,
    paymentNotes: null,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(invoices).values(created);
  return created;
}

export async function cleanupEmptyInvoices(db: AppDb, cardId: string) {
  const cardInvoices = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.cardId, cardId), isNull(invoices.paidAt)))
    .all();

  for (const inv of cardInvoices) {
    if (inv.bankReportedTotalCents !== null) continue;

    const inst = await db
      .select({ id: installments.id })
      .from(installments)
      .where(eq(installments.invoiceId, inv.id))
      .get();
    if (inst) continue;

    const adj = await db
      .select({ id: invoiceAdjustments.id })
      .from(invoiceAdjustments)
      .where(eq(invoiceAdjustments.invoiceId, inv.id))
      .get();
    if (adj) continue;

    await db.delete(invoices).where(eq(invoices.id, inv.id));
  }
}

export async function createCreditPurchaseWithInstallments(
  db: AppDb,
  params: {
    userId: string;
    profileId: string;
    scope?: MovementScope;
    familyId?: string | null;
    actorUserId?: string;
    card: typeof creditCards.$inferSelect;
    categoryId: string;
    personId: string;
    description: string;
    totalAmountCents: number;
    purchaseDate: string;
    installmentCount: number;
    notes?: string | null;
  },
) {
  const now = new Date().toISOString();
  const purchaseId = crypto.randomUUID();
  const scope: MovementScope = params.scope ?? (params.card.scope as MovementScope) ?? "PERSONAL";
  const familyId = params.familyId ?? params.card.familyId ?? null;
  const actorId = params.actorUserId ?? params.userId;

  const plan = generateInstallmentPlan({
    purchaseDate: params.purchaseDate,
    totalAmountCents: params.totalAmountCents,
    installmentCount: params.installmentCount,
    closingDay: params.card.closingDay,
    dueDay: params.card.dueDay,
  });

  await db.insert(creditPurchases).values({
    id: purchaseId,
    userId: params.userId,
    profileId: params.profileId,
    scope,
    familyId,
    createdByUserId: actorId,
    updatedByUserId: actorId,
    cardId: params.card.id,
    categoryId: params.categoryId,
    personId: params.personId,
    description: params.description,
    totalAmountCents: params.totalAmountCents,
    purchaseDate: params.purchaseDate,
    installmentCount: params.installmentCount,
    notes: params.notes ?? null,
    createdAt: now,
    updatedAt: now,
  });

  const createdInstallments = [];
  for (const item of plan) {
    const invoice = await getOrCreateInvoice(db, {
      userId: params.userId,
      profileId: params.profileId,
      scope,
      familyId,
      cardId: params.card.id,
      cycleYear: item.cycleYear,
      cycleMonth: item.cycleMonth,
      closingDate: item.closingDate,
      dueDate: item.dueDate,
      dueMonth: item.dueMonth,
    });

    const instRow = {
      id: crypto.randomUUID(),
      userId: params.userId,
      profileId: params.profileId,
      scope,
      familyId,
      purchaseId,
      invoiceId: invoice.id,
      installmentNumber: item.installmentNumber,
      totalInstallments: item.totalInstallments,
      amountCents: item.amountCents,
      dueDate: invoice.dueDate,
      dueMonth: invoice.dueMonth,
      isManualInvoiceOverride: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.insert(installments).values(instRow);
    createdInstallments.push(instRow);
  }

  return { purchaseId, installments: createdInstallments };
}

export async function updateCreditPurchaseWithInstallments(
  db: AppDb,
  params: {
    userId: string;
    profileId: string;
    scope?: MovementScope;
    familyId?: string | null;
    actorUserId?: string;
    purchaseId: string;
    card: typeof creditCards.$inferSelect;
    oldCardId: string;
    categoryId: string;
    personId: string;
    description: string;
    totalAmountCents: number;
    purchaseDate: string;
    installmentCount: number;
    notes?: string | null;
  },
) {
  const now = new Date().toISOString();
  const scope: MovementScope = params.scope ?? (params.card.scope as MovementScope) ?? "PERSONAL";
  const familyId = params.familyId ?? params.card.familyId ?? null;
  const actorId = params.actorUserId ?? params.userId;

  await db
    .update(creditPurchases)
    .set({
      cardId: params.card.id,
      categoryId: params.categoryId,
      personId: params.personId,
      description: params.description,
      totalAmountCents: params.totalAmountCents,
      purchaseDate: params.purchaseDate,
      installmentCount: params.installmentCount,
      notes: params.notes ?? null,
      updatedByUserId: actorId,
      updatedAt: now,
    })
    .where(eq(creditPurchases.id, params.purchaseId));

  await db.delete(installments).where(eq(installments.purchaseId, params.purchaseId));

  const plan = generateInstallmentPlan({
    purchaseDate: params.purchaseDate,
    totalAmountCents: params.totalAmountCents,
    installmentCount: params.installmentCount,
    closingDay: params.card.closingDay,
    dueDay: params.card.dueDay,
  });

  for (const item of plan) {
    const invoice = await getOrCreateInvoice(db, {
      userId: params.userId,
      profileId: params.profileId,
      scope,
      familyId,
      cardId: params.card.id,
      cycleYear: item.cycleYear,
      cycleMonth: item.cycleMonth,
      closingDate: item.closingDate,
      dueDate: item.dueDate,
      dueMonth: item.dueMonth,
    });

    await db.insert(installments).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      profileId: params.profileId,
      scope,
      familyId,
      purchaseId: params.purchaseId,
      invoiceId: invoice.id,
      installmentNumber: item.installmentNumber,
      totalInstallments: item.totalInstallments,
      amountCents: item.amountCents,
      dueDate: invoice.dueDate,
      dueMonth: invoice.dueMonth,
      isManualInvoiceOverride: false,
      createdAt: now,
      updatedAt: now,
    });
  }

  await cleanupEmptyInvoices(db, params.oldCardId);
  if (params.oldCardId !== params.card.id) {
    await cleanupEmptyInvoices(db, params.card.id);
  }
}

export async function deleteCreditPurchaseAndCleanup(
  db: AppDb,
  purchaseId: string,
  cardId: string,
) {
  await db.delete(installments).where(eq(installments.purchaseId, purchaseId));
  await db.delete(creditPurchases).where(eq(creditPurchases.id, purchaseId));
  await cleanupEmptyInvoices(db, cardId);
}

export async function recalculateCardInvoices(
  db: AppDb,
  card: typeof creditCards.$inferSelect,
) {
  const now = new Date().toISOString();

  const unpaidInvoices = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.cardId, card.id), isNull(invoices.paidAt)))
    .all();

  const allCardInvoices = await db
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.cardId, card.id))
    .all();

  const unpaidSet = new Set(unpaidInvoices.map((u) => u.id));
  const paidInvoiceIds = new Set(
    allCardInvoices.filter((inv) => !unpaidSet.has(inv.id)).map((inv) => inv.id),
  );

  for (const inv of unpaidInvoices) {
    const updatedCycle = buildCycleDates(
      inv.cycleYear,
      inv.cycleMonth,
      card.closingDay,
      card.dueDay,
    );
    await db
      .update(invoices)
      .set({
        closingDate: updatedCycle.closingDate,
        dueDate: updatedCycle.dueDate,
        dueMonth: updatedCycle.dueMonth,
        updatedAt: now,
      })
      .where(eq(invoices.id, inv.id));

    await db
      .update(installments)
      .set({
        dueDate: updatedCycle.dueDate,
        dueMonth: updatedCycle.dueMonth,
        updatedAt: now,
      })
      .where(eq(installments.invoiceId, inv.id));
  }

  const purchases = await db
    .select()
    .from(creditPurchases)
    .where(eq(creditPurchases.cardId, card.id))
    .all();

  for (const purchase of purchases) {
    const purchaseInstallments = await db
      .select()
      .from(installments)
      .where(eq(installments.purchaseId, purchase.id))
      .all();

    const plan = generateInstallmentPlan({
      purchaseDate: purchase.purchaseDate,
      totalAmountCents: purchase.totalAmountCents,
      installmentCount: purchase.installmentCount,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
    });

    for (const inst of purchaseInstallments) {
      if (inst.isManualInvoiceOverride || paidInvoiceIds.has(inst.invoiceId)) {
        continue;
      }
      const planned = plan.find((p) => p.installmentNumber === inst.installmentNumber);
      if (!planned) continue;

      const targetInvoice = await getOrCreateInvoice(db, {
        userId: purchase.userId,
        profileId: purchase.profileId,
        scope: purchase.scope as MovementScope,
        familyId: purchase.familyId,
        cardId: card.id,
        cycleYear: planned.cycleYear,
        cycleMonth: planned.cycleMonth,
        closingDate: planned.closingDate,
        dueDate: planned.dueDate,
        dueMonth: planned.dueMonth,
      });

      await db
        .update(installments)
        .set({
          invoiceId: targetInvoice.id,
          dueDate: targetInvoice.dueDate,
          dueMonth: targetInvoice.dueMonth,
          updatedAt: now,
        })
        .where(eq(installments.id, inst.id));
    }
  }

  await cleanupEmptyInvoices(db, card.id);
}

export async function overrideInstallmentInvoice(
  db: AppDb,
  params: {
    installmentId: string;
    targetCycleYear: number;
    targetCycleMonth: number;
    authorizedScopeWhere: ReturnType<typeof and>;
  },
) {
  const inst = await db
    .select()
    .from(installments)
    .where(and(eq(installments.id, params.installmentId), params.authorizedScopeWhere))
    .get();

  if (!inst) {
    return null;
  }

  const purchase = await db
    .select()
    .from(creditPurchases)
    .where(eq(creditPurchases.id, inst.purchaseId))
    .get();
  if (!purchase) return null;

  const card = await db
    .select()
    .from(creditCards)
    .where(eq(creditCards.id, purchase.cardId))
    .get();
  if (!card) return null;

  const cycle = buildCycleDates(
    params.targetCycleYear,
    params.targetCycleMonth,
    card.closingDay,
    card.dueDay,
  );

  const oldInvoiceId = inst.invoiceId;
  const targetInvoice = await getOrCreateInvoice(db, {
    userId: purchase.userId,
    profileId: inst.profileId,
    scope: purchase.scope as MovementScope,
    familyId: purchase.familyId,
    cardId: card.id,
    cycleYear: cycle.cycleYear,
    cycleMonth: cycle.cycleMonth,
    closingDate: cycle.closingDate,
    dueDate: cycle.dueDate,
    dueMonth: cycle.dueMonth,
  });

  const now = new Date().toISOString();
  await db
    .update(installments)
    .set({
      invoiceId: targetInvoice.id,
      dueDate: targetInvoice.dueDate,
      dueMonth: targetInvoice.dueMonth,
      isManualInvoiceOverride: true,
      updatedAt: now,
    })
    .where(eq(installments.id, inst.id));

  if (oldInvoiceId !== targetInvoice.id) {
    await cleanupEmptyInvoices(db, card.id);
  }

  return {
    installmentId: inst.id,
    invoiceId: targetInvoice.id,
    dueDate: targetInvoice.dueDate,
    dueMonth: targetInvoice.dueMonth,
  };
}

export async function getAdjustmentsTotalForInvoices(db: AppDb, invoiceIds: string[]) {
  if (invoiceIds.length === 0) return [];
  return db
    .select()
    .from(invoiceAdjustments)
    .where(inArray(invoiceAdjustments.invoiceId, invoiceIds))
    .all();
}
