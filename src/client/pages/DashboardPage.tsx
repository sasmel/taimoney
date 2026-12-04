import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  HandCoins,
  Layers,
  Plus,
  Users,
  Wallet,
} from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import { useDashboardQuery, useSettingsQuery } from "@/hooks/useAppQueries";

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
  const isPositiveBalance = summary.projectedBalanceCents >= 0;

  return (
    <div className="space-y-6">
      {/* Hero: Saldo Disponível Projetado */}
      <div className="relative overflow-hidden rounded-3xl border border-[var(--color-primary)]/35 bg-[var(--color-pink-soft)] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#cfe35b] bg-[var(--color-secondary)] px-3 py-0.5 text-xs font-bold text-[#352630]">
              <span>Saldo disponível projetado · {formatMonthBR(month)}</span>
            </div>
            <p
              className={`font-display text-3xl tracking-tight tabular-nums sm:text-4xl ${
                isPositiveBalance
                  ? "text-[var(--color-text)]"
                  : "text-[var(--color-danger)]"
              }`}
            >
              {formatBRL(summary.projectedBalanceCents)}
            </p>
            <p className="max-w-2xl text-xs font-medium text-[var(--color-text-muted)]">
              Considera receitas e devoluções do mês menos gastos em débito/Pix, valores
              emprestados via Pix e faturas de cartão com vencimento em {formatMonthBR(month)}.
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

      {/* Métricas Principais */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--color-text-muted)]">
              Débito + Pix (à vista)
            </span>
            <span className="rounded-2xl bg-[var(--color-pink-soft)] p-2 text-[var(--color-primary-strong)]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(summary.debitCents + summary.pixExpenseCents)}
          </p>
          <p className="mt-2 text-xs text-[var(--color-text-muted)] tabular-nums">
            Débito: {formatBRL(summary.debitCents)} · Pix: {formatBRL(summary.pixExpenseCents)}
          </p>
        </Card>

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
      </div>

      {/* Segunda linha: Próxima fatura + Parcelas futuras + Responsáveis */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[var(--color-primary)]" />
              Próximo vencimento de fatura
            </CardTitle>
            {nextInvoice && (
              <Badge variant={INVOICE_STATUS_LABELS[nextInvoice.status].variant}>
                {INVOICE_STATUS_LABELS[nextInvoice.status].label}
              </Badge>
            )}
          </CardHeader>

          {nextInvoice ? (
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
          ) : (
            <p className="text-xs text-[var(--color-text-muted)]">
              Nenhuma fatura em aberto encontrada.
            </p>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--color-primary)]" />
              Compromissos futuros
            </CardTitle>
          </CardHeader>
          <div className="space-y-2.5">
            <div>
              <p className="text-xs text-[var(--color-text-muted)]">
                Total em parcelas após {formatMonthBR(month)}
              </p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
                {formatBRL(summary.futureCommittedCents)}
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-[var(--color-border)] pt-2.5 text-xs">
              <span className="text-[var(--color-text-muted)]">
                Saldo pendente a receber (Pix)
              </span>
              <span className="font-bold tabular-nums text-[#4e610d] dark:text-[#e4f482]">
                {formatBRL(pendingLoansTotalCents)}
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--color-primary)]" />
              Cartão no mês por responsável
            </CardTitle>
          </CardHeader>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-[var(--color-lime-soft)] px-3 py-1.5">
              <span className="font-semibold text-[var(--color-text)]">Meus gastos</span>
              <span className="font-bold tabular-nums text-[var(--color-text)]">
                {formatBRL(creditByGroup.self)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[var(--color-pink-soft)] px-3 py-1.5">
              <span className="font-semibold text-[var(--color-text)]">
                {settingsData?.settings?.mosaGroupLabel || "Gastos de Mozi"}
              </span>
              <span className="font-bold tabular-nums text-[var(--color-text)]">
                {formatBRL(creditByGroup.mosa)}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-[var(--color-surface-subtle)] px-3 py-1.5">
              <span className="font-semibold text-[var(--color-text)]">Outras pessoas</span>
              <span className="font-bold tabular-nums text-[var(--color-text)]">
                {formatBRL(creditByGroup.other)}
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Últimos lançamentos */}
      <div className="grid gap-4 lg:grid-cols-2">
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
          {recentCash.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--color-text-muted)]">
              Nenhum gasto no débito ou Pix registrado neste mês.
            </p>
          ) : (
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
          )}
        </Card>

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
          {recentCredit.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--color-text-muted)]">
              Nenhuma compra no cartão registrada ainda.
            </p>
          ) : (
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
          )}
        </Card>
      </div>
    </div>
  );
}
