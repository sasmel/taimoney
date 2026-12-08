import { useState } from "react";
import { Download, Printer } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { PdfPreviewModal } from "@/components/PdfPreviewModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import { useReportsQuery } from "@/hooks/useAppQueries";
import { createReportPdfAsset, type GeneratedPdfAsset } from "@/lib/pdf-generator";

const BRAND_CHART_COLORS = [
  "#FF5097",
  "#C5DC4A",
  "#B80D57",
  "#796B74",
  "#FF85B8",
  "#8EA824",
  "#352630",
];

export function ReportsPage() {
  const { month } = useMonth();
  const { panel } = usePanel();
  const toast = useToast();
  const [monthsWindow, setMonthsWindow] = useState(6);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<GeneratedPdfAsset | null>(null);
  const { data, isLoading } = useReportsQuery(month, monthsWindow, panel);

  const handleDownloadCsv = () => {
    window.location.href = `/api/reports/export.csv?month=${encodeURIComponent(month)}&panel=${panel}`;
  };

  const handlePrint = async () => {
    if (!data) return;
    setGeneratingPdf(true);
    setPreviewOpen(true);
    setPreviewAsset(null);
    try {
      const asset = await createReportPdfAsset(data, formatMonthBR(month));
      setPreviewAsset(asset);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar PDF do relatório.");
      setPreviewOpen(false);
    } finally {
      setGeneratingPdf(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
        <div className="h-64 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      </div>
    );
  }

  const seriesChartData = data.monthlySeries.map((m) => ({
    label: m.label,
    Receitas: Number((m.incomeCents / 100).toFixed(2)),
    Saídas: Number((m.outflowsCents / 100).toFixed(2)),
    Cartão: Number((m.creditCardDueCents / 100).toFixed(2)),
  }));

  const futureChartData = data.futureCommitments.map((f) => ({
    label: f.label,
    Parcelas: Number((f.totalCents / 100).toFixed(2)),
  }));

  return (
    <div className="space-y-6">
      {/* Cabeçalho oficial com logotipo para Impressão / PDF */}
      <div className="print-only items-center justify-between border-b-2 border-[#FF5097] pb-4 mb-4">
        <div className="flex items-center gap-3">
          <img
            src="/branding/taimoney-logo-light.svg"
            alt="Taimoney"
            className="h-14 w-auto object-contain"
          />
          <div>
            <p className="font-display text-lg text-[#352630]">Relatório Financeiro</p>
            <p className="text-xs font-semibold text-[#796B74]">
              Referência: {formatMonthBR(month)}
            </p>
          </div>
        </div>
        <div className="text-right text-[11px] text-[#796B74]">
          <p className="font-bold text-[#352630]">Taimoney®</p>
          <p>Emitido em {new Date().toLocaleDateString("pt-BR")}</p>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">
            Relatórios e Histórico · {formatMonthBR(month)}
          </h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Visão consolidada por categoria, responsável no cartão, faturas, empréstimos e
            compromissos futuros.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <Select
            value={String(monthsWindow)}
            onChange={(e) => setMonthsWindow(Number(e.target.value))}
          >
            <option value="3">Últimos 3 meses</option>
            <option value="6">Últimos 6 meses</option>
            <option value="12">Últimos 12 meses</option>
          </Select>

          <Button variant="secondary" onClick={handleDownloadCsv}>
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
          <Button disabled={generatingPdf} onClick={() => void handlePrint()}>
            <Printer className="h-4 w-4" />
            {generatingPdf ? "Gerando PDF..." : "Salvar / Compartilhar PDF"}
          </Button>
        </div>
      </div>

      {/* Resumo consolidado do mês */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card tone="lime" className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Receitas</p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(data.summary.incomeCents)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Débito + Pix</p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(data.summary.debitCents + data.summary.pixExpenseCents)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Cartão (vencimento)</p>
          <p className="mt-1 text-lg font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(data.summary.creditCardDueCents)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">
            Pix Emprestado / Devolvido
          </p>
          <p className="mt-1 text-sm font-extrabold tabular-nums text-[var(--color-text)]">
            −{formatBRL(data.loansSummary.lentInMonthCents)} / +
            {formatBRL(data.loansSummary.repaidInMonthCents)}
          </p>
        </Card>
        <Card tone="pink" className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Saldo projetado</p>
          <p
            className={`mt-1 text-lg font-extrabold tabular-nums ${
              data.summary.projectedBalanceCents >= 0
                ? "text-[var(--color-text)]"
                : "text-[var(--color-danger)]"
            }`}
          >
            {formatBRL(data.summary.projectedBalanceCents)}
          </p>
        </Card>
      </div>

      {/* Gráficos principais */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Receitas vs Saídas ({monthsWindow} meses)</CardTitle>
          </CardHeader>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={seriesChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0e5eb" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip
                  formatter={(value) => formatBRL(Math.round(Number(value || 0) * 100))}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Receitas" fill="#CFE35B" radius={[8, 8, 0, 0]} />
                <Bar dataKey="Saídas" fill="#FF5097" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Despesas por categoria ({formatMonthBR(month)})</CardTitle>
          </CardHeader>
          {data.byCategory.length === 0 ? (
            <p className="py-16 text-center text-xs text-[var(--color-text-muted)]">
              Nenhuma despesa registrada para este mês.
            </p>
          ) : (
            <div className="grid items-center gap-4 sm:grid-cols-2">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.byCategory}
                      dataKey="totalCents"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {data.byCategory.map((entry, idx) => (
                        <Cell
                          key={entry.categoryId}
                          fill={BRAND_CHART_COLORS[idx % BRAND_CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value) => formatBRL(Number(value || 0))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-1.5 text-xs">
                {data.byCategory.map((cat, idx) => (
                  <li key={cat.categoryId} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: BRAND_CHART_COLORS[idx % BRAND_CHART_COLORS.length],
                        }}
                      />
                      <span className="truncate font-semibold">{cat.name}</span>
                    </span>
                    <strong className="tabular-nums">{formatBRL(cat.totalCents)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {/* Cartão por responsável & Parcelas futuras */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Gastos no cartão por responsável ({formatMonthBR(month)})</CardTitle>
          </CardHeader>
          {data.creditByPerson.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--color-text-muted)]">
              Nenhuma parcela com vencimento neste mês.
            </p>
          ) : (
            <div className="space-y-3">
              {data.creditByPerson.map((person, idx) => (
                <div
                  key={person.personId}
                  className="flex items-center justify-between rounded-2xl bg-[var(--color-pink-soft)] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{
                        backgroundColor: BRAND_CHART_COLORS[idx % BRAND_CHART_COLORS.length],
                      }}
                    />
                    <span className="font-bold text-[var(--color-text)]">{person.name}</span>
                  </div>
                  <span className="text-sm font-extrabold tabular-nums text-[var(--color-text)]">
                    {formatBRL(person.totalCents)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Compromissos em parcelas futuras</CardTitle>
          </CardHeader>
          {futureChartData.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--color-text-muted)]">
              Nenhuma parcela futura comprometida após {formatMonthBR(month)}.
            </p>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={futureChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0e5eb" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) => formatBRL(Math.round(Number(value || 0) * 100))}
                  />
                  <Bar dataKey="Parcelas" fill="#FF5097" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Relatórios detalhados por pessoa: Dívidas no cartão & Empréstimos de Pix */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Dívidas no cartão por responsável ({formatMonthBR(month)})</CardTitle>
            {(data.creditDebtsByPerson || []).length > 0 && (
              <Badge variant="pink">
                Total:{" "}
                {formatBRL(
                  (data.creditDebtsByPerson || []).reduce((sum, g) => sum + g.totalCents, 0),
                )}
              </Badge>
            )}
          </CardHeader>
          {!data.creditDebtsByPerson || data.creditDebtsByPerson.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--color-text-muted)]">
              Nenhuma compra de terceiros no cartão vencendo em {formatMonthBR(month)}.
            </p>
          ) : (
            <div className="space-y-4">
              {data.creditDebtsByPerson.map((group) => (
                <div
                  key={group.personId}
                  className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-pink-soft)]/50 p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-[var(--color-border)] pb-2">
                    <span className="font-display text-base text-[var(--color-text)]">
                      {group.name}
                    </span>
                    <span className="text-sm font-extrabold tabular-nums text-[var(--color-primary-strong)]">
                      {formatBRL(group.totalCents)}
                    </span>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {group.items.map((item) => (
                      <li
                        key={item.installmentId}
                        className="flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--color-text)]">
                            {item.description}
                            {item.totalInstallments > 1
                              ? ` (${item.installmentNumber}/${item.totalInstallments})`
                              : ""}
                          </p>
                          <p className="text-[11px] text-[var(--color-text-muted)]">
                            {item.cardName} · Compra em {formatDateBR(item.purchaseDate)}
                          </p>
                        </div>
                        <span className="shrink-0 font-extrabold tabular-nums text-[var(--color-text)]">
                          {formatBRL(item.amountCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Relatório de empréstimos de Pix</CardTitle>
            {(data.pixLoansByPerson || []).length > 0 && (
              <Badge variant="lime">
                Pendente:{" "}
                {formatBRL(
                  (data.pixLoansByPerson || []).reduce((sum, g) => sum + g.totalPendingCents, 0),
                )}
              </Badge>
            )}
          </CardHeader>
          {!data.pixLoansByPerson || data.pixLoansByPerson.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--color-text-muted)]">
              Nenhum empréstimo via Pix registrado até o momento.
            </p>
          ) : (
            <div className="space-y-4">
              {data.pixLoansByPerson.map((group) => (
                <div
                  key={group.personName}
                  className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-lime-soft)]/50 p-3.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--color-border)] pb-2">
                    <span className="font-display text-base text-[var(--color-text)]">
                      {group.personName}
                    </span>
                    <div className="flex items-center gap-2">
                      <Badge variant={group.totalPendingCents === 0 ? "lime" : "amber"}>
                        {group.totalPendingCents === 0
                          ? "Quitado"
                          : `Falta ${formatBRL(group.totalPendingCents)}`}
                      </Badge>
                    </div>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {group.items.map((item) => (
                      <li key={item.id} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--color-text)]">{item.description}</p>
                          <p className="text-[11px] text-[var(--color-text-muted)]">
                            {formatDateBR(item.transferDate)}
                            {item.repaidCents > 0
                              ? ` · Devolvido ${formatBRL(item.repaidCents)}`
                              : ""}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="font-extrabold tabular-nums text-[var(--color-text)]">
                            {formatBRL(item.amountCents)}
                          </span>
                          {item.status === "partial" && (
                            <p className="text-[10px] font-bold text-[var(--color-primary-strong)] tabular-nums">
                              Resta {formatBRL(item.pendingCents)}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Faturas do mês e Parcelas futuras detalhadas */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Faturas com vencimento em {formatMonthBR(month)}</CardTitle>
          </CardHeader>
          {data.monthInvoices.length === 0 ? (
            <p className="py-4 text-xs text-[var(--color-text-muted)]">
              Sem faturas vencendo neste mês.
            </p>
          ) : (
            <div className="divide-y divide-[var(--color-border)] text-xs">
              {data.monthInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-bold text-[var(--color-text)]">{inv.cardName}</p>
                    <p className="text-[var(--color-text-muted)]">
                      Vencimento: {formatDateBR(inv.dueDate)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-extrabold tabular-nums text-[var(--color-text)]">
                      {formatBRL(inv.calculatedTotalCents)}
                    </p>
                    <Badge variant={inv.status === "paid" ? "lime" : "amber"}>
                      {inv.status === "paid"
                        ? "Paga"
                        : inv.status === "overdue"
                          ? "Vencida"
                          : inv.status === "closed"
                            ? "Fechada"
                            : "Aberta"}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Próximas parcelas (após {formatMonthBR(month)})</CardTitle>
          </CardHeader>
          {data.futureInstallmentDetails.length === 0 ? (
            <p className="py-4 text-xs text-[var(--color-text-muted)]">
              Nenhuma parcela futura encontrada.
            </p>
          ) : (
            <div className="max-h-64 divide-y divide-[var(--color-border)] overflow-y-auto text-xs">
              {data.futureInstallmentDetails.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[var(--color-text)]">
                      {item.description} ({item.installmentLabel})
                    </p>
                    <p className="text-[var(--color-text-muted)]">
                      {item.cardName} · {item.personName} · Vence {formatDateBR(item.dueDate)}
                    </p>
                  </div>
                  <span className="shrink-0 font-extrabold tabular-nums text-[var(--color-text)]">
                    {formatBRL(item.amountCents)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <PdfPreviewModal
        open={previewOpen}
        onClose={() => {
          setPreviewOpen(false);
          setPreviewAsset(null);
        }}
        title={`Relatório Financeiro · ${formatMonthBR(month)}`}
        asset={previewAsset}
        loading={generatingPdf}
      >
        <div className="space-y-5 text-[#352630]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#FF5097] pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/branding/taimoney-logo-light.svg"
                alt="Taimoney"
                className="h-12 w-auto object-contain"
              />
              <div>
                <p className="font-display text-xl text-[#352630]">Relatório Financeiro</p>
                <p className="text-xs font-semibold text-[#796B74]">
                  Referência: {formatMonthBR(month)}
                </p>
              </div>
            </div>
            <p className="text-xs font-bold text-[#352630]">Taimoney®</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-[#F6FAD9] p-3">
              <p className="text-[11px] font-bold text-[#796B74]">Receitas</p>
              <p className="mt-1 text-base font-extrabold tabular-nums">
                {formatBRL(data.summary.incomeCents)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FFF0F6] p-3">
              <p className="text-[11px] font-bold text-[#796B74]">Débito ou Pix</p>
              <p className="mt-1 text-base font-extrabold tabular-nums">
                {formatBRL(data.summary.debitCents + data.summary.pixExpenseCents)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FFF0F6] p-3">
              <p className="text-[11px] font-bold text-[#796B74]">Cartão no mês</p>
              <p className="mt-1 text-base font-extrabold tabular-nums">
                {formatBRL(data.summary.creditCardDueCents)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FFF0F6] p-3">
              <p className="text-[11px] font-bold text-[#796B74]">Saldo projetado</p>
              <p className="mt-1 text-base font-extrabold tabular-nums">
                {formatBRL(data.summary.projectedBalanceCents)}
              </p>
            </div>
          </div>

          {(data.creditDebtsByPerson || []).length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase text-[#B80D57]">
                Dívidas no cartão por responsável
              </p>
              {(data.creditDebtsByPerson || []).map((group) => (
                <div key={group.personId} className="rounded-2xl border border-[#F0E5EB] p-3">
                  <div className="flex items-center justify-between border-b border-[#F0E5EB] pb-1.5 text-xs font-extrabold">
                    <span>{group.name}</span>
                    <span className="tabular-nums text-[#B80D57]">
                      {formatBRL(group.totalCents)}
                    </span>
                  </div>
                  <ul className="divide-y divide-[#F0E5EB] pt-1 text-xs">
                    {group.items.map((item) => (
                      <li key={item.installmentId} className="flex justify-between gap-2 py-1">
                        <span className="truncate">
                          {item.description}
                          {item.totalInstallments > 1
                            ? ` (${item.installmentNumber}/${item.totalInstallments})`
                            : ""}{" "}
                          — {item.cardName}
                        </span>
                        <span className="shrink-0 font-bold tabular-nums">
                          {formatBRL(item.amountCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {(data.pixLoansByPerson || []).length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase text-[#4e610d]">
                Empréstimos de Pix por pessoa
              </p>
              {(data.pixLoansByPerson || []).map((group) => (
                <div key={group.personName} className="rounded-2xl border border-[#cfe35b] bg-[#F6FAD9]/40 p-3">
                  <div className="flex items-center justify-between border-b border-[#cfe35b]/60 pb-1.5 text-xs font-extrabold">
                    <span>{group.personName}</span>
                    <span className="tabular-nums text-[#4e610d]">
                      Pendente: {formatBRL(group.totalPendingCents)}
                    </span>
                  </div>
                  <ul className="divide-y divide-[#cfe35b]/40 pt-1 text-xs">
                    {group.items.map((item) => (
                      <li key={item.id} className="flex justify-between gap-2 py-1">
                        <span className="truncate">
                          {item.description} ({formatDateBR(item.transferDate)})
                        </span>
                        <span className="shrink-0 font-bold tabular-nums">
                          {formatBRL(item.pendingCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {data.byCategory.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold uppercase text-[#796B74]">
                Gastos por categoria
              </p>
              <ul className="divide-y divide-[#F0E5EB] text-xs">
                {data.byCategory.map((cat) => (
                  <li key={cat.categoryId} className="flex justify-between py-1.5">
                    <span>{cat.name}</span>
                    <span className="font-bold tabular-nums">{formatBRL(cat.totalCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#F0E5EB] pt-3 text-[11px] text-[#796B74]">
            <div className="flex items-center gap-2">
              <img src="/branding/taimoney-symbol.svg" alt="Taimoney" className="h-5 w-5" />
              <span className="font-bold text-[#352630]">Taimoney®</span>
              <span>— Controle Financeiro Pessoal</span>
            </div>
            <span>Relatório de {formatMonthBR(month)}</span>
          </div>
        </div>
      </PdfPreviewModal>
    </div>
  );
}
