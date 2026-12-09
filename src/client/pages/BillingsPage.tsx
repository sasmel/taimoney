import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  HandCoins,
  Link2,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Smartphone,
  Trash2,
} from "lucide-react";
import {
  MODALITY_LABELS,
  MULTI_BILLING_LABEL,
  groupBillingItemsByDebtor,
  isMultiBillingLabel,
  normalizeDebtorName as normalizeName,
} from "@shared/finance/billing-grouping";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR } from "@shared/finance/dates";
import { buildPixBrCode } from "@shared/finance/pix-brcode";
import { copyTextSafe } from "@/lib/clipboard";
import { PdfPreviewModal } from "@/components/PdfPreviewModal";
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
import { createBillingPdfAsset, type GeneratedPdfAsset } from "@/lib/pdf-generator";

export function BillingsPage() {
  const { month } = useMonth();
  const { panel } = usePanel();
  const isSharedPanel = panel === "shared";
  const isPartnerPanel = panel === "partner";
  const readOnly = isSharedPanel || isPartnerPanel;

  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();
  const [cardScope, setCardScope] = useState<"all" | "month">("all");
  const { data, isLoading } = useBillingsQuery(month, panel, cardScope);

  // Cadastro de Pix de recebimento
  const [pixKey, setPixKey] = useState("");
  const [pixReceiverName, setPixReceiverName] = useState("");
  const [pixBankName, setPixBankName] = useState("");
  const [savingPix, setSavingPix] = useState(false);

  // Criador de Cobrança (suporta 1 ou mais pessoas na mesma fatura)
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [personName, setPersonName] = useState("");
  const [selectedCardInstallmentIds, setSelectedCardInstallmentIds] = useState<string[]>([]);
  const [selectedLoanIds, setSelectedLoanIds] = useState<string[]>([]);
  const [oneOffItems, setOneOffItems] = useState<BillingItemEntry[]>([]);
  const [oneOffDesc, setOneOffDesc] = useState("");
  const [oneOffAmountCents, setOneOffAmountCents] = useState(0);
  const [notes, setNotes] = useState("");
  const [savingBilling, setSavingBilling] = useState(false);

  // Ações da lista e prévia do PDF
  const [deleteTarget, setDeleteTarget] = useState<BillingRecord | null>(null);
  const [generatingPdfId, setGeneratingPdfId] = useState<string | null>(null);
  const [previewBilling, setPreviewBilling] = useState<BillingRecord | null>(null);
  const [previewQrDataUrl, setPreviewQrDataUrl] = useState<string>("");
  const [previewPdfAsset, setPreviewPdfAsset] = useState<GeneratedPdfAsset | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    if (data?.pixConfig) {
      setPixKey(data.pixConfig.pixKey || "");
      setPixReceiverName(data.pixConfig.pixReceiverName || "");
      setPixBankName(data.pixConfig.pixBankName || "");
    }
  }, [data?.pixConfig?.pixKey, data?.pixConfig?.pixReceiverName, data?.pixConfig?.pixBankName]);

  const registeredPeople = data?.registeredPeople || [];
  const cardDebtsByPerson = data?.cardDebtsByPerson || [];
  const pixLoansByPerson = data?.pixLoansByPerson || [];
  const billingsList = data?.items || [];

  const suggestedPeople = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const p of registeredPeople) {
      const k = normalizeName(p.name);
      if (k && !byKey.has(k)) byKey.set(k, p.name.trim());
    }
    for (const c of cardDebtsByPerson) {
      const k = normalizeName(c.name);
      if (k && !byKey.has(k)) byKey.set(k, c.name.trim());
    }
    for (const l of pixLoansByPerson) {
      const k = normalizeName(l.personName);
      if (k && !byKey.has(k)) byKey.set(k, l.personName.trim());
    }
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [registeredPeople, cardDebtsByPerson, pixLoansByPerson]);

  // Filtra itens de cartão e empréstimos Pix conforme as pessoas selecionadas (ou busca digitada)
  const matchingCardGroups = useMemo(() => {
    if (selectedPeople.length > 0) {
      const selectedSet = new Set(selectedPeople.map(normalizeName));
      return cardDebtsByPerson.filter((g) => selectedSet.has(normalizeName(g.name)));
    }
    const q = normalizeName(personName);
    if (!q || isMultiBillingLabel(q)) return cardDebtsByPerson;
    return cardDebtsByPerson.filter((g) => normalizeName(g.name).includes(q));
  }, [cardDebtsByPerson, selectedPeople, personName]);

  const matchingLoanGroups = useMemo(() => {
    if (selectedPeople.length > 0) {
      const selectedSet = new Set(selectedPeople.map(normalizeName));
      return pixLoansByPerson.filter((g) => selectedSet.has(normalizeName(g.personName)));
    }
    const q = normalizeName(personName);
    if (!q || isMultiBillingLabel(q)) return pixLoansByPerson;
    return pixLoansByPerson.filter((g) => normalizeName(g.personName).includes(q));
  }, [pixLoansByPerson, selectedPeople, personName]);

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
            detail: `${item.cardName} · ${formatDateBR(item.purchaseDate)}${item.dueMonth ? ` · Vence ${formatMonthBR(item.dueMonth)}` : ""}`,
            debtorName: group.name,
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
            debtorName: group.personName,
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

  const distinctDebtors = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of combinedItems) {
      const name = item.debtorName?.trim();
      if (!name) continue;
      const key = normalizeName(name);
      if (!map.has(key)) map.set(key, name);
    }
    return Array.from(map.values());
  }, [combinedItems]);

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
      qc.setQueryData<BillingsResponse>(["billings", month, panel, cardScope], (prev) =>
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
    const targetNorm = normalizeName(name);
    const alreadySelected = selectedPeople.some((p) => normalizeName(p) === targetNorm);
    const nextPeople = alreadySelected
      ? selectedPeople.filter((p) => normalizeName(p) !== targetNorm)
      : [...selectedPeople, name];

    setSelectedPeople(nextPeople);
    if (nextPeople.length === 0) {
      setPersonName("");
    } else if (nextPeople.length === 1) {
      setPersonName(nextPeople[0]);
    } else {
      setPersonName(MULTI_BILLING_LABEL);
    }

    // Não marca nenhuma dívida automaticamente ao adicionar uma pessoa.
    // Ao desmarcar uma pessoa, remove apenas os itens dela que estavam marcados.
    if (alreadySelected) {
      const removedCardIds = new Set<string>();
      for (const g of cardDebtsByPerson) {
        if (normalizeName(g.name) === targetNorm) {
          for (const it of g.items) removedCardIds.add(it.installmentId);
        }
      }
      const removedLoanIds = new Set<string>();
      for (const g of pixLoansByPerson) {
        if (normalizeName(g.personName) === targetNorm) {
          for (const it of g.items) removedLoanIds.add(it.id);
        }
      }
      setSelectedCardInstallmentIds((prev) => prev.filter((id) => !removedCardIds.has(id)));
      setSelectedLoanIds((prev) => prev.filter((id) => !removedLoanIds.has(id)));
    }
  };

  const handleSelectAllMatching = () => {
    const cardIds: string[] = [];
    const matchingNames = new Map<string, string>();
    for (const g of matchingCardGroups) {
      if (g.items.length > 0) {
        matchingNames.set(normalizeName(g.name), g.name);
      }
      for (const it of g.items) cardIds.push(it.installmentId);
    }
    const loanIds: string[] = [];
    for (const g of matchingLoanGroups) {
      if (g.items.length > 0) {
        matchingNames.set(normalizeName(g.personName), g.personName);
      }
      for (const it of g.items) loanIds.push(it.id);
    }
    setSelectedCardInstallmentIds(cardIds);
    setSelectedLoanIds(loanIds);

    const uniqueNames = Array.from(matchingNames.values());
    if (uniqueNames.length === 1) {
      setPersonName(uniqueNames[0]);
    } else if (uniqueNames.length > 1) {
      setPersonName(MULTI_BILLING_LABEL);
    }
  };

  const handleClearSelection = () => {
    setSelectedPeople([]);
    setPersonName("");
    setSelectedCardInstallmentIds([]);
    setSelectedLoanIds([]);
    setOneOffItems([]);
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
    const oneOffDebtor =
      selectedPeople.length === 1
        ? selectedPeople[0]
        : personName.trim() && !isMultiBillingLabel(personName)
          ? personName.trim()
          : undefined;
    setOneOffItems((prev) => [
      ...prev,
      {
        modality: "one_off",
        description: trimmed,
        amountCents: oneOffAmountCents,
        detail: "Cobrança pontual",
        debtorName: oneOffDebtor,
      },
    ]);
    setOneOffDesc("");
    setOneOffAmountCents(0);
  };

  const buildPayUrl = (record: BillingRecord) => {
    const origin =
      typeof window !== "undefined" && window.location.origin.startsWith("http")
        ? window.location.origin
        : "https://taimoney.s4muk4z.workers.dev";
    return `${origin}/pagar?id=${encodeURIComponent(record.id)}`;
  };

  const handleCopyBillingLink = async (record: BillingRecord) => {
    const url = buildPayUrl(record);
    const ok = await copyTextSafe(url);
    if (ok) {
      toast.success("Link da cobrança copiado!");
    } else {
      toast.error("Não foi possível copiar o link.");
    }
  };

  const handleCopyPixKey = async (record: BillingRecord) => {
    const ok = await copyTextSafe(record.pixKey);
    if (ok) {
      toast.success("Chave Pix copiada!");
    } else {
      toast.error("Não foi possível copiar a chave Pix.");
    }
  };

  const handleCopyPixCode = async (record: BillingRecord) => {
    const code = buildPixBrCode({
      pixKey: record.pixKey,
      receiverName: record.pixReceiverName,
      amountCents: record.totalAmountCents,
      txid: "TAIMONEY",
    });
    if (!code) {
      toast.error("Não foi possível gerar o código Pix.");
      return;
    }
    const ok = await copyTextSafe(code);
    if (ok) {
      toast.success("Pix Copia e Cola (com valor) copiado!");
    } else {
      toast.error("Não foi possível copiar o código Pix.");
    }
  };

  const triggerPdfPrint = async (record: BillingRecord) => {
    setGeneratingPdfId(record.id);
    setPreviewBilling(record);
    setPreviewPdfAsset(null);
    setPreviewQrDataUrl("");
    setPreviewLoading(true);
    try {
      const brCode = buildPixBrCode({
        pixKey: record.pixKey,
        receiverName: record.pixReceiverName,
        amountCents: record.totalAmountCents,
        txid: "TAIMONEY",
      });
      const [asset, qrUrl] = await Promise.all([
        createBillingPdfAsset(record, buildPayUrl(record)),
        brCode
          ? QRCode.toDataURL(brCode, {
              width: 220,
              margin: 1,
              color: { dark: "#352630", light: "#FFFFFF" },
            }).catch(() => "")
          : Promise.resolve(""),
      ]);
      setPreviewPdfAsset(asset);
      setPreviewQrDataUrl(qrUrl);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar PDF da cobrança.");
      setPreviewBilling(null);
    } finally {
      setPreviewLoading(false);
      setGeneratingPdfId(null);
    }
  };

  const submitUnifiedBilling = async (mode: "pdf" | "link") => {
    if (!hasSavedPix) {
      toast.error("Salve sua chave Pix de recebimento acima antes de gerar a cobrança.");
      return;
    }
    const resolvedPersonName =
      distinctDebtors.length > 1
        ? MULTI_BILLING_LABEL
        : distinctDebtors.length === 1
          ? distinctDebtors[0]
          : isMultiBillingLabel(personName)
            ? ""
            : personName.trim();
    if (resolvedPersonName.length < 2) {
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
          personName: resolvedPersonName,
          referenceMonth: month,
          items: combinedItems,
          notes: notes.trim() || null,
        }),
      });
      qc.setQueryData<BillingsResponse>(["billings", month, panel, cardScope], (prev) =>
        prev
          ? {
              ...prev,
              pendingTotalCents: prev.pendingTotalCents + res.item.totalAmountCents,
              items: [res.item, ...prev.items],
            }
          : prev,
      );
      setSelectedPeople([]);
      setPersonName("");
      setSelectedCardInstallmentIds([]);
      setSelectedLoanIds([]);
      setOneOffItems([]);
      setNotes("");
      invalidate(["billings"]);

      if (mode === "pdf") {
        toast.success("Cobrança gerada! Preparando PDF...");
        void triggerPdfPrint(res.item);
      } else {
        const url = buildPayUrl(res.item);
        const copied = await copyTextSafe(url);
        if (copied) {
          toast.success("Cobrança gerada e link copiado!");
        } else {
          toast.success("Cobrança gerada! Clique em Link na lista abaixo para copiar.");
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar cobrança.");
    } finally {
      setSavingBilling(false);
    }
  };

  const handleCreateBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitUnifiedBilling("pdf");
  };

  const handleCreateSeparateBillings = async () => {
    if (!hasSavedPix) {
      toast.error("Salve sua chave Pix de recebimento acima antes de gerar as cobranças.");
      return;
    }
    if (combinedItems.length === 0) {
      toast.error("Selecione pelo menos um item para gerar cobranças separadas.");
      return;
    }
    const fallbackPerson = isMultiBillingLabel(personName) ? "" : personName.trim();
    const hasMissingDebtor = combinedItems.some((item) => !item.debtorName?.trim());
    if (hasMissingDebtor && fallbackPerson.length < 2) {
      toast.error("Informe o nome da pessoa cobrada.");
      return;
    }

    setSavingBilling(true);
    try {
      const created: BillingRecord[] = [];
      for (const item of combinedItems) {
        const res = await apiFetch<{ item: BillingRecord }>(`/api/billings?panel=${panel}`, {
          method: "POST",
          body: JSON.stringify({
            personName: item.debtorName?.trim() || fallbackPerson,
            referenceMonth: month,
            items: [item],
            notes: notes.trim() || null,
          }),
        });
        created.push(res.item);
      }

      const addedTotal = created.reduce((sum, b) => sum + b.totalAmountCents, 0);
      qc.setQueryData<BillingsResponse>(["billings", month, panel, cardScope], (prev) =>
        prev
          ? {
              ...prev,
              pendingTotalCents: prev.pendingTotalCents + addedTotal,
              items: [...created.reverse(), ...prev.items],
            }
          : prev,
      );
      setSelectedPeople([]);
      setPersonName("");
      setSelectedCardInstallmentIds([]);
      setSelectedLoanIds([]);
      setOneOffItems([]);
      setNotes("");
      toast.success(
        `${created.length} cobrança(s) separada(s) gerada(s)! Use Copiar Pix ou PDF em cada uma.`,
      );
      invalidate(["billings"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar cobranças separadas.");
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
      qc.setQueryData<BillingsResponse>(["billings", month, panel, cardScope], (prev) =>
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
      qc.setQueryData<BillingsResponse>(["billings", month, panel, cardScope], (prev) =>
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

  return (
    <div className="space-y-6">
      <div className="space-y-6">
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
                  label="Nome da cobrança / Pessoa cobrada"
                  placeholder="Ex: João (preenchido automaticamente ao selecionar pessoas)"
                  value={personName}
                  onChange={(e) => {
                    setPersonName(e.target.value);
                    if (selectedPeople.length > 0 && e.target.value.trim() === "") {
                      setSelectedPeople([]);
                    }
                  }}
                />
                {suggestedPeople.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[var(--color-text-muted)]">
                        Selecionar pessoas (pode marcar mais de uma):
                      </span>
                      {suggestedPeople.map((name) => {
                        const isSelected = selectedPeople.some(
                          (p) => normalizeName(p) === normalizeName(name),
                        );
                        return (
                          <button
                            key={name}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => handleSelectPersonQuick(name)}
                            className={`rounded-full border px-3 py-1 text-xs font-bold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)] ${
                              isSelected
                                ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-ink)]"
                                : "border-[var(--color-border)] bg-[var(--color-pink-soft)] text-[var(--color-text)] hover:border-[var(--color-primary)]"
                            }`}
                          >
                            {isSelected ? `✓ ${name}` : name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-bold text-[var(--color-text-muted)]">Cartão:</span>
                    <button
                      type="button"
                      aria-pressed={cardScope === "all"}
                      onClick={() => setCardScope("all")}
                      className={`rounded-full px-2.5 py-0.5 font-bold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)] ${
                        cardScope === "all"
                          ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)]"
                          : "bg-[var(--color-surface-subtle)] text-[var(--color-text-muted)]"
                      }`}
                    >
                      Mês atual e próximas
                    </button>
                    <button
                      type="button"
                      aria-pressed={cardScope === "month"}
                      onClick={() => setCardScope("month")}
                      className={`rounded-full px-2.5 py-0.5 font-bold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)] ${
                        cardScope === "month"
                          ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)]"
                          : "bg-[var(--color-surface-subtle)] text-[var(--color-text-muted)]"
                      }`}
                    >
                      Só {formatMonthBR(month)}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={handleSelectAllMatching}
                      className="font-bold text-[var(--color-primary-strong)] hover:underline cursor-pointer"
                    >
                      Selecionar todas as dívidas
                    </button>
                    {combinedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="font-bold text-[var(--color-text-muted)] hover:underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* As 3 modalidades combináveis */}
              <div className="grid gap-4 lg:grid-cols-3">
                {/* 1. Modalidade Cartão */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-subtle)] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--color-text)]">
                    <CreditCard className="h-4 w-4 text-[var(--color-primary)]" />
                    1. Cartão ({cardScope === "all" ? "mês atual e próximas" : formatMonthBR(month)})
                  </div>
                  {matchingCardGroups.length === 0 ? (
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Sem compras de terceiros no cartão para este filtro.
                    </p>
                  ) : (
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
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
                                <span className="block text-[11px] text-[var(--color-text-muted)]">
                                  {item.cardName} · {formatBRL(item.amountCents)}
                                  {item.dueMonth ? ` · Vence ${formatMonthBR(item.dueMonth)}` : ""}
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
                <div className="flex flex-wrap items-center gap-2">
                  {combinedItems.length > 1 && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="focus-visible:outline-[var(--color-primary-strong)]"
                      disabled={savingBilling}
                      onClick={() => void handleCreateSeparateBillings()}
                    >
                      <Receipt className="h-4 w-4" />
                      {savingBilling
                        ? "Gerando..."
                        : `Gerar separadas (${combinedItems.length} faturas)`}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    className="focus-visible:outline-[var(--color-primary-strong)]"
                    disabled={savingBilling || combinedItems.length === 0}
                    onClick={() => void submitUnifiedBilling("link")}
                  >
                    <Link2 className="h-4 w-4" />
                    {savingBilling
                      ? "Gerando..."
                      : combinedItems.length > 1
                        ? "Gerar cobrança (Link)"
                        : "Gerar cobrança e Link"}
                  </Button>
                  <Button
                    type="submit"
                    className="focus-visible:outline-[var(--color-primary-strong)]"
                    disabled={savingBilling || combinedItems.length === 0}
                  >
                    <Printer className="h-4 w-4" />
                    {savingBilling
                      ? "Gerando..."
                      : combinedItems.length > 1
                        ? "Gerar 1 fatura única (PDF)"
                        : "Gerar cobrança e PDF"}
                  </Button>
                </div>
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
                          variant="outline"
                          onClick={() => handleCopyPixCode(billing)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copiar Pix
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleCopyBillingLink(billing)}
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          Link
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={generatingPdfId === billing.id}
                          onClick={() => void triggerPdfPrint(billing)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {generatingPdfId === billing.id ? "Gerando..." : "PDF"}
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
                            {item.debtorName && (
                              <span className="mr-2 rounded-full bg-[var(--color-pink-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-text)]">
                                {item.debtorName}
                              </span>
                            )}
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

        <PdfPreviewModal
          open={Boolean(previewBilling)}
          onClose={() => {
            setPreviewBilling(null);
            setPreviewPdfAsset(null);
          }}
          title={previewBilling ? `Fatura · ${previewBilling.personName}` : "Prévia do PDF"}
          asset={previewPdfAsset}
          loading={previewLoading}
        >
          {previewBilling && (
            <div className="space-y-5 text-[#352630]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#FF5097] pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src="/branding/taimoney-logo-light.svg"
                    alt="Taimoney"
                    className="h-12 w-auto object-contain"
                  />
                  <div>
                    <p className="font-display text-xl text-[#352630]">Fatura de Cobrança</p>
                    <p className="text-xs font-semibold text-[#796B74]">
                      Referência: {formatMonthBR(previewBilling.referenceMonth)}
                    </p>
                  </div>
                </div>
                <div className="text-right text-xs text-[#796B74]">
                  <p className="font-bold text-[#352630]">Taimoney®</p>
                  <p>Emitido em {formatDateBR(previewBilling.createdAt.slice(0, 10))}</p>
                </div>
              </div>

              {(() => {
                const { groups, namedDebtorCount, isMultiDebtor: multi } =
                  groupBillingItemsByDebtor(previewBilling.items, previewBilling.personName);
                const totalPeopleCount = namedDebtorCount || groups.length;

                return (
                  <div className="space-y-5">
                    {groups.map((group) => (
                      <div
                        key={`${group.isNamedDebtor ? "named" : "other"}:${group.name}`}
                        className="space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FFF0F6] p-4">
                          <div>
                            <p className="text-[11px] font-bold uppercase text-[#796B74]">
                              {group.isNamedDebtor
                                ? multi
                                  ? "Cobrança de"
                                  : "Cobrança para"
                                : "Itens adicionais"}
                            </p>
                            <p className="font-display text-xl text-[#352630]">{group.name}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] font-bold uppercase text-[#796B74]">
                              {multi ? "Subtotal" : "Valor total a pagar"}
                            </p>
                            <p className="text-2xl font-extrabold tabular-nums text-[#B80D57]">
                              {formatBRL(group.totalCents)}
                            </p>
                          </div>
                        </div>

                        <table className="w-full border-collapse text-xs" aria-label={`Itens de ${group.name}`}>
                          <thead>
                            <tr className="border-b border-[#F0E5EB] text-left text-[#796B74]">
                              <th scope="col" className="py-2 pr-2">Tipo</th>
                              <th scope="col" className="py-2 pr-2">Descrição</th>
                              <th scope="col" className="py-2 text-right">Valor</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.items.map((item, idx) => (
                              <tr key={idx} className="border-b border-[#F0E5EB]">
                                <td className="py-2 pr-2 font-bold text-[#B80D57]">
                                  {MODALITY_LABELS[item.modality]}
                                </td>
                                <td className="py-2 pr-2">
                                  <p className="font-bold text-[#352630]">{item.description}</p>
                                  {item.detail && (
                                    <p className="text-[11px] text-[#796B74]">{item.detail}</p>
                                  )}
                                </td>
                                <td className="py-2 text-right font-extrabold tabular-nums text-[#352630]">
                                  {formatBRL(item.amountCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}

                    {multi && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#FF5097] bg-[#FFF0F6] p-4">
                        <div>
                          <p className="text-[11px] font-bold uppercase text-[#796B74]">
                            Cobrança total ({totalPeopleCount}{" "}
                            {totalPeopleCount === 1 ? "pessoa" : "pessoas"})
                          </p>
                          <p className="text-sm font-extrabold text-[#352630]">
                            {MULTI_BILLING_LABEL}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] font-bold uppercase text-[#796B74]">
                            Valor total a pagar
                          </p>
                          <p className="text-2xl font-extrabold tabular-nums text-[#B80D57]">
                            {formatBRL(previewBilling.totalAmountCents)}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="rounded-2xl border border-[#cfe35b] bg-[#F6FAD9] p-4">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-xs font-bold uppercase text-[#4e610d]">
                      Dados para Pagamento via Pix
                    </p>
                    <p className="text-sm font-extrabold text-[#352630] break-all">
                      Chave Pix: <span className="select-all">{previewBilling.pixKey}</span>
                    </p>
                    <p className="text-xs text-[#352630]">
                      Titular: <strong>{previewBilling.pixReceiverName}</strong>
                      {previewBilling.pixBankName ? ` · Banco: ${previewBilling.pixBankName}` : ""}
                    </p>
                    {previewBilling.notes && (
                      <p className="text-xs text-[#796B74]">Observação: {previewBilling.notes}</p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1.5">
                      <Button
                        type="button"
                        size="sm"
                        className="focus-visible:outline-[#b80d57]"
                        onClick={() => void handleCopyPixCode(previewBilling)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copiar Pix Copia e Cola
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="focus-visible:outline-[#b80d57]"
                        onClick={() => void handleCopyPixKey(previewBilling)}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        Copiar chave Pix
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="border-[#f0e5eb] bg-white text-[#352630] hover:bg-[#fff0f6] focus-visible:outline-[#b80d57]"
                        onClick={() => void handleCopyBillingLink(previewBilling)}
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Copiar link da cobrança
                      </Button>
                    </div>
                  </div>

                  {previewQrDataUrl && (
                    <div className="shrink-0 flex flex-col items-center gap-1 self-center rounded-2xl border border-[#cfe35b] bg-white p-2.5 text-center sm:self-start">
                      <img
                        src={previewQrDataUrl}
                        alt="QR Code Pix com valor preenchido"
                        className="h-32 w-32"
                      />
                      <span className="max-w-[128px] text-[10px] font-bold leading-tight text-[#4e610d]">
                        Escaneie no app do banco (valor preenchido)
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-[#F0E5EB] pt-3 text-[11px] text-[#796B74]">
                <div className="flex items-center gap-2">
                  <img src="/branding/taimoney-symbol.svg" alt="" aria-hidden="true" className="h-5 w-5" />
                  <span className="font-bold text-[#352630]">Taimoney®</span>
                  <span>— Controle Financeiro Pessoal</span>
                </div>
                <span className="font-bold">Total: {formatBRL(previewBilling.totalAmountCents)}</span>
              </div>
            </div>
          )}
        </PdfPreviewModal>
      </div>
    </div>
  );
}
