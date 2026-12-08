import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  FileText,
  Plus,
  Trash2,
} from "lucide-react";
import { formatBRL, parseBRLToCents } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR, getTodayInTimezone } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import {
  useCardsQuery,
  useInvalidateFinance,
  useInvoiceDetailQuery,
  useInvoicesQuery,
  useSettingsQuery,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const STATUS_STYLE: Record<
  "open" | "closed" | "paid" | "overdue",
  { label: string; variant: "amber" | "navy" | "lime" | "rose" }
> = {
  open: { label: "Aberta", variant: "amber" },
  closed: { label: "Fechada", variant: "navy" },
  paid: { label: "Paga", variant: "lime" },
  overdue: { label: "Vencida", variant: "rose" },
};

export function InvoicesPage() {
  const { month, timezone } = useMonth();
  const { panel } = usePanel();
  const isPartnerPanel = panel === "partner";
  const isSharedPanel = panel === "shared";
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const { data: settingsData } = useSettingsQuery();

  const [cardFilter, setCardFilter] = useState("");
  const [scope, setScope] = useState<"month" | "all">("all");
  const { data: cardsData } = useCardsQuery(panel);
  const { data: invoicesData, isLoading } = useInvoicesQuery(
    cardFilter || undefined,
    scope === "month" ? month : undefined,
    panel,
  );

  const invoices = invoicesData?.items || [];
  const cards = cardsData?.items || [];

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    searchParams.get("id"),
  );

  useEffect(() => {
    const queryId = searchParams.get("id");
    if (queryId) {
      setSelectedInvoiceId(queryId);
      return;
    }
    if (!selectedInvoiceId && invoices.length > 0) {
      const monthMatch = invoices.find((i) => i.dueMonth === month);
      setSelectedInvoiceId((monthMatch || invoices[0]).id);
    }
  }, [invoices, month, searchParams, selectedInvoiceId]);

  const { data: detailData } = useInvoiceDetailQuery(selectedInvoiceId, panel);
  const detail = detailData?.item;

  // Conferência banco
  const [bankTotalCents, setBankTotalCents] = useState(0);
  useEffect(() => {
    if (detail) {
      setBankTotalCents(detail.bankReportedTotalCents ?? 0);
    }
  }, [detail?.id, detail?.bankReportedTotalCents]);

  // Modal de pagamento
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paidAt, setPaidAt] = useState(() => getTodayInTimezone(timezone));
  const [paidAmountCents, setPaidAmountCents] = useState(0);
  const [paymentNotes, setPaymentNotes] = useState("");

  // Modal de ajuste
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjDesc, setAdjDesc] = useState("");
  const [adjSign, setAdjSign] = useState<"charge" | "credit">("charge");
  const [adjAmountStr, setAdjAmountStr] = useState("");

  // Modal de mover parcela (ajuste excepcional)
  const [moveTarget, setMoveTarget] = useState<{
    installmentId: string;
    description: string;
    currentCycleYear: number;
    currentCycleMonth: number;
  } | null>(null);
  const [targetCycleMonthInput, setTargetCycleMonthInput] = useState("");

  const [saving, setSaving] = useState(false);

  const handleSaveBankTotal = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${detail.id}/bank-total?panel=${panel}`, {
        method: "PATCH",
        body: JSON.stringify({
          bankReportedTotalCents: bankTotalCents > 0 ? bankTotalCents : 0,
        }),
      });
      toast.success("Valor informado pelo banco salvo para conferência.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar valor do banco.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearBankTotal = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${detail.id}/bank-total?panel=${panel}`, {
        method: "PATCH",
        body: JSON.stringify({ bankReportedTotalCents: null }),
      });
      toast.success("Comparação limpa.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao limpar comparação.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPayModal = () => {
    if (!detail) return;
    setPaidAt(getTodayInTimezone(timezone));
    setPaidAmountCents(detail.bankReportedTotalCents ?? detail.calculatedTotalCents);
    setPaymentNotes("");
    setPayModalOpen(true);
  };

  const handlePayInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${detail.id}/pay?panel=${panel}`, {
        method: "POST",
        body: JSON.stringify({
          paidAt,
          paidAmountCents,
          paymentNotes: paymentNotes || null,
        }),
      });
      toast.success("Fatura marcada como paga (sem duplicar despesa no saldo).");
      invalidate();
      setPayModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar pagamento.");
    } finally {
      setSaving(false);
    }
  };

  const handleUnpayInvoice = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${detail.id}/unpay?panel=${panel}`, { method: "POST" });
      toast.success("Pagamento da fatura desfeito.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao reabrir fatura.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const rawCents = parseBRLToCents(adjAmountStr);
    if (rawCents <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    const signedCents = adjSign === "credit" ? -rawCents : rawCents;

    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${detail.id}/adjustments?panel=${panel}`, {
        method: "POST",
        body: JSON.stringify({
          description: adjDesc,
          amountCents: signedCents,
        }),
      });
      toast.success("Ajuste adicionado à fatura.");
      invalidate();
      setAdjDesc("");
      setAdjAmountStr("");
      setAdjModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao adicionar ajuste.");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveAdjustment = async (adjustmentId: string) => {
    if (!detail) return;
    setSaving(true);
    try {
      await apiFetch(`/api/invoices/${detail.id}/adjustments/${adjustmentId}?panel=${panel}`, {
        method: "DELETE",
      });
      toast.success("Ajuste removido.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao remover ajuste.");
    } finally {
      setSaving(false);
    }
  };

  const handleMoveInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveTarget || !targetCycleMonthInput) return;
    const [yStr, mStr] = targetCycleMonthInput.split("-");
    const targetCycleYear = Number(yStr);
    const targetCycleMonth = Number(mStr);

    setSaving(true);
    try {
      await apiFetch(
        `/api/credit-purchases/installments/${moveTarget.installmentId}/invoice?panel=${panel}`,
        {
          method: "PATCH",
          body: JSON.stringify({ targetCycleYear, targetCycleMonth }),
        },
      );
      toast.success("Parcela realocada para o ciclo escolhido (data da compra preservada).");
      invalidate();
      setMoveTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao mover parcela.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">Faturas do Cartão</h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Confira a composição por responsável, compare com o total do banco e registre o
            pagamento.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Select value={scope} onChange={(e) => setScope(e.target.value as "month" | "all")}>
            <option value="all">Todas as faturas</option>
            <option value="month">Vencimento em {formatMonthBR(month)}</option>
          </Select>

          <Select value={cardFilter} onChange={(e) => setCardFilter(e.target.value)}>
            <option value="">Todos os cartões</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {isLoading ? (
        <div className="h-44 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Nenhuma fatura encontrada"
          description="As faturas são criadas automaticamente quando você registra compras nos seus cartões."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Lista de faturas */}
          <div className="space-y-2.5 lg:col-span-4">
            {invoices.map((inv) => {
              const st = STATUS_STYLE[inv.status];
              const isSelected = inv.id === selectedInvoiceId;

              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedInvoiceId(inv.id)}
                  className={`w-full rounded-3xl border p-4 text-left transition-all cursor-pointer ${
                    isSelected
                      ? "border-[var(--color-primary)] bg-[var(--color-pink-soft)] ring-3 ring-[var(--color-primary)]/15"
                      : "border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-primary)]/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--color-text)]">{inv.cardName}</span>
                    <Badge variant={st.variant}>{st.label}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                    Vencimento: <strong>{formatDateBR(inv.dueDate)}</strong> · Fecha{" "}
                    {formatDateBR(inv.closingDate)}
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {formatMonthBR(inv.dueMonth, true)}
                    </span>
                    <span className="text-base font-extrabold tabular-nums text-[var(--color-text)]">
                      {formatBRL(inv.calculatedTotalCents)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detalhe da fatura selecionada */}
          <div className="lg:col-span-8">
            {detail ? (
              <div className="space-y-4">
                <Card className="space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-xl text-[var(--color-text)]">
                          {detail.cardName} · {formatMonthBR(detail.dueMonth)}
                        </h3>
                        <Badge variant={STATUS_STYLE[detail.status].variant}>
                          {STATUS_STYLE[detail.status].label}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                        {detail.bankName} ({detail.identifier}) · Fechamento:{" "}
                        {formatDateBR(detail.closingDate)} · Vencimento:{" "}
                        <strong>{formatDateBR(detail.dueDate)}</strong>
                      </p>
                      {detail.paidAt && (
                        <p className="mt-1 text-xs font-bold text-[#4e610d] dark:text-[#e4f482]">
                          Paga em {formatDateBR(detail.paidAt)} (
                          {formatBRL(detail.paidAmountCents ?? detail.calculatedTotalCents)})
                          {detail.paymentNotes ? ` · ${detail.paymentNotes}` : ""}
                        </p>
                      )}
                    </div>

                    {!isPartnerPanel && !isSharedPanel && (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setAdjModalOpen(true)}>
                          <Plus className="h-3.5 w-3.5" />
                          Ajuste manual
                        </Button>
                        {detail.paidAt ? (
                          <Button size="sm" variant="outline" onClick={handleUnpayInvoice}>
                            Desfazer pagamento
                          </Button>
                        ) : (
                          <Button size="sm" onClick={handleOpenPayModal}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Marcar como paga
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Composição da Fatura */}
                  <div className="grid gap-3 rounded-2xl bg-[var(--color-pink-soft)] p-3.5 sm:grid-cols-4">
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">
                        Meus gastos
                      </span>
                      <p className="font-extrabold tabular-nums text-[var(--color-text)]">
                        {formatBRL(detail.groupTotals.self)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">
                        {settingsData?.settings?.mosaGroupLabel || "Gastos de Mozi"}
                      </span>
                      <p className="font-extrabold tabular-nums text-[var(--color-text)]">
                        {formatBRL(detail.groupTotals.mosa)}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">
                        Outras pessoas
                      </span>
                      <p className="font-extrabold tabular-nums text-[var(--color-text)]">
                        {formatBRL(detail.groupTotals.other)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[var(--color-secondary)] px-3 py-1.5 text-[#352630]">
                      <span className="text-[11px] font-bold">Total calculado</span>
                      <p className="text-lg font-extrabold tabular-nums">
                        {formatBRL(detail.calculatedTotalCents)}
                      </p>
                    </div>
                  </div>

                  {/* Conferência com o banco */}
                  <div className="rounded-2xl border border-[var(--color-border)] p-4 space-y-3">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <CurrencyInput
                          label="Total informado pelo banco"
                          valueCents={bankTotalCents}
                          onChangeCents={setBankTotalCents}
                          hint="Compare o valor da fatura no app do banco com o calculado no Taimoney."
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={handleSaveBankTotal}
                          disabled={saving}
                        >
                          Comparar
                        </Button>
                        {detail.bankReportedTotalCents !== null && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={handleClearBankTotal}
                            disabled={saving}
                          >
                            Limpar
                          </Button>
                        )}
                      </div>
                    </div>

                    {detail.bankReportedTotalCents !== null && (
                      <div
                        className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold ${
                          detail.matches
                            ? "border border-[#cfe35b] bg-[var(--color-lime-soft)] text-[var(--color-text)]"
                            : "border border-[var(--color-warning)]/30 bg-[var(--color-warning-soft)] text-[var(--color-warning)]"
                        }`}
                      >
                        {detail.matches ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4e610d] dark:text-[#e4f482]" />
                            <span>
                              Fatura conferindo exatamente! Diferença: {formatBRL(0)}.
                            </span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>
                              Divergência encontrada: Taimoney (
                              {formatBRL(detail.calculatedTotalCents)}) − Banco (
                              {formatBRL(detail.bankReportedTotalCents)}) ={" "}
                              <strong className="tabular-nums">
                                {formatBRL(detail.differenceCents || 0)}
                              </strong>
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </Card>

                {/* Ajustes Manuais */}
                {detail.adjustments.length > 0 && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Ajustes manuais da fatura</CardTitle>
                    </CardHeader>
                    <ul className="divide-y divide-[var(--color-border)]">
                      {detail.adjustments.map((adj) => (
                        <li
                          key={adj.id}
                          className="flex items-center justify-between gap-2 py-2 text-xs"
                        >
                          <span className="font-semibold text-[var(--color-text)]">
                            {adj.description}
                          </span>
                          <div className="flex items-center gap-3">
                            <span
                              className={`font-extrabold tabular-nums ${
                                adj.amountCents < 0
                                  ? "text-[#4e610d] dark:text-[#e4f482]"
                                  : "text-[var(--color-text)]"
                              }`}
                            >
                              {formatBRL(adj.amountCents)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveAdjustment(adj.id)}
                              className="text-[var(--color-danger)] hover:opacity-80 cursor-pointer"
                              aria-label="Remover ajuste"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}

                {/* Lançamentos / Parcelas da Fatura */}
                <Card className="overflow-hidden p-0">
                  <div className="border-b border-[var(--color-border)] px-5 py-3.5">
                    <CardTitle>
                      Lançamentos desta fatura ({detail.installments.length})
                    </CardTitle>
                  </div>
                  {detail.installments.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[var(--color-text-muted)]">
                      Nenhuma parcela vinculada a esta fatura.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--color-border)]">
                      {detail.installments.map((inst) => (
                        <div
                          key={inst.id}
                          className="flex flex-col justify-between gap-2 px-5 py-3 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-[var(--color-text)]">
                                {inst.description}
                              </span>
                              <Badge variant="slate">
                                {inst.installmentNumber}/{inst.totalInstallments}
                              </Badge>
                              <Badge
                                variant={
                                  inst.personGroupType === "mosa"
                                    ? "pink"
                                    : inst.personGroupType === "other"
                                      ? "slate"
                                      : "lime"
                                }
                              >
                                {inst.personName}
                              </Badge>
                            </div>
                            <p className="text-xs text-[var(--color-text-muted)]">
                              Compra em {formatDateBR(inst.purchaseDate)} · {inst.categoryName}
                              {inst.isManualInvoiceOverride ? " · Ciclo ajustado manualmente" : ""}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-3 sm:justify-end">
                            <span className="text-sm font-extrabold tabular-nums text-[var(--color-text)]">
                              {formatBRL(inst.amountCents)}
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Mover parcela para outro ciclo sem alterar data da compra"
                              onClick={() => {
                                setMoveTarget({
                                  installmentId: inst.id,
                                  description: inst.description,
                                  currentCycleYear: detail.cycleYear,
                                  currentCycleMonth: detail.cycleMonth,
                                });
                                setTargetCycleMonthInput(
                                  `${detail.cycleYear}-${String(detail.cycleMonth).padStart(2, "0")}`,
                                );
                              }}
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            ) : (
              <Card className="p-8 text-center text-xs text-[var(--color-text-muted)]">
                Selecione uma fatura ao lado para visualizar seus lançamentos.
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Modal de Pagamento */}
      <Dialog
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Marcar fatura como paga"
        description="O pagamento apenas atualiza o status da fatura e não gera uma segunda despesa no saldo mensal."
      >
        <form onSubmit={handlePayInvoice} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Data do pagamento"
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              required
            />
            <CurrencyInput
              label="Valor pago"
              valueCents={paidAmountCents}
              onChangeCents={setPaidAmountCents}
              required
            />
          </div>
          <Input
            label="Observações (opcional)"
            placeholder="Ex: Pago via conta corrente"
            value={paymentNotes}
            onChange={(e) => setPaymentNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPayModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Confirmar pagamento"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal de Ajuste Manual */}
      <Dialog
        open={adjModalOpen}
        onClose={() => setAdjModalOpen(false)}
        title="Adicionar ajuste manual na fatura"
        description="Registre encargos, IOF, anuidade ou estornos/descontos nesta fatura."
      >
        <form onSubmit={handleAddAdjustment} className="space-y-4">
          <Input
            label="Descrição do ajuste"
            placeholder="Ex: IOF compra internacional, Estorno de tarifa"
            value={adjDesc}
            onChange={(e) => setAdjDesc(e.target.value)}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Tipo"
              value={adjSign}
              onChange={(e) => setAdjSign(e.target.value as "charge" | "credit")}
            >
              <option value="charge">Encargo / Cobrança (+)</option>
              <option value="credit">Estorno / Desconto (−)</option>
            </Select>
            <Input
              label="Valor (R$)"
              placeholder="Ex: 15,90"
              value={adjAmountStr}
              onChange={(e) => setAdjAmountStr(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAdjModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Adicionar ajuste"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal de Mover Parcela Excepcionalmente */}
      <Dialog
        open={Boolean(moveTarget)}
        onClose={() => setMoveTarget(null)}
        title="Ajustar fatura da parcela"
        description={`Move apenas a parcela de "${moveTarget?.description}" para outro ciclo de fechamento, mantendo a data original da compra.`}
      >
        <form onSubmit={handleMoveInstallment} className="space-y-4">
          <Input
            label="Mês/ano do ciclo de fechamento desejado"
            type="month"
            value={targetCycleMonthInput}
            onChange={(e) => setTargetCycleMonthInput(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setMoveTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Movendo..." : "Mover parcela"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
