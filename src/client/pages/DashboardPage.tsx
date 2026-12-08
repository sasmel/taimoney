import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  HandCoins,
  Layers,
  Plus,
  RotateCcw,
  Users,
  Wallet,
} from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import {
  useDashboardQuery,
  useInvalidateFinance,
  useSettingsQuery,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const INVOICE_STATUS_LABELS: Record<
  "open" | "closed" | "paid" | "overdue",
  { label: string; variant: "lime" | "navy" | "amber" | "rose" }
> = {
  open: { label: "Aberta", variant: "amber" },
  closed: { label: "Fechada", variant: "navy" },
  paid: { label: "Paga", variant: "lime" },
  overdue: { label: "Vencida", variant: "rose" },
};

export function DashboardPage() {
  const { month } = useMonth();
  const { panel } = usePanel();
  const { data, isLoading, error } = useDashboardQuery(month, panel);
  const { data: settingsData } = useSettingsQuery();
  const invalidate = useInvalidateFinance();
  const toast = useToast();
  const [settlingPersonId, setSettlingPersonId] = useState<string | null>(null);

  const handleThirdPartySettlement = async (
    personId: string,
    personName: string,
    status: "PENDING" | "PAID" | "ASSUMED",
  ) => {
    setSettlingPersonId(personId);
    try {
      await apiFetch(`/api/dashboard/third-party-settlement?panel=${panel}`, {
        method: "POST",
        body: JSON.stringify({ month, personId, status }),
      });
      if (status === "PAID") {
        toast.success(`Cartão de ${personName} confirmado como pago!`);
      } else if (status === "ASSUMED") {
        toast.success(`Dívida de ${personName} assumida no seu saldo de ${formatMonthBR(month)}.`);
      } else {
        toast.success(`Conferência de ${personName} reaberta.`);
      }
      invalidate(["dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar status.");
    } finally {
      setSettlingPersonId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="p-6 text-center text-sm font-semibold text-[var(--color-danger)]">
        Não foi possível carregar o resumo financeiro de {formatMonthBR(month)}.
      </Card>
    );
  }

  const { summary, creditByGroup, nextInvoice, pendingLoansTotalCents, recentCash, recentCredit } =
    data;
  const thirdPartySummary = data.thirdPartyCardSummary;
  const thirdPartyByPerson = data.thirdPartyCardByPerson || [];
  const thirdPartyPendingCents = thirdPartySummary?.pendingCents || 0;
  const isPositiveBalance = summary.projectedBalanceCents >= 0;

  const cashExpensesTotalCents = summary.debitCents + summary.pixExpenseCents;
  const showIncomeCard = summary.incomeCents > 0;
  const showCashExpensesCard = cashExpensesTotalCents > 0;
  const showCreditCardDueCard = summary.creditCardDueCents > 0;
  const showPixLoansCard = summary.pixLoansOutCents > 0 || summary.pixLoanRecoveriesCents > 0;
  const hasAnyPrimaryMetric =
    showIncomeCard || showCashExpensesCard || showCreditCardDueCard || showPixLoansCard;

  const showVrCard = Boolean(
    data.vrSummary?.hasVr &&
      (data.vrSummary.balanceCents !== 0 ||
        data.vrSummary.incomeCents > 0 ||
        data.vrSummary.spentCents > 0),
  );

  const showNextInvoiceCard = Boolean(nextInvoice && nextInvoice.totalCents > 0);
  const showFutureCommitmentsCard =
    summary.futureCommittedCents > 0 || pendingLoansTotalCents > 0;
  const showCreditByGroupCard =
    creditByGroup.self > 0 || creditByGroup.mosa > 0 || creditByGroup.other > 0;
  const hasAnySecondaryCard =
    showNextInvoiceCard || showFutureCommitmentsCard || showCreditByGroupCard;

  const hasAnyRecentCard = recentCash.length > 0 || recentCredit.length > 0;

  return (
    <div className="space-y-6">
      {/* Hero: Saldo Disponível Projetado */}
      <div className="relative overflow-hidden rounded-3xl border border-[var(--color-primary)]/35 bg-[var(--color-pink-soft)] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#cfe35b] bg-[var(--color-secondary)] px-3 py-0.5 text-xs font-bold text-[#352630]">
              <span>Saldo disponível projetado · {formatMonthBR(month)}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p
                className={`font-display text-3xl tracking-tight tabular-nums sm:text-4xl ${
                  isPositiveBalance
                    ? "text-[var(--color-text)]"
                    : "text-[var(--color-danger)]"
                }`}
              >
                {formatBRL(summary.projectedBalanceCents)}
              </p>
              {thirdPartyPendingCents > 0 && (
                <div
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--color-danger)]/35 bg-[var(--color-danger-soft)] px-3 py-1 text-xs font-extrabold tabular-nums text-[var(--color-danger)]"
                  title="Compras no cartão em nome de outras pessoas ainda aguardando confirmação de pagamento"
                >
                  <span>- {formatBRL(thirdPartyPendingCents)}</span>
                  <span className="font-semibold opacity-90">terceiros no cartão</span>
                </div>
              )}
            </div>
            <p className="max-w-2xl text-xs font-medium text-[var(--color-text-muted)]">
              Considera receitas e devoluções do mês menos gastos em débito/Pix, valores
              emprestados via Pix e suas parcelas de cartão com vencimento em{" "}
              {formatMonthBR(month)}. Compras de terceiros no cartão só reduzem seu saldo se você
              assumir a dívida.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <img
              src="/branding/taimoney-symbol.svg"
              alt="Mascote Taimoney"
              className="hidden h-18 w-auto lg:block"
            />
            <Link to="/despesas?novo=1">
              <Button size="md" className="w-full sm:w-auto">
                <Plus className="h-4 w-4" />
                Débito / Pix
              </Button>
            </Link>
            <Link to="/cartoes?novo=1">
              <Button size="md" variant="secondary" className="w-full sm:w-auto">
                <CreditCard className="h-4 w-4" />
                Compra no cartão
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Conferência de compras de terceiros no cartão (mês de vencimento) */}
      {thirdPartyByPerson.length > 0 && (
        <Card className="space-y-3 border-[var(--color-border)]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--color-primary)]" />
              Cartão de terceiros em {formatMonthBR(month)}
            </CardTitle>
            {thirdPartyPendingCents > 0 ? (
              <Badge variant="rose">Aguardando: {formatBRL(thirdPartyPendingCents)}</Badge>
            ) : (
              <Badge variant="lime">Tudo conferido</Badge>
            )}
          </CardHeader>

          <p className="text-xs text-[var(--color-text-muted)]">
            Esses valores não descontam automaticamente do seu saldo. Confirme quem já pagou no fim
            do mês ou clique em <strong>Assumir dívida</strong> caso precise arcar com o valor.
          </p>

          <div className="divide-y divide-[var(--color-border)]">
            {thirdPartyByPerson.map((person) => {
              const isBusy = settlingPersonId === person.personId;
              return (
                <div
                  key={person.personId}
                  className="flex flex-col justify-between gap-2.5 py-3 first:pt-1 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--color-text)]">
                        {person.personName}
                      </span>
                      {person.status === "PENDING" && (
                        <Badge variant="amber">Aguardando pagamento</Badge>
                      )}
                      {person.status === "PAID" && <Badge variant="lime">Pago</Badge>}
                      {person.status === "ASSUMED" && (
                        <Badge variant="rose">Dívida assumida</Badge>
                      )}
                      {person.status === "MIXED" && <Badge variant="slate">Parcial</Badge>}
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      {person.itemCount} lançamento(s) com vencimento em {formatMonthBR(month)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`mr-1 text-base font-extrabold tabular-nums ${
                        person.status === "PAID"
                          ? "text-[#4e610d] line-through opacity-75 dark:text-[#e4f482]"
                          : "text-[var(--color-danger)]"
                      }`}
                    >
                      {person.status === "PAID"
                        ? formatBRL(person.totalCents)
                        : `- ${formatBRL(person.totalCents)}`}
                    </span>

                    {data.canWriteDirectly && (
                      <>
                        {person.status !== "PAID" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={isBusy}
                            onClick={() =>
                              handleThirdPartySettlement(person.personId, person.personName, "PAID")
                            }
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirmar pago
                          </Button>
                        )}
                        {person.status !== "ASSUMED" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() =>
                              handleThirdPartySettlement(
                                person.personId,
                                person.personName,
                                "ASSUMED",
                              )
                            }
                          >
                            <AlertTriangle className="h-3.5 w-3.5 text-[var(--color-danger)]" />
                            Assumir dívida
                          </Button>
                        )}
                        {person.status !== "PENDING" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={() =>
                              handleThirdPartySettlement(
                                person.personId,
                                person.personName,
                                "PENDING",
                              )
                            }
                            title="Voltar para aguardando pagamento"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reabrir
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Métricas Principais */}
      {hasAnyPrimaryMetric && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {showIncomeCard && (
            <Card tone="lime">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--color-text-muted)]">
                  Receita mensal
                </span>
                <span className="rounded-2xl bg-[var(--color-secondary)] p-2 text-[#352630] border border-[#cfe35b]">
                  <ArrowDownLeft className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
                {formatBRL(summary.incomeCents)}
              </p>
              <Link
                to="/receitas"
                className="mt-2 inline-block text-xs font-bold text-[#4e610d] hover:underline dark:text-[#e4f482]"
              >
                Gerenciar receitas →
              </Link>
            </Card>
          )}

          {showCashExpensesCard && (
            <Card>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--color-text-muted)]">
                  Débito ou Pix
                </span>
                <span className="rounded-2xl bg-[var(--color-pink-soft)] p-2 text-[var(--color-primary-strong)]">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
                {formatBRL(cashExpensesTotalCents)}
              </p>
              <Link
                to="/despesas"
                className="mt-2 inline-block text-xs font-bold text-[var(--color-primary-strong)] hover:underline"
              >
                Gerenciar despesas →
              </Link>
            </Card>
          )}

          {showCreditCardDueCard && (
            <Card>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--color-text-muted)]">
                  Cartão com vencimento no mês
                </span>
                <span className="rounded-2xl bg-[var(--color-pink-soft)] p-2 text-[var(--color-primary-strong)]">
                  <CreditCard className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
                {formatBRL(summary.creditCardDueCents)}
              </p>
              <Link
                to="/faturas"
                className="mt-2 inline-block text-xs font-bold text-[var(--color-primary-strong)] hover:underline"
              >
                Conferir faturas →
              </Link>
            </Card>
          )}

          {showPixLoansCard && (
            <Card>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[var(--color-text-muted)]">
                  Pix emprestados no mês
                </span>
                <span className="rounded-2xl bg-[var(--color-lime-soft)] p-2 text-[#4e610d] dark:text-[#e4f482]">
                  <HandCoins className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
                {formatBRL(summary.pixLoansOutCents)}
              </p>
              <p className="mt-2 text-xs text-[var(--color-text-muted)] tabular-nums">
                Devolvido no mês: {formatBRL(summary.pixLoanRecoveriesCents)}
              </p>
            </Card>
          )}
        </div>
      )}

      {/* Cartão dedicado de VR (valor à parte) */}
      {showVrCard && data.vrSummary && (
        <Card tone="lime" className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="pink">Somente VR · Pré-pago à parte</Badge>
            </div>
            <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
              Saldo VR: {formatBRL(data.vrSummary.balanceCents)}
            </p>
            <p className="mt-1 text-xs text-[var(--color-text-muted)] tabular-nums">
              Créditos VR no mês: <strong className="text-[var(--color-text)]">{formatBRL(data.vrSummary.incomeCents)}</strong>{" "}
              · Gastos no VR: <strong className="text-[var(--color-text)]">{formatBRL(data.vrSummary.spentCents)}</strong>{" "}
              (não entra no saldo da conta corrente)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/receitas"
              className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs font-bold text-[var(--color-text)] hover:border-[var(--color-primary)]"
            >
              + Crédito VR
            </Link>
            <Link
              to="/cartoes"
              className="rounded-2xl bg-[var(--color-primary)] px-3 py-2 text-xs font-bold text-[var(--color-primary-ink)]"
            >
              Usar VR
            </Link>
          </div>
        </Card>
      )}

      {/* Segunda linha: Próxima fatura + Parcelas futuras + Responsáveis */}
      {hasAnySecondaryCard && (
        <div className="grid gap-4 lg:grid-cols-3">
          {showNextInvoiceCard && nextInvoice && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-[var(--color-primary)]" />
                  Próximo vencimento de fatura
                </CardTitle>
                <Badge variant={INVOICE_STATUS_LABELS[nextInvoice.status].variant}>
                  {INVOICE_STATUS_LABELS[nextInvoice.status].label}
                </Badge>
              </CardHeader>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-bold text-[var(--color-text)]">
                    {nextInvoice.cardName}
                  </span>
                  <span className="text-xl font-extrabold tabular-nums text-[var(--color-text)]">
                    {formatBRL(nextInvoice.totalCents)}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Fecha em {formatDateBR(nextInvoice.closingDate)} · Vence em{" "}
                  <strong className="text-[var(--color-text)]">
                    {formatDateBR(nextInvoice.dueDate)}
                  </strong>
                </p>
                <Link
                  to={`/faturas?id=${nextInvoice.id}`}
                  className="inline-block pt-1 text-xs font-bold text-[var(--color-primary-strong)] hover:underline"
                >
                  Abrir detalhes da fatura →
                </Link>
              </div>
            </Card>
          )}

          {showFutureCommitmentsCard && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[var(--color-primary)]" />
                  Compromissos futuros
                </CardTitle>
              </CardHeader>
              <div className="space-y-2.5">
                {summary.futureCommittedCents > 0 && (
                  <div>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Total em parcelas após {formatMonthBR(month)}
                    </p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
                      {formatBRL(summary.futureCommittedCents)}
                    </p>
                  </div>
                )}
                {pendingLoansTotalCents > 0 && (
                  <div
                    className={`flex items-center justify-between text-xs ${
                      summary.futureCommittedCents > 0
                        ? "border-t border-[var(--color-border)] pt-2.5"
                        : ""
                    }`}
                  >
                    <span className="text-[var(--color-text-muted)]">
                      Saldo pendente a receber (Pix)
                    </span>
                    <span className="font-bold tabular-nums text-[#4e610d] dark:text-[#e4f482]">
                      {formatBRL(pendingLoansTotalCents)}
                    </span>
                  </div>
                )}
              </div>
            </Card>
          )}

          {showCreditByGroupCard && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--color-primary)]" />
                  Cartão no mês por responsável
                </CardTitle>
              </CardHeader>
              <div className="space-y-2.5 text-xs">
                {creditByGroup.self > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-[var(--color-lime-soft)] px-3 py-1.5">
                    <span className="font-semibold text-[var(--color-text)]">Meus gastos</span>
                    <span className="font-bold tabular-nums text-[var(--color-text)]">
                      {formatBRL(creditByGroup.self)}
                    </span>
                  </div>
                )}
                {creditByGroup.mosa > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-[var(--color-pink-soft)] px-3 py-1.5">
                    <span className="font-semibold text-[var(--color-text)]">
                      {settingsData?.settings?.mosaGroupLabel || "Gastos de Mozi"}
                    </span>
                    <span className="font-bold tabular-nums text-[var(--color-text)]">
                      {formatBRL(creditByGroup.mosa)}
                    </span>
                  </div>
                )}
                {creditByGroup.other > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-[var(--color-surface-subtle)] px-3 py-1.5">
                    <span className="font-semibold text-[var(--color-text)]">Outras pessoas</span>
                    <span className="font-bold tabular-nums text-[var(--color-text)]">
                      {formatBRL(creditByGroup.other)}
                    </span>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Últimos lançamentos */}
      {hasAnyRecentCard && (
        <div className="grid gap-4 lg:grid-cols-2">
          {recentCash.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Últimos gastos no Débito e Pix ({formatMonthBR(month)})</CardTitle>
                <Link
                  to="/despesas"
                  className="text-xs font-bold text-[var(--color-primary-strong)] hover:underline"
                >
                  Ver todos
                </Link>
              </CardHeader>
              <ul className="divide-y divide-[var(--color-border)]">
                {recentCash.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--color-text)]">
                        {item.description}
                      </p>
                      <p className="text-xs text-[var(--color-text-muted)]">
                        {formatDateBR(item.date)} · {item.categoryName} ·{" "}
                        {item.kind === "pix" ? "Pix" : "Débito"}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold tabular-nums text-[var(--color-text)]">
                      {formatBRL(item.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {recentCredit.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Compras recentes no cartão (por data real)</CardTitle>
                <Link
                  to="/cartoes"
                  className="text-xs font-bold text-[var(--color-primary-strong)] hover:underline"
                >
                  Gerenciar
                </Link>
              </CardHeader>
              <ul className="divide-y divide-[var(--color-border)]">
                {recentCredit.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--color-text)]">
                        {item.description}
                      </p>
                      <p className="text-xs text-[var(--color-text-muted)]">
                        {formatDateBR(item.date)} · {item.cardName} · {item.personName} ·{" "}
                        {item.installmentCount}x
                      </p>
                    </div>
                    <span className="shrink-0 flex items-center gap-1 text-sm font-extrabold tabular-nums text-[var(--color-text)]">
                      <ArrowUpRight className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                      {formatBRL(item.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
