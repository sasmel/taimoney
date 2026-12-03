import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import {
  addMonths,
  cashExpenseSchema,
  clampDate,
  createApprovalRequestSchema,
  creditPurchaseSchema,
  incomeInputSchema,
  incomeUpdateSchema,
  parseISODate,
  parseYearMonth,
  rejectApprovalRequestSchema,
  toYearMonth,
} from "../../shared";
import type { Env } from "../auth";
import {
  cashExpenses,
  creditCards,
  creditPurchases,
  expenseCategories,
  financialApprovalRequests,
  financialProfiles,
  incomes,
  people,
  user as userTable,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { getActiveFamilyContext } from "../services/family-auth";
import {
  createCreditPurchaseWithInstallments,
  deleteCreditPurchaseAndCleanup,
  updateCreditPurchaseWithInstallments,
} from "../services/invoices";
import { createNotification, type NotificationType } from "../services/notifications";

export const approvalsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function mapOperationToNotificationType(op: string): NotificationType {
  if (op === "CREATE_INCOME") return "APPROVAL_REQUEST_CREATE_INCOME";
  if (op === "CREATE_CASH_EXPENSE") return "APPROVAL_REQUEST_CREATE_EXPENSE";
  if (op === "CREATE_CREDIT_PURCHASE") return "APPROVAL_REQUEST_CREATE_CREDIT";
  if (op.startsWith("UPDATE_")) return "APPROVAL_REQUEST_UPDATE";
  return "APPROVAL_REQUEST_DELETE";
}

async function resolveCategoryForTarget(
  db: AppVariables["db"],
  targetUserId: string,
  requesterUserId: string,
  categoryId: string,
) {
  const direct = await db
    .select()
    .from(expenseCategories)
    .where(and(eq(expenseCategories.id, categoryId), eq(expenseCategories.userId, targetUserId)))
    .get();
  if (direct) return direct;

  // Caso o solicitante tenha selecionado uma categoria com o mesmo nome na própria conta
  const reqCat = await db
    .select()
    .from(expenseCategories)
    .where(
      and(eq(expenseCategories.id, categoryId), eq(expenseCategories.userId, requesterUserId)),
    )
    .get();
  if (reqCat) {
    const byName = await db
      .select()
      .from(expenseCategories)
      .where(
        and(eq(expenseCategories.userId, targetUserId), eq(expenseCategories.name, reqCat.name)),
      )
      .get();
    if (byName) return byName;
  }

  return db
    .select()
    .from(expenseCategories)
    .where(eq(expenseCategories.userId, targetUserId))
    .get();
}

async function resolvePersonForTarget(
  db: AppVariables["db"],
  targetUserId: string,
  requesterUserId: string,
  personId: string,
) {
  const direct = await db
    .select()
    .from(people)
    .where(and(eq(people.id, personId), eq(people.userId, targetUserId)))
    .get();
  if (direct) return direct;

  const reqPerson = await db
    .select()
    .from(people)
    .where(and(eq(people.id, personId), eq(people.userId, requesterUserId)))
    .get();
  if (reqPerson) {
    const byGroup = await db
      .select()
      .from(people)
      .where(and(eq(people.userId, targetUserId), eq(people.groupType, reqPerson.groupType)))
      .get();
    if (byGroup) return byGroup;
  }

  return db.select().from(people).where(eq(people.userId, targetUserId)).get();
}

approvalsRoutes.get("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json({ error: "Modo Família não está ativo." }, 403);
  }

  const rows = await db
    .select()
    .from(financialApprovalRequests)
    .where(eq(financialApprovalRequests.familyId, familyCtx.family.id))
    .orderBy(desc(financialApprovalRequests.createdAt))
    .all();

  const users = await db
    .select({ id: userTable.id, name: userTable.name })
    .from(userTable)
    .all();
  const userMap = new Map(users.map((u) => [u.id, u.name]));

  const items = rows.map((row) => ({
    ...row,
    proposedData: JSON.parse(row.proposedData) as Record<string, unknown>,
    requesterName: userMap.get(row.requesterUserId) || "Membro",
    targetName: userMap.get(row.targetUserId) || "Parceiro",
    direction: row.targetUserId === currentUser.id ? ("received" as const) : ("sent" as const),
  }));

  return c.json({ items });
});

approvalsRoutes.post("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json({ error: "Modo Família não está ativo para solicitar alterações." }, 403);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = createApprovalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || "Solicitação inválida." },
      400,
    );
  }

  const targetUserId = familyCtx.partnerMember.userId;
  const { operationType, financialRecordId, proposedData } = parsed.data;
  let originalUpdatedAt: string | null = null;

  // Valida payload e existência de registro para UPDATE/DELETE
  if (operationType === "CREATE_INCOME") {
    const v = incomeInputSchema.safeParse(proposedData);
    if (!v.success) {
      return c.json({ error: v.error.issues[0]?.message || "Dados de receita inválidos." }, 400);
    }
  } else if (operationType === "UPDATE_INCOME" || operationType === "DELETE_INCOME") {
    if (!financialRecordId) return c.json({ error: "Informe o ID da receita." }, 400);
    const existing = await db
      .select()
      .from(incomes)
      .where(
        and(
          eq(incomes.id, financialRecordId),
          eq(incomes.userId, targetUserId),
          eq(incomes.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!existing) return c.json({ error: "Receita do parceiro não encontrada." }, 404);
    originalUpdatedAt = existing.updatedAt;
    if (operationType === "UPDATE_INCOME") {
      const v = incomeUpdateSchema.safeParse(proposedData);
      if (!v.success) {
        return c.json({ error: v.error.issues[0]?.message || "Dados inválidos." }, 400);
      }
    }
  } else if (operationType === "CREATE_CASH_EXPENSE") {
    const v = cashExpenseSchema.safeParse(proposedData);
    if (!v.success) {
      return c.json({ error: v.error.issues[0]?.message || "Dados de despesa inválidos." }, 400);
    }
  } else if (operationType === "UPDATE_CASH_EXPENSE" || operationType === "DELETE_CASH_EXPENSE") {
    if (!financialRecordId) return c.json({ error: "Informe o ID da despesa." }, 400);
    const existing = await db
      .select()
      .from(cashExpenses)
      .where(
        and(
          eq(cashExpenses.id, financialRecordId),
          eq(cashExpenses.userId, targetUserId),
          eq(cashExpenses.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!existing) return c.json({ error: "Despesa do parceiro não encontrada." }, 404);
    originalUpdatedAt = existing.updatedAt;
    if (operationType === "UPDATE_CASH_EXPENSE") {
      const v = cashExpenseSchema.safeParse(proposedData);
      if (!v.success) {
        return c.json({ error: v.error.issues[0]?.message || "Dados inválidos." }, 400);
      }
    }
  } else if (operationType === "CREATE_CREDIT_PURCHASE") {
    const v = creditPurchaseSchema.safeParse(proposedData);
    if (!v.success) {
      return c.json(
        { error: v.error.issues[0]?.message || "Dados da compra no cartão inválidos." },
        400,
      );
    }
    const card = await db
      .select()
      .from(creditCards)
      .where(
        and(
          eq(creditCards.id, v.data.cardId),
          eq(creditCards.userId, targetUserId),
          eq(creditCards.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!card) return c.json({ error: "Cartão do parceiro não encontrado." }, 400);
  } else if (
    operationType === "UPDATE_CREDIT_PURCHASE" ||
    operationType === "DELETE_CREDIT_PURCHASE"
  ) {
    if (!financialRecordId) return c.json({ error: "Informe o ID da compra." }, 400);
    const existing = await db
      .select()
      .from(creditPurchases)
      .where(
        and(
          eq(creditPurchases.id, financialRecordId),
          eq(creditPurchases.userId, targetUserId),
          eq(creditPurchases.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!existing) return c.json({ error: "Compra do parceiro não encontrada." }, 404);
    originalUpdatedAt = existing.updatedAt;
    if (operationType === "UPDATE_CREDIT_PURCHASE") {
      const v = creditPurchaseSchema.safeParse(proposedData);
      if (!v.success) {
        return c.json({ error: v.error.issues[0]?.message || "Dados inválidos." }, 400);
      }
      const card = await db
        .select()
        .from(creditCards)
        .where(
          and(
            eq(creditCards.id, v.data.cardId),
            eq(creditCards.userId, targetUserId),
            eq(creditCards.scope, "PERSONAL"),
          ),
        )
        .get();
      if (!card) return c.json({ error: "Cartão do parceiro não encontrado." }, 400);
    }
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await db.insert(financialApprovalRequests).values({
    id,
    familyId: familyCtx.family.id,
    requesterUserId: currentUser.id,
    targetUserId,
    operationType,
    financialRecordId: financialRecordId ?? null,
    originalUpdatedAt,
    proposedData: JSON.stringify(proposedData),
    status: "PENDING",
    createdAt: now,
  });

  await createNotification(db, {
    userId: targetUserId,
    familyId: familyCtx.family.id,
    type: mapOperationToNotificationType(operationType),
    title: "Nova solicitação para aprovação",
    body: `${currentUser.name} enviou uma solicitação (${operationType}) para o seu painel pessoal.`,
    referenceId: id,
  });

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId: familyCtx.family.id,
    action: "APPROVAL_REQUEST_CREATED",
    targetType: "financial_approval_request",
    targetId: id,
    metadata: { operationType, targetUserId },
  });

  return c.json(
    {
      item: {
        id,
        familyId: familyCtx.family.id,
        requesterUserId: currentUser.id,
        targetUserId,
        operationType,
        financialRecordId: financialRecordId ?? null,
        proposedData,
        status: "PENDING",
        createdAt: now,
      },
    },
    201,
  );
});

approvalsRoutes.post("/:id/approve", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json({ error: "Modo Família não está ativo." }, 403);
  }

  const reqRow = await db
    .select()
    .from(financialApprovalRequests)
    .where(
      and(
        eq(financialApprovalRequests.id, id),
        eq(financialApprovalRequests.familyId, familyCtx.family.id),
      ),
    )
    .get();

  if (!reqRow) {
    return c.json({ error: "Solicitação não encontrada." }, 404);
  }

  if (reqRow.requesterUserId === currentUser.id || reqRow.targetUserId !== currentUser.id) {
    return c.json(
      { error: "Apenas o proprietário do painel pode aprovar esta solicitação." },
      403,
    );
  }

  if (reqRow.status !== "PENDING") {
    return c.json({ error: "Esta solicitação já foi decidida anteriormente." }, 409);
  }

  const targetProfile = await db
    .select()
    .from(financialProfiles)
    .where(eq(financialProfiles.ownerUserId, currentUser.id))
    .get();
  if (!targetProfile) {
    return c.json({ error: "Perfil financeiro do proprietário não encontrado." }, 500);
  }

  const proposed = JSON.parse(reqRow.proposedData) as Record<string, unknown>;
  const now = new Date().toISOString();

  // Pré-validação de conflito para UPDATE / DELETE antes da transição atômica
  if (
    reqRow.operationType === "UPDATE_INCOME" ||
    reqRow.operationType === "DELETE_INCOME"
  ) {
    const existing = await db
      .select()
      .from(incomes)
      .where(
        and(
          eq(incomes.id, reqRow.financialRecordId || ""),
          eq(incomes.userId, currentUser.id),
          eq(incomes.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!existing) {
      return c.json({ error: "Conflito: a receita original não existe mais." }, 409);
    }
    if (reqRow.originalUpdatedAt && existing.updatedAt !== reqRow.originalUpdatedAt) {
      return c.json(
        { error: "Conflito: a receita foi alterada após o envio desta solicitação." },
        409,
      );
    }
  } else if (
    reqRow.operationType === "UPDATE_CASH_EXPENSE" ||
    reqRow.operationType === "DELETE_CASH_EXPENSE"
  ) {
    const existing = await db
      .select()
      .from(cashExpenses)
      .where(
        and(
          eq(cashExpenses.id, reqRow.financialRecordId || ""),
          eq(cashExpenses.userId, currentUser.id),
          eq(cashExpenses.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!existing) {
      return c.json({ error: "Conflito: a despesa original não existe mais." }, 409);
    }
    if (reqRow.originalUpdatedAt && existing.updatedAt !== reqRow.originalUpdatedAt) {
      return c.json(
        { error: "Conflito: a despesa foi alterada após o envio desta solicitação." },
        409,
      );
    }
  } else if (
    reqRow.operationType === "UPDATE_CREDIT_PURCHASE" ||
    reqRow.operationType === "DELETE_CREDIT_PURCHASE"
  ) {
    const existing = await db
      .select()
      .from(creditPurchases)
      .where(
        and(
          eq(creditPurchases.id, reqRow.financialRecordId || ""),
          eq(creditPurchases.userId, currentUser.id),
          eq(creditPurchases.scope, "PERSONAL"),
        ),
      )
      .get();
    if (!existing) {
      return c.json({ error: "Conflito: a compra original não existe mais." }, 409);
    }
    if (reqRow.originalUpdatedAt && existing.updatedAt !== reqRow.originalUpdatedAt) {
      return c.json(
        { error: "Conflito: a compra foi alterada após o envio desta solicitação." },
        409,
      );
    }
  }

  // Transição atômica PENDING -> APPROVED (protege contra duplo clique / concorrência)
  const updateRes = await db
    .update(financialApprovalRequests)
    .set({
      status: "APPROVED",
      resolvedAt: now,
      resolvedByUserId: currentUser.id,
    })
    .where(
      and(
        eq(financialApprovalRequests.id, id),
        eq(financialApprovalRequests.targetUserId, currentUser.id),
        eq(financialApprovalRequests.status, "PENDING"),
      ),
    );

  const changes = (updateRes as unknown as { meta?: { changes?: number } }).meta?.changes ?? 1;
  if (changes === 0) {
    return c.json({ error: "Solicitação já foi processada." }, 409);
  }

  // Execução da operação financeira aprovada
  try {
    if (reqRow.operationType === "CREATE_INCOME") {
      const data = incomeInputSchema.parse(proposed);
      const count = data.isRecurring ? data.recurrenceMonths : 1;
      const recurrenceGroupId = data.isRecurring ? crypto.randomUUID() : null;
      const { year: startYear, month: startMonth } = parseYearMonth(data.referenceMonth);
      const { day: receivedDay } = parseISODate(data.receivedDate);

      for (let i = 0; i < count; i++) {
        const target = addMonths(startYear, startMonth, i);
        const refMonth = toYearMonth(target.year, target.month);
        const recDate = i === 0 ? data.receivedDate : clampDate(target.year, target.month, receivedDay);
        await db.insert(incomes).values({
          id: crypto.randomUUID(),
          userId: currentUser.id,
          profileId: targetProfile.id,
          scope: "PERSONAL",
          familyId: null,
          createdByUserId: reqRow.requesterUserId,
          updatedByUserId: reqRow.requesterUserId,
          description: data.description,
          amountCents: data.amountCents,
          receivedDate: recDate,
          referenceMonth: refMonth,
          notes: data.notes ?? null,
          isRecurring: data.isRecurring,
          recurrenceGroupId,
          createdAt: now,
          updatedAt: now,
        });
      }
    } else if (reqRow.operationType === "UPDATE_INCOME") {
      const data = incomeUpdateSchema.parse(proposed);
      await db
        .update(incomes)
        .set({
          description: data.description,
          amountCents: data.amountCents,
          receivedDate: data.receivedDate,
          referenceMonth: data.referenceMonth,
          notes: data.notes ?? null,
          updatedByUserId: reqRow.requesterUserId,
          updatedAt: now,
        })
        .where(eq(incomes.id, reqRow.financialRecordId!));
    } else if (reqRow.operationType === "DELETE_INCOME") {
      await db.delete(incomes).where(eq(incomes.id, reqRow.financialRecordId!));
    } else if (reqRow.operationType === "CREATE_CASH_EXPENSE") {
      const data = cashExpenseSchema.parse(proposed);
      const category = await resolveCategoryForTarget(
        db,
        currentUser.id,
        reqRow.requesterUserId,
        data.categoryId,
      );
      if (!category) throw new Error("Categoria inválida.");
      await db.insert(cashExpenses).values({
        id: crypto.randomUUID(),
        userId: currentUser.id,
        profileId: targetProfile.id,
        scope: "PERSONAL",
        familyId: null,
        createdByUserId: reqRow.requesterUserId,
        updatedByUserId: reqRow.requesterUserId,
        categoryId: category.id,
        description: data.description,
        amountCents: data.amountCents,
        purchaseDate: data.purchaseDate,
        purchaseMonth: data.purchaseDate.slice(0, 7),
        paymentMethod: data.paymentMethod,
        notes: data.notes ?? null,
        createdAt: now,
        updatedAt: now,
      });
    } else if (reqRow.operationType === "UPDATE_CASH_EXPENSE") {
      const data = cashExpenseSchema.parse(proposed);
      const category = await resolveCategoryForTarget(
        db,
        currentUser.id,
        reqRow.requesterUserId,
        data.categoryId,
      );
      if (!category) throw new Error("Categoria inválida.");
      await db
        .update(cashExpenses)
        .set({
          categoryId: category.id,
          description: data.description,
          amountCents: data.amountCents,
          purchaseDate: data.purchaseDate,
          purchaseMonth: data.purchaseDate.slice(0, 7),
          paymentMethod: data.paymentMethod,
          notes: data.notes ?? null,
          updatedByUserId: reqRow.requesterUserId,
          updatedAt: now,
        })
        .where(eq(cashExpenses.id, reqRow.financialRecordId!));
    } else if (reqRow.operationType === "DELETE_CASH_EXPENSE") {
      await db.delete(cashExpenses).where(eq(cashExpenses.id, reqRow.financialRecordId!));
    } else if (reqRow.operationType === "CREATE_CREDIT_PURCHASE") {
      const data = creditPurchaseSchema.parse(proposed);
      const [card, category, person] = await Promise.all([
        db
          .select()
          .from(creditCards)
          .where(
            and(
              eq(creditCards.id, data.cardId),
              eq(creditCards.userId, currentUser.id),
              eq(creditCards.scope, "PERSONAL"),
            ),
          )
          .get(),
        resolveCategoryForTarget(db, currentUser.id, reqRow.requesterUserId, data.categoryId),
        resolvePersonForTarget(db, currentUser.id, reqRow.requesterUserId, data.personId),
      ]);
      if (!card || !category || !person) throw new Error("Cartão, categoria ou responsável inválido.");
      await createCreditPurchaseWithInstallments(db, {
        userId: currentUser.id,
        profileId: targetProfile.id,
        scope: "PERSONAL",
        familyId: null,
        actorUserId: reqRow.requesterUserId,
        card,
        categoryId: category.id,
        personId: person.id,
        description: data.description,
        totalAmountCents: data.totalAmountCents,
        purchaseDate: data.purchaseDate,
        installmentCount: data.installmentCount,
        notes: data.notes ?? null,
      });
    } else if (reqRow.operationType === "UPDATE_CREDIT_PURCHASE") {
      const data = creditPurchaseSchema.parse(proposed);
      const existing = await db
        .select()
        .from(creditPurchases)
        .where(eq(creditPurchases.id, reqRow.financialRecordId!))
        .get();
      const [card, category, person] = await Promise.all([
        db
          .select()
          .from(creditCards)
          .where(
            and(
              eq(creditCards.id, data.cardId),
              eq(creditCards.userId, currentUser.id),
              eq(creditCards.scope, "PERSONAL"),
            ),
          )
          .get(),
        resolveCategoryForTarget(db, currentUser.id, reqRow.requesterUserId, data.categoryId),
        resolvePersonForTarget(db, currentUser.id, reqRow.requesterUserId, data.personId),
      ]);
      if (!existing || !card || !category || !person) {
        throw new Error("Dados da compra inválidos.");
      }
      await updateCreditPurchaseWithInstallments(db, {
        userId: currentUser.id,
        profileId: targetProfile.id,
        scope: "PERSONAL",
        familyId: null,
        actorUserId: reqRow.requesterUserId,
        purchaseId: existing.id,
        card,
        oldCardId: existing.cardId,
        categoryId: category.id,
        personId: person.id,
        description: data.description,
        totalAmountCents: data.totalAmountCents,
        purchaseDate: data.purchaseDate,
        installmentCount: data.installmentCount,
        notes: data.notes ?? null,
      });
    } else if (reqRow.operationType === "DELETE_CREDIT_PURCHASE") {
      const existing = await db
        .select()
        .from(creditPurchases)
        .where(eq(creditPurchases.id, reqRow.financialRecordId!))
        .get();
      if (existing) {
        await deleteCreditPurchaseAndCleanup(db, existing.id, existing.cardId);
      }
    }
  } catch (err) {
    // Reverte status para PENDING se falhar na execução
    await db
      .update(financialApprovalRequests)
      .set({ status: "PENDING", resolvedAt: null, resolvedByUserId: null })
      .where(eq(financialApprovalRequests.id, id));
    return c.json(
      { error: err instanceof Error ? err.message : "Erro ao aplicar operação aprovada." },
      400,
    );
  }

  await createNotification(db, {
    userId: reqRow.requesterUserId,
    familyId: familyCtx.family.id,
    type: "APPROVAL_APPROVED",
    title: "Solicitação aprovada!",
    body: `${currentUser.name} aprovou sua solicitação (${reqRow.operationType}).`,
    referenceId: id,
  });

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId: familyCtx.family.id,
    action: "APPROVAL_REQUEST_APPROVED",
    targetType: "financial_approval_request",
    targetId: id,
    metadata: { operationType: reqRow.operationType, requesterUserId: reqRow.requesterUserId },
  });

  return c.json({ approved: true, id });
});

approvalsRoutes.post("/:id/reject", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json({ error: "Modo Família não está ativo." }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = rejectApprovalRequestSchema.safeParse(body);
  const rejectionReason = parsed.success ? parsed.data.rejectionReason ?? null : null;

  const reqRow = await db
    .select()
    .from(financialApprovalRequests)
    .where(
      and(
        eq(financialApprovalRequests.id, id),
        eq(financialApprovalRequests.familyId, familyCtx.family.id),
      ),
    )
    .get();

  if (!reqRow) {
    return c.json({ error: "Solicitação não encontrada." }, 404);
  }
  if (reqRow.targetUserId !== currentUser.id) {
    return c.json(
      { error: "Apenas o proprietário do painel pode rejeitar esta solicitação." },
      403,
    );
  }
  if (reqRow.status !== "PENDING") {
    return c.json({ error: "Esta solicitação já foi decidida." }, 409);
  }

  const now = new Date().toISOString();
  const updateRes = await db
    .update(financialApprovalRequests)
    .set({
      status: "REJECTED",
      resolvedAt: now,
      resolvedByUserId: currentUser.id,
      rejectionReason,
    })
    .where(
      and(
        eq(financialApprovalRequests.id, id),
        eq(financialApprovalRequests.targetUserId, currentUser.id),
        eq(financialApprovalRequests.status, "PENDING"),
      ),
    );

  const changes = (updateRes as unknown as { meta?: { changes?: number } }).meta?.changes ?? 1;
  if (changes === 0) {
    return c.json({ error: "Solicitação já foi processada." }, 409);
  }

  await createNotification(db, {
    userId: reqRow.requesterUserId,
    familyId: familyCtx.family.id,
    type: "APPROVAL_REJECTED",
    title: "Solicitação rejeitada",
    body: rejectionReason
      ? `${currentUser.name} rejeitou sua solicitação: ${rejectionReason}`
      : `${currentUser.name} rejeitou sua solicitação (${reqRow.operationType}).`,
    referenceId: id,
  });

  await recordAuditLog(db, {
    actorUserId: currentUser.id,
    familyId: familyCtx.family.id,
    action: "APPROVAL_REQUEST_REJECTED",
    targetType: "financial_approval_request",
    targetId: id,
    metadata: { rejectionReason },
  });

  return c.json({ rejected: true, id });
});

approvalsRoutes.post("/:id/cancel", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");
  const id = c.req.param("id");
  const familyCtx = await getActiveFamilyContext(db, currentUser.id);

  if (!familyCtx) {
    return c.json({ error: "Modo Família não está ativo." }, 403);
  }

  const reqRow = await db
    .select()
    .from(financialApprovalRequests)
    .where(
      and(
        eq(financialApprovalRequests.id, id),
        eq(financialApprovalRequests.familyId, familyCtx.family.id),
        eq(financialApprovalRequests.requesterUserId, currentUser.id),
      ),
    )
    .get();

  if (!reqRow) {
    return c.json({ error: "Solicitação não encontrada." }, 404);
  }
  if (reqRow.status !== "PENDING") {
    return c.json({ error: "Somente solicitações pendentes podem ser canceladas." }, 409);
  }

  const now = new Date().toISOString();
  await db
    .update(financialApprovalRequests)
    .set({ status: "CANCELLED", resolvedAt: now, resolvedByUserId: currentUser.id })
    .where(
      and(
        eq(financialApprovalRequests.id, id),
        eq(financialApprovalRequests.status, "PENDING"),
      ),
    );

  return c.json({ cancelled: true });
});
