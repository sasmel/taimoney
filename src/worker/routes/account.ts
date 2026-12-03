import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Env } from "../auth";
import {
  cashExpenses,
  creditCards,
  creditPurchases,
  expenseCategories,
  financialProfiles,
  financialSettings,
  incomes,
  installments,
  invoiceAdjustments,
  invoices,
  loanRepayments,
  people,
  pixLoans,
  user as userTable,
} from "../db/schema";
import type { AppVariables } from "../middleware/auth";

export const accountRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

accountRoutes.get("/export", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  const [
    profile,
    settings,
    categories,
    peopleList,
    incomeRows,
    cashRows,
    cardRows,
    invoiceRows,
    purchaseRows,
    installmentRows,
    adjustmentRows,
    loanRows,
    repaymentRows,
  ] = await Promise.all([
    db.select().from(financialProfiles).where(eq(financialProfiles.ownerUserId, currentUser.id)).all(),
    db.select().from(financialSettings).where(eq(financialSettings.userId, currentUser.id)).all(),
    db.select().from(expenseCategories).where(eq(expenseCategories.userId, currentUser.id)).all(),
    db.select().from(people).where(eq(people.userId, currentUser.id)).all(),
    db.select().from(incomes).where(eq(incomes.userId, currentUser.id)).all(),
    db.select().from(cashExpenses).where(eq(cashExpenses.userId, currentUser.id)).all(),
    db.select().from(creditCards).where(eq(creditCards.userId, currentUser.id)).all(),
    db.select().from(invoices).where(eq(invoices.userId, currentUser.id)).all(),
    db.select().from(creditPurchases).where(eq(creditPurchases.userId, currentUser.id)).all(),
    db.select().from(installments).where(eq(installments.userId, currentUser.id)).all(),
    db.select().from(invoiceAdjustments).where(eq(invoiceAdjustments.userId, currentUser.id)).all(),
    db.select().from(pixLoans).where(eq(pixLoans.userId, currentUser.id)).all(),
    db.select().from(loanRepayments).where(eq(loanRepayments.userId, currentUser.id)).all(),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    application: "Taimoney",
    lgpdNotice: "Exportação integral dos dados pessoais e financeiros vinculados à conta.",
    user: currentUser,
    financialProfiles: profile,
    financialSettings: settings,
    expenseCategories: categories,
    people: peopleList,
    incomes: incomeRows,
    cashExpenses: cashRows,
    creditCards: cardRows,
    invoices: invoiceRows,
    creditPurchases: purchaseRows,
    installments: installmentRows,
    invoiceAdjustments: adjustmentRows,
    pixLoans: loanRows,
    loanRepayments: repaymentRows,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="taimoney-dados-lgpd.json"`,
      "Cache-Control": "no-store",
    },
  });
});

accountRoutes.delete("/", async (c) => {
  const db = c.get("db");
  const currentUser = c.get("user");

  // Exclusão em ordem segura para SQLite / D1 independente de PRAGMA foreign_keys
  await db.delete(loanRepayments).where(eq(loanRepayments.userId, currentUser.id));
  await db.delete(pixLoans).where(eq(pixLoans.userId, currentUser.id));
  await db.delete(invoiceAdjustments).where(eq(invoiceAdjustments.userId, currentUser.id));
  await db.delete(installments).where(eq(installments.userId, currentUser.id));
  await db.delete(creditPurchases).where(eq(creditPurchases.userId, currentUser.id));
  await db.delete(invoices).where(eq(invoices.userId, currentUser.id));
  await db.delete(creditCards).where(eq(creditCards.userId, currentUser.id));
  await db.delete(cashExpenses).where(eq(cashExpenses.userId, currentUser.id));
  await db.delete(incomes).where(eq(incomes.userId, currentUser.id));
  await db.delete(people).where(eq(people.userId, currentUser.id));
  await db.delete(expenseCategories).where(eq(expenseCategories.userId, currentUser.id));
  await db.delete(financialSettings).where(eq(financialSettings.userId, currentUser.id));
  await db.delete(financialProfiles).where(eq(financialProfiles.ownerUserId, currentUser.id));
  await db.delete(userTable).where(eq(userTable.id, currentUser.id));

  return c.json({ deleted: true });
});
