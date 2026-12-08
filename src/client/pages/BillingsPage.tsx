import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  HandCoins,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Trash2,
} from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import {
  type BillingItemEntry,
  type BillingRecord,
  type BillingsResponse,
  useBillingsQuery,
  useInvalidateFinance,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const MODALITY_LABELS: Record<BillingItemEntry["modality"], string> = {
  card: "Cartão",
  pix_loan: "Empréstimo Pix",
  one_off: "Cobrança pontual",
};

export function BillingsPage() {
  const { month } = useMonth();
  const { panel } = usePanel();
  const isSharedPanel = panel === "shared";
  const isPartnerPanel = panel === "partner";
  const readOnly = isSharedPanel || isPartnerPanel;

  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();
  const { data, isLoading } = useBillingsQuery(month, panel);

  // Cadastro de Pix de recebimento
  const [pixKey, setPixKey] = useState("");
  const [pixReceiverName, setPixReceiverName] = useState("");
  const [pixBankName, setPixBankName] = useState("");
  const [savingPix, setSavingPix] = useState(false);

  // Criador de Cobrança
  const [personName, setPersonName] = useState("");
  const [selectedCardInstallmentIds, setSelectedCardInstallmentIds] = useState<string[]>([]);
  const [selectedLoanIds, setSelectedLoanIds] = useState<string[]>([]);
  const [oneOffItems, setOneOffItems] = useState<BillingItemEntry[]>([]);
  const [oneOffDesc, setOneOffDesc] = useState("");
  const [oneOffAmountCents, setOneOffAmountCents] = useState(0);
  const [notes, setNotes] = useState("");
  const [savingBilling, setSavingBilling] = useState(false);

  // Ações da lista e impressão PDF
  const [deleteTarget, setDeleteTarget] = useState<BillingRecord | null>(null);
  const [printBilling, setPrintBilling] = useState<BillingRecord | null>(null);

  useEffect(() => {
    if (data?.pixConfig) {
      setPixKey(data.pixConfig.pixKey || "");
      setPixReceiverName(data.pixConfig.pixReceiverName || "");
      setPixBankName(data.pixConfig.pixBankName || "");
    }
  }, [data?.pixConfig?.pixKey, data?.pixConfig?.pixReceiverName, data?.pixConfig?.pixBankName]);

  const cardDebtsByPerson = data?.cardDebtsByPerson || [];
  const pixLoansByPerson = data?.pixLoansByPerson || [];
  const billingsList = data?.items || [];

  const suggestedPeople = useMemo(() => {
    const names = new Set<string>();
    for (const c of cardDebtsByPerson) names.add(c.name);
    for (const l of pixLoansByPerson) names.add(l.personName);
    return Array.from(names);
  }, [cardDebtsByPerson, pixLoansByPerson]);

  // Filtra itens de cartão e empréstimos Pix conforme a pessoa escolhida (ou mostra todos se vazio)
  const matchingCardGroups = useMemo(() => {
    const q = personName.trim().toLowerCase();
    if (!q) return cardDebtsByPerson;
    return cardDebtsByPerson.filter((g) => g.name.toLowerCase().includes(q));
  }, [cardDebtsByPerson, personName]);

  const matchingLoanGroups = useMemo(() => {
    const q = personName.trim().toLowerCase();
    if (!q) return pixLoansByPerson;
    return pixLoansByPerson.filter((g) => g.personName.toLowerCase().includes(q));
  }, [pixLoansByPerson, personName]);

  const selectedCardItems = useMemo<BillingItemEntry[]>(() => {
    const idSet = new Set(selectedCardInstallmentIds);
    const list: BillingItemEntry[] = [];
    for (const group of cardDebtsByPerson) {
      for (const item of group.items) {
        if (idSet.has(item.installmentId)) {
          list.push({
            modality: "card",
            description: `${item.description}${item.totalInstallments > 1 ? ` (${item.installmentNumber}/${item.totalInstallments})` : ""}`,
            amountCents: item.amountCents,
            detail: `${item.cardName} · ${formatDateBR(item.purchaseDate)}`,
          });
        }
      }
    }
    return list;
  }, [cardDebtsByPerson, selectedCardInstallmentIds]);

  const selectedLoanItems = useMemo<BillingItemEntry[]>(() => {
    const idSet = new Set(selectedLoanIds);
    const list: BillingItemEntry[] = [];
    for (const group of pixLoansByPerson) {
      for (const item of group.items) {
        if (idSet.has(item.id)) {
          list.push({
            modality: "pix_loan",
            description: item.description,
            amountCents: item.pendingCents,
            detail: `Empréstimo em ${formatDateBR(item.transferDate)}`,
          });
        }
      }
    }
    return list;
  }, [pixLoansByPerson, selectedLoanIds]);

  const combinedItems = useMemo(
    () => [...selectedCardItems, ...selectedLoanItems, ...oneOffItems],
    [selectedCardItems, selectedLoanItems, oneOffItems],
  );

  const combinedTotalCents = useMemo(
    () => combinedItems.reduce((sum, item) => sum + item.amountCents, 0),
    [combinedItems],
  );

  const hasSavedPix = Boolean(data?.pixConfig?.pixKey && data?.pixConfig?.pixReceiverName);

  const handleSavePix = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPix(true);
    try {
      const res = await apiFetch<{ pixConfig: BillingsResponse["pixConfig"] }>(
        "/api/billings/pix-config",
        {
          method: "PATCH",
          body: JSON.stringify({
            pixKey: pixKey.trim(),
            pixReceiverName: pixReceiverName.trim(),
            pixBankName: pixBankName.trim() || null,
          }),
        },
      );
      qc.setQueryData<BillingsResponse>(["billings", month, panel], (prev) =>
        prev ? { ...prev, pixConfig: res.pixConfig } : prev,
      );
      toast.success("Chave Pix de recebimento salva.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar dados do Pix.");
    } finally {
      setSavingPix(false);
    }
  };

  const handleSelectPersonQuick = (name: string) => {
    setPersonName(name);
    const q = name.trim().toLowerCase();
    const cardIds: string[] = [];
    for (const g of cardDebtsByPerson) {
      if (g.name.trim().toLowerCase() === q) {
        for (const it of g.items) cardIds.push(it.installmentId);
      }
    }
    const loanIds: string[] = [];
    for (const g of pixLoansByPerson) {
      if (g.personName.trim().toLowerCase() === q) {
        for (const it of g.items) loanIds.push(it.id);
      }
    }
    setSelectedCardInstallmentIds(cardIds);
    setSelectedLoanIds(loanIds);
  };

  const toggleCardId = (id: string) => {
    setSelectedCardInstallmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleLoanId = (id: string) => {
    setSelectedLoanIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleAddOneOff = () => {
    const trimmed = oneOffDesc.trim();
    if (trimmed.length < 2) {
      toast.error("Informe a descrição da cobrança pontual.");
      return;
    }
    if (oneOffAmountCents <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    setOneOffItems((prev) => [
      ...prev,
      {
        modality: "one_off",
        description: trimmed,
        amountCents: oneOffAmountCents,
        detail: "Cobrança pontual",
      },
    ]);
    setOneOffDesc("");
    setOneOffAmountCents(0);
  };

  const triggerPdfPrint = (record: BillingRecord) => {
    setPrintBilling(record);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleCreateBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasSavedPix) {
      toast.error("Salve sua chave Pix de recebimento acima antes de gerar a cobrança.");
      return;
    }
    if (personName.trim().length < 2) {
      toast.error("Informe o nome da pessoa cobrada.");
      return;
    }
    if (combinedItems.length === 0) {
      toast.error("Selecione pelo menos um item de cartão, empréstimo Pix ou cobrança pontual.");
      return;
    }

    setSavingBilling(true);
    try {
      const res = await apiFetch<{ item: BillingRecord }>(`/api/billings?panel=${panel}`, {
        method: "POST",
        body: JSON.stringify({
          personName: personName.trim(),
          referenceMonth: month,
          items: combinedItems,
          notes: notes.trim() || null,
        }),
      });
      qc.setQueryData<BillingsResponse>(["billings", month, panel], (prev) =>
        prev
          ? {
              ...prev,
              pendingTotalCents: prev.pendingTotalCents + res.item.totalAmountCents,
              items: [res.item, ...prev.items],
            }
          : prev,
      );
      setPersonName("");
      setSelectedCardInstallmentIds([]);
      setSelectedLoanIds([]);
      setOneOffItems([]);
      setNotes("");
      toast.success("Cobrança gerada como receita pendente! Abrindo PDF...");
      invalidate(["billings"]);
      triggerPdfPrint(res.item);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar cobrança.");
    } finally {
      setSavingBilling(false);
    }
  };

  const handleConfirmBilling = async (billing: BillingRecord) => {
    try {
      const res = await apiFetch<{ item: BillingRecord }>(
        `/api/billings/${billing.id}/confirm?panel=${panel}`,
        { method: "POST" },
      );
      qc.setQueryData<BillingsResponse>(["billings", month, panel], (prev) =>
        prev
          ? {
              ...prev,
              pendingTotalCents: Math.max(0, prev.pendingTotalCents - billing.totalAmountCents),
              items: prev.items.map((b) => (b.id === billing.id && res.item ? res.item : b)),
            }
          : prev,
      );
      toast.success("Recebimento confirmado e lançado nas suas Receitas!");
      invalidate(["billings", "incomes", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao confirmar recebimento.");
    }
  };

  const handleDeleteBilling = async () => {
    if (!deleteTarget) return;
    const removed = deleteTarget;
    try {
      await apiFetch(`/api/billings/${removed.id}`, { method: "DELETE" });
      qc.setQueryData<BillingsResponse>(["billings", month, panel], (prev) =>
        prev
          ? {
              ...prev,
              pendingTotalCents:
                removed.status === "PENDING"
                  ? Math.max(0, prev.pendingTotalCents - removed.totalAmountCents)
                  : prev.pendingTotalCents,
              items: prev.items.filter((b) => b.id !== removed.id),
            }
          : prev,
      );
      setDeleteTarget(null);
      toast.success("Cobrança removida.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao remover cobrança.");
    }
  };

  const activeReceipt = printBilling || billingsList[0] || null;

  return (
    <div className="space-y-6">
      {/* Comprovante / PDF da Cobrança (visível somente na impressão / PDF) */}
      {activeReceipt && (
        <div className="print-only flex-col gap-5 rounded-3xl border-2 border-[#FF5097] bg-white p-6 text-[#352630]">
          <div className="flex items-center justify-between border-b-2 border-[#FF5097] pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/branding/taimoney-logo-light.svg"
                alt="Taimoney"
                className="h-14 w-auto object-contain"
              />
              <div>
                <p className="font-display text-xl text-[#352630]">Fatura de Cobrança</p>
                <p className="text-xs font-semibold text-[#796B74]">
                  Referência: {formatMonthBR(activeReceipt.referenceMonth)}
                </p>
              </div>
            </div>
            <div className="text-right text-xs text-[#796B74]">
              <p className="font-bold text-[#352630]">Taimoney®</p>
              <p>Emitido em {formatDateBR(activeReceipt.createdAt.slice(0, 10))}</p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-[#FFF0F6] p-4">
            <div>
              <p className="text-xs font-bold uppercase text-[#796B74]">Cobrança para</p>
              <p className="font-display text-xl text-[#352630]">{activeReceipt.personName}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold uppercase text-[#796B74]">Valor total a pagar</p>
              <p className="text-2xl font-extrabold tabular-nums text-[#B80D57]">
                {formatBRL(activeReceipt.totalAmountCents)}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-bold uppercase text-[#796B74]">
              Descritivo dos lançamentos
            </p>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#F0E5EB] text-left text-[#796B74]">
                  <th className="py-2 pr-2">Tipo</th>
                  <th className="py-2 pr-2">Descrição</th>
                  <th className="py-2 text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {activeReceipt.items.map((item, idx) => (
                  <tr key={idx} className="border-b border-[#F0E5EB]">
                    <td className="py-2 pr-2 font-bold text-[#B80D57]">
                      {MODALITY_LABELS[item.modality]}
                    </td>
                    <td className="py-2 pr-2">
                      <p className="font-bold text-[#352630]">{item.description}</p>
                      {item.detail && <p className="text-[11px] text-[#796B74]">{item.detail}</p>}
                    </td>
                    <td className="py-2 text-right font-extrabold tabular-nums text-[#352630]">
                      {formatBRL(item.amountCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border border-[#cfe35b] bg-[#F6FAD9] p-4 space-y-1">
            <p className="text-xs font-bold uppercase text-[#4e610d]">
              Dados para Pagamento via Pix
            </p>
            <p className="text-sm font-extrabold text-[#352630]">
              Chave Pix: <span className="select-all">{activeReceipt.pixKey}</span>
            </p>
            <p className="text-xs text-[#352630]">
              Titular: <strong>{activeReceipt.pixReceiverName}</strong>
              {activeReceipt.pixBankName ? ` · Banco: ${activeReceipt.pixBankName}` : ""}
            </p>
            {activeReceipt.notes && (
              <p className="pt-1 text-xs text-[#796B74]">Observação: {activeReceipt.notes}</p>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#F0E5EB] pt-3 text-[11px] text-[#796B74]">
            <div className="flex items-center gap-2">
              <img src="/branding/taimoney-symbol.svg" alt="Taimoney" className="h-5 w-5" />
              <span className="font-bold text-[#352630]">Taimoney®</span>
              <span>— Controle Financeiro Pessoal</span>
            </div>
            <span>Total: {formatBRL(activeReceipt.totalAmountCents)}</span>
          </div>
        </div>
      )}

      {/* Conteúdo interativo (oculto durante impressão do PDF) */}
      <div className="no-print space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-xl text-[var(--color-text)]">Cobranças e Recebimentos</h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              Monte cobranças combinando compras no cartão, empréstimos Pix e valores pontuais com
              PDF oficial e Pix para pagamento.
            </p>
          </div>
        </div>

        {/* Resumo de Receita Pendente + Dados do Pix */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card tone="lime" className="flex flex-col justify-between p-5">
            <div>
              <span className="text-xs font-bold text-[#4e610d] dark:text-[#e4f482]">
                Receita pendente de confirmação
              </span>
              <p className="mt-2 text-3xl font-extrabold tabular-nums text-[var(--color-text)]">
                {formatBRL(data?.pendingTotalCents || 0)}
              </p>
            </div>
            <p className="mt-3 text-xs text-[var(--color-text-muted)]">
              Ao confirmar o pagamento de uma cobrança, o valor entra automaticamente nas suas{" "}
              <strong>Receitas</strong>.
            </p>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-[var(--color-primary)]" />
                Dados do Pix para receber pagamentos
              </CardTitle>
              <Badge variant={hasSavedPix ? "lime" : "amber"}>
                {hasSavedPix ? "Pix configurado" : "Cadastro obrigatório"}
              </Badge>
            </CardHeader>
            <form onSubmit={handleSavePix} className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Chave Pix"
                placeholder="CPF, e-mail, celular ou aleatória"
                value={pixKey}
                onChange={(e) => setPixKey(e.target.value)}
                required
              />
              <Input
                label="Nome do titular"
                placeholder="Nome completo no Pix"
                value={pixReceiverName}
                onChange={(e) => setPixReceiverName(e.target.value)}
                required
              />
              <Input
                label="Banco (opcional)"
                placeholder="Ex: Nubank, Itaú"
                value={pixBankName}
                onChange={(e) => setPixBankName(e.target.value)}
              />
              <div className="sm:col-span-3 flex justify-end">
                <Button type="submit" size="sm" variant="secondary" disabled={savingPix}>
                  {savingPix ? "Salvando..." : "Salvar dados do Pix"}
                </Button>
              </div>
            </form>
          </Card>
        </div>

        {/* Criador de Nova Cobrança (3 modalidades) */}
        {!readOnly && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[var(--color-primary)]" />
                Gerar nova cobrança ({formatMonthBR(month)})
              </CardTitle>
              <Badge variant="pink">Total: {formatBRL(combinedTotalCents)}</Badge>
            </CardHeader>

            <form onSubmit={handleCreateBilling} className="space-y-5">
              <div className="space-y-2">
                <Input
                  label="Pessoa cobrada"
                  placeholder="Digite ou escolha abaixo (ex: Mozi, João)"
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  required
                />
                {suggestedPeople.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[var(--color-text-muted)]">
                      Sugestões:
                    </span>
                    {suggestedPeople.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => handleSelectPersonQuick(name)}
                        className="rounded-full border border-[var(--color-border)] bg-[var(--color-pink-soft)] px-3 py-1 text-xs font-bold text-[var(--color-text)] hover:border-[var(--color-primary)] cursor-pointer"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* As 3 modalidades combináveis */}
              <div className="grid gap-4 lg:grid-cols-3">
                {/* 1. Modalidade Cartão */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--color-text)]">
                    <CreditCard className="h-4 w-4 text-[var(--color-primary)]" />
                    1. Cartão ({formatMonthBR(month)})
                  </div>
                  {matchingCardGroups.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Sem compras de terceiros no cartão para este filtro.
                    </p>
                  ) : (
                    <div className="max-h-52 space-y-2 overflow-y-auto pr-1 text-xs">
                      {matchingCardGroups.map((group) => (
                        <div key={group.personId} className="space-y-1">
                          <p className="font-bold text-[var(--color-primary-strong)]">
                            {group.name} ({formatBRL(group.totalCents)})
                          </p>
                          {group.items.map((item) => (
                            <label
                              key={item.installmentId}
                              className="flex items-start gap-2 rounded-xl bg-[var(--color-surface)] p-2 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={selectedCardInstallmentIds.includes(item.installmentId)}
                                onChange={() => toggleCardId(item.installmentId)}
                                className="mt-0.5 h-4 w-4 accent-[#FF5097]"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold text-[var(--color-text)]">
                                  {item.description}
                                  {item.totalInstallments > 1
                                    ? ` (${item.installmentNumber}/${item.totalInstallments})`
                                    : ""}
                                </span>
                                <span className="text-[11px] text-[var(--color-text-muted)]">
                                  {item.cardName} · {formatBRL(item.amountCents)}
                                </span>
                              </span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Modalidade Empréstimo de Pix */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--color-text)]">
                    <HandCoins className="h-4 w-4 text-[var(--color-primary)]" />
                    2. Empréstimo de Pix
                  </div>
                  {matchingLoanGroups.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Nenhum empréstimo Pix pendente para este filtro.
                    </p>
                  ) : (
                    <div className="max-h-52 space-y-2 overflow-y-auto pr-1 text-xs">
                      {matchingLoanGroups.map((group) => (
                        <div key={group.personName} className="space-y-1">
                          <p className="font-bold text-[var(--color-primary-strong)]">
                            {group.personName} ({formatBRL(group.totalPendingCents)})
                          </p>
                          {group.items.map((item) => (
                            <label
                              key={item.id}
                              className="flex items-start gap-2 rounded-xl bg-[var(--color-surface)] p-2 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={selectedLoanIds.includes(item.id)}
                                onChange={() => toggleLoanId(item.id)}
                                className="mt-0.5 h-4 w-4 accent-[#FF5097]"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold text-[var(--color-text)]">
                                  {item.description}
                                </span>
                                <span className="text-[11px] text-[var(--color-text-muted)]">
                                  {formatDateBR(item.transferDate)} · Pendente{" "}
                                  {formatBRL(item.pendingCents)}
                                </span>
                              </span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 3. Modalidade Cobrança Pontual */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--color-text)]">
                    <Plus className="h-4 w-4 text-[var(--color-primary)]" />
                    3. Cobrança pontual
                  </div>
                  <div className="space-y-2">
                    <Input
                      placeholder="Descritivo (ex: Racha do jantar)"
                      value={oneOffDesc}
                      onChange={(e) => setOneOffDesc(e.target.value)}
                    />
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <CurrencyInput
                          valueCents={oneOffAmountCents}
                          onChangeCents={setOneOffAmountCents}
                        />
                      </div>
                      <Button type="button" size="sm" variant="secondary" onClick={handleAddOneOff}>
                        <Plus className="h-4 w-4" />
                        Incluir
                      </Button>
                    </div>
                  </div>
                  {oneOffItems.length > 0 && (
                    <ul className="space-y-1 text-xs pt-1">
                      {oneOffItems.map((it, idx) => (
                        <li
                          key={idx}
                          className="flex items-center justify-between rounded-xl bg-[var(--color-surface)] px-2.5 py-1.5"
                        >
                          <span className="truncate font-semibold text-[var(--color-text)]">
                            {it.description} · {formatBRL(it.amountCents)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setOneOffItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="ml-2 text-[var(--color-danger)] font-bold cursor-pointer"
                            aria-label="Remover item pontual"
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <Input
                label="Observações na cobrança (opcional)"
                placeholder="Ex: Vencimento combinado até dia 10"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--color-pink-soft)] p-4">
                <div>
                  <p className="text-xs font-bold text-[var(--color-text-muted)]">
                    {combinedItems.length} item(ns) selecionado(s)
                  </p>
                  <p className="text-xl font-extrabold tabular-nums text-[var(--color-text)]">
                    Total da cobrança: {formatBRL(combinedTotalCents)}
                  </p>
                </div>
                <Button type="submit" disabled={savingBilling || combinedItems.length === 0}>
                  <Printer className="h-4 w-4" />
                  {savingBilling ? "Gerando..." : "Gerar cobrança e PDF"}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* Histórico de Cobranças Geradas */}
        <div className="space-y-3">
          <h3 className="font-display text-lg text-[var(--color-text)]">
            Cobranças geradas
          </h3>

          {isLoading ? (
            <div className="h-32 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
          ) : billingsList.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="Nenhuma cobrança gerada ainda"
              description="Selecione itens de cartão, empréstimos Pix ou valores pontuais acima para gerar uma cobrança em PDF."
            />
          ) : (
            <div className="space-y-3">
              {billingsList.map((billing) => {
                const isConfirmed = billing.status === "CONFIRMED";
                return (
                  <Card key={billing.id} className="space-y-3">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-lg text-[var(--color-text)]">
                            {billing.personName}
                          </h4>
                          <Badge variant={isConfirmed ? "lime" : "amber"}>
                            {isConfirmed ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                Recebida
                              </>
                            ) : (
                              <>
                                <Clock className="h-3 w-3" />
                                Receita pendente
                              </>
                            )}
                          </Badge>
                          <Badge variant="slate">{formatMonthBR(billing.referenceMonth)}</Badge>
                        </div>
                        <p className="text-xs text-[var(--color-text-muted)]">
                          Pix: {billing.pixKey} ({billing.pixReceiverName}) ·{" "}
                          {billing.items.length} item(ns)
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="mr-2 text-lg font-extrabold tabular-nums text-[var(--color-text)]">
                          {formatBRL(billing.totalAmountCents)}
                        </span>
                        {!isConfirmed && !readOnly && (
                          <Button
                            size="sm"
                            onClick={() => handleConfirmBilling(billing)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirmar recebimento
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => triggerPdfPrint(billing)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          PDF
                        </Button>
                        {!readOnly && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setDeleteTarget(billing)}
                            aria-label={`Excluir cobrança de ${billing.personName}`}
                          >
                            <Trash2 className="h-4 w-4 text-[var(--color-danger)]" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <ul className="divide-y divide-[var(--color-border)] rounded-2xl bg-[var(--color-surface-subtle)] px-3 py-1 text-xs">
                      {billing.items.map((item, idx) => (
                        <li key={idx} className="flex items-center justify-between gap-2 py-2">
                          <div className="min-w-0">
                            <span className="font-bold text-[var(--color-primary-strong)] mr-2">
                              [{MODALITY_LABELS[item.modality]}]
                            </span>
                            <span className="font-semibold text-[var(--color-text)]">
                              {item.description}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold tabular-nums text-[var(--color-text)]">
                            {formatBRL(item.amountCents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteBilling}
          title="Excluir cobrança"
          description={`Deseja excluir a cobrança de "${deleteTarget?.personName}"?`}
        />
      </div>
    </div>
  );
}
