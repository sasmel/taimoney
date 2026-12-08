import { and, eq, gte, or, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import { panelSchema } from "../../shared";
import type { Env } from "../auth";
import type { AppVariables } from "../middleware/auth";
import { resolvePanelContext, type ResolvedPanelContext } from "./family-auth";

export async function parseAndResolvePanel(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  options?: { requireWrite?: boolean },
): Promise<
  | { ok: true; ctx: ResolvedPanelContext }
  | { ok: false; response: Response }
> {
  const rawPanel = c.req.query("panel") || "me";
  const parsed = panelSchema.safeParse(rawPanel);
  if (!parsed.success) {
    return {
      ok: false,
      response: c.json({ error: "Painel inválido. Use me, shared ou partner." }, 400),
    };
  }

  const db = c.get("db");
  const user = c.get("user");
  const resolved = await resolvePanelContext(db, user.id, parsed.data);
  if (!resolved.ok) {
    return {
      ok: false,
      response: c.json({ error: resolved.error }, resolved.status),
    };
  }

  if (options?.requireWrite && !resolved.ctx.canWriteDirectly) {
    const errorMessage =
      resolved.ctx.panel === "shared"
        ? "O painel Conjunto exibe a soma automática das receitas e despesas dos dois membros. Para adicionar ou editar lançamentos, use o painel Meu."
        : "Alterações no painel pessoal do parceiro exigem envio de solicitação para aprovação.";
    return {
      ok: false,
      response: c.json({ error: errorMessage }, 403),
    };
  }

  return { ok: true, ctx: resolved.ctx };
}

export function buildScopeFilter(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any,
  ctx: ResolvedPanelContext,
): SQL {
  if (ctx.panel === "shared" && ctx.familyContext) {
    const myPersonal = and(
      eq(table.userId, ctx.familyContext.myMember.userId),
      eq(table.scope, "PERSONAL"),
    )!;

    const partnerConditions: SQL[] = [
      eq(table.userId, ctx.familyContext.partnerMember.userId),
      eq(table.scope, "PERSONAL"),
    ];
    if (ctx.historicalMinCreatedAt && table.createdAt) {
      partnerConditions.push(gte(table.createdAt, ctx.historicalMinCreatedAt));
    }
    const partnerPersonal = and(...partnerConditions)!;

    const legacyShared = and(eq(table.scope, "SHARED"), eq(table.familyId, ctx.familyId!))!;
    return or(myPersonal, partnerPersonal, legacyShared)!;
  }

  if (ctx.scope === "SHARED") {
    return and(eq(table.scope, "SHARED"), eq(table.familyId, ctx.familyId!))!;
  }

  const conditions: SQL[] = [
    eq(table.userId, ctx.targetUserId),
    eq(table.scope, "PERSONAL"),
  ];
  if (ctx.historicalMinCreatedAt && table.createdAt) {
    conditions.push(gte(table.createdAt, ctx.historicalMinCreatedAt));
  }
  return and(...conditions)!;
}
