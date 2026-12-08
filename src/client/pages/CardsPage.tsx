import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  Layers,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { generateInstallmentPlan } from "@shared/finance/credit-card";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR, getTodayInTimezone } from "@shared/finance/dates";
import { CategorySelect } from "@/components/CategorySelect";
import { PersonSelect } from "@/components/PersonSelect";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { useMonth } from "@/contexts/MonthContext";
import { usePanel } from "@/contexts/PanelContext";
import {
  type CreditCardItem,
  type CreditPurchaseItem,
  useCardsQuery,
  useCreditPurchasesQuery,
  useInvalidateFinance,
  useSettingsQuery,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";
import { InvoicesPage } from "./InvoicesPage";

export function CardsPage() {
  const { timezone } = useMonth();
  const { panel } = usePanel();
  const isPartnerPanel = panel === "partner";
  const isSharedPanel = panel === "shared";
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<"cards" | "invoices">(() =>
    searchParams.get("aba") === "faturas" ? "invoices" : "cards",
  );
  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();

  const { data: cardsData, isLoading: loadingCards } = useCardsQuery(panel);
  const { data: settingsData } = useSettingsQuery();

  const [cardFilter, setCardFilter] = useState("");
  const [personFilter, setPersonFilter] = useState("");
  const [search, setSearch] = useState("");

  const { data: purchasesData, isLoading: loadingPurchases } = useCreditPurchasesQuery({
    cardId: cardFilter || undefined,
    personId: personFilter || undefined,
    q: search || undefined,
    panel,
  });

  const cards = cardsData?.items || [];
  const purchases = purchasesData?.items || [];
  const categories = settingsData?.categories || [];
  const people = settingsData?.people || [];

  // Modal de Cartão
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardItem | null>(null);
  const [deleteCardTarget, setDeleteCardTarget] = useState<CreditCardItem | null>(null);

  const [cardName, setCardName] = useState("");
  const [bankName, setBankName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [cardType, setCardType] = useState<"credit" | "vr">("credit");
  const [rechargeDay, setRechargeDay] = useState<string>("");
  const [limitCents, setLimitCents] = useState(0);
  const [closingDay, setClosingDay] = useState<string>("");
  const [dueDay, setDueDay] = useState("5");
  const [isActive, setIsActive] = useState(true);

  // Modal de Compra
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<CreditPurchaseItem | null>(null);
  const [deletePurchaseTarget, setDeletePurchaseTarget] = useState<CreditPurchaseItem | null>(
    null,
  );
  const [expandedPurchaseId, setExpandedPurchaseId] = useState<string | null>(null);

  const [pDescription, setPDescription] = useState("");
  const [pTotalCents, setPTotalCents] = useState(0);
  const [pDate, setPDate] = useState(() => getTodayInTimezone(timezone));
  const [pCardId, setPCardId] = useState("");
  const [pCategoryId, setPCategoryId] = useState("");
  const [pPersonId, setPPersonId] = useState("");
  const [pInstallments, setPInstallments] = useState("1");
  const [pNotes, setPNotes] = useState("");

  const [saving, setSaving] = useState(false);

  const openCreateCard = () => {
    setEditingCard(null);
    setCardName("");
    setBankName("");
    setIdentifier("");
    setCardType("credit");
    setRechargeDay("");
    setLimitCents(0);
    setClosingDay("");
    setDueDay("5");
    setIsActive(true);
    setCardModalOpen(true);
  };

  const openEditCard = (card: CreditCardItem) => {
    setEditingCard(card);
    setCardName(card.name);
    setBankName(card.bankName);
    setIdentifier(card.identifier);
    setCardType(card.cardType || "credit");
    setRechargeDay(card.rechargeDay ? String(card.rechargeDay) : "");
    setLimitCents(card.limitCents || 0);
    setClosingDay(card.closingDay ? String(card.closingDay) : "");
    setDueDay(String(card.dueDay));
    setIsActive(card.isActive);
    setCardModalOpen(true);
  };

  const openCreatePurchase = () => {
    if (cards.length === 0) {
      toast.error("Cadastre um cartão de crédito primeiro.");
      openCreateCard();
      return;
    }
    const activeCards = cards.filter((c) => c.isActive);
    setEditingPurchase(null);
    setPDescription("");
    setPTotalCents(0);
    setPDate(getTodayInTimezone(timezone));
    setPCardId((activeCards[0] || cards[0])?.id || "");
    setPCategoryId(categories[0]?.id || "");
    setPPersonId(people[0]?.id || "");
    setPInstallments("1");
    setPNotes("");
    setPurchaseModalOpen(true);
  };

  useEffect(() => {
    if (
      searchParams.get("novo") === "1" &&
      cards.length > 0 &&
      categories.length > 0 &&
      people.length > 0
    ) {
      openCreatePurchase();
      searchParams.delete("novo");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, cards.length, categories.length, people.length]);

  const openEditPurchase = (p: CreditPurchaseItem) => {
    setEditingPurchase(p);
    setPDescription(p.description);
    setPTotalCents(p.totalAmountCents);
    setPDate(p.purchaseDate);
    setPCardId(p.cardId);
    setPCategoryId(p.categoryId);
    setPPersonId(p.personId);
    setPInstallments(String(p.installmentCount));
    setPNotes(p.notes || "");
    setPurchaseModalOpen(true);
  };

  const selectedCardForPreview = cards.find((c) => c.id === pCardId);

  const installmentPreview = useMemo(() => {
    if (!selectedCardForPreview || pTotalCents <= 0 || !pDate) return [];
    try {
      return generateInstallmentPlan({
        purchaseDate: pDate,
        totalAmountCents: pTotalCents,
        installmentCount: Math.max(1, Math.min(48, Number(pInstallments) || 1)),
        closingDay: selectedCardForPreview.closingDay,
        dueDay: selectedCardForPreview.dueDay,
      });
    } catch {
      return [];
    }
  }, [selectedCardForPreview, pTotalCents, pDate, pInstallments]);

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDueDay = Number(dueDay);
    if (cardType === "credit" && (!dueDay || parsedDueDay < 1 || parsedDueDay > 31)) {
      toast.error("Informe o dia de pagamento da fatura entre 1 e 31.");
      return;
    }
    const parsedClosingDay = closingDay ? Number(closingDay) : null;
    if (cardType === "credit" && parsedClosingDay !== null && (parsedClosingDay < 1 || parsedClosingDay > 31)) {
      toast.error("Informe o dia de fechamento entre 1 e 31.");
      return;
    }
    const parsedRechargeDay = rechargeDay ? Number(rechargeDay) : null;
    if (cardType === "vr" && parsedRechargeDay !== null && (parsedRechargeDay < 1 || parsedRechargeDay > 31)) {
      toast.error("Informe o dia da recarga entre 1 e 31.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: cardName.trim() || bankName.trim(),
        bankName: bankName.trim(),
        identifier: identifier.trim(),
        cardType,
        rechargeDay: cardType === "vr" ? parsedRechargeDay : null,
        limitCents: limitCents > 0 ? limitCents : null,
        closingDay: cardType === "vr" ? 31 : parsedClosingDay,
        dueDay: cardType === "vr" ? 1 : parsedDueDay,
        isActive,
      };
      if (editingCard) {
        const res = await apiFetch<{ item: CreditCardItem }>(
          `/api/cards/${editingCard.id}?panel=${panel}`,
          {
            method: "PUT",
            body: JSON.stringify(payload),
          },
        );
        qc.setQueriesData<{ items: CreditCardItem[] }>({ queryKey: ["cards"] }, (prev) =>
          prev
            ? { ...prev, items: prev.items.map((c) => (c.id === res.item.id ? res.item : c)) }
            : prev,
        );
        toast.success("Cartão atualizado e faturas em aberto recalculadas.");
      } else {
        const res = await apiFetch<{ item: CreditCardItem }>(`/api/cards?panel=${panel}`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        qc.setQueriesData<{ items: CreditCardItem[] }>({ queryKey: ["cards"] }, (prev) =>
          prev ? { ...prev, items: [...prev.items, res.item] } : prev,
        );
        toast.success("Cartão cadastrado.");
      }
      setCardModalOpen(false);
      invalidate(["cards", "invoices", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar cartão.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCard = async () => {
    if (!deleteCardTarget) return;
    const removedCardId = deleteCardTarget.id;
    setSaving(true);
    try {
      await apiFetch(`/api/cards/${removedCardId}?panel=${panel}`, { method: "DELETE" });
      qc.setQueriesData<{ items: CreditCardItem[] }>({ queryKey: ["cards"] }, (prev) =>
        prev ? { ...prev, items: prev.items.filter((c) => c.id !== removedCardId) } : prev,
      );
      setDeleteCardTarget(null);
      toast.success("Cartão excluído.");
      invalidate(["cards", "credit-purchases", "invoices", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir cartão.");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pTotalCents <= 0) {
      toast.error("Informe um valor total maior que zero.");
      return;
    }
    const isVrPurchase = selectedCardForPreview?.cardType === "vr";
    const parsedInstallments = isVrPurchase ? 1 : Number(pInstallments);
    if (!isVrPurchase && (!pInstallments || parsedInstallments < 1 || parsedInstallments > 48)) {
      toast.error("Informe a quantidade de parcelas entre 1 e 48.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        description: pDescription,
        totalAmountCents: pTotalCents,
        purchaseDate: pDate,
        cardId: pCardId,
        categoryId: pCategoryId,
        personId: pPersonId,
        installmentCount: parsedInstallments,
        notes: pNotes || null,
      };
      if (isPartnerPanel) {
        await apiFetch("/api/family/approval-requests", {
          method: "POST",
          body: JSON.stringify({
            operationType: editingPurchase ? "UPDATE_CREDIT_PURCHASE" : "CREATE_CREDIT_PURCHASE",
            financialRecordId: editingPurchase ? editingPurchase.id : null,
            proposedData: payload,
          }),
        });
        toast.success("Solicitação de compra enviada para aprovação do parceiro!");
      } else if (editingPurchase) {
        const res = await apiFetch<{ item?: CreditPurchaseItem }>(
          `/api/credit-purchases/${editingPurchase.id}?panel=${panel}`,
          {
            method: "PUT",
            body: JSON.stringify(payload),
          },
        );
        if (res.item) {
          qc.setQueriesData<{ items: CreditPurchaseItem[] }>(
            { queryKey: ["credit-purchases"] },
            (prev) =>
              prev
                ? {
                    ...prev,
                    items: prev.items.map((p) => (p.id === res.item!.id ? res.item! : p)),
                  }
                : prev,
          );
        }
        toast.success("Compra e parcelas atualizadas.");
      } else {
        const res = await apiFetch<{ item?: CreditPurchaseItem }>(
          `/api/credit-purchases?panel=${panel}`,
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );
        if (res.item) {
          qc.setQueriesData<{ items: CreditPurchaseItem[] }>(
            { queryKey: ["credit-purchases"] },
            (prev) => (prev ? { ...prev, items: [res.item!, ...prev.items] } : prev),
          );
        }
        toast.success("Compra registrada e parcelas vinculadas às faturas.");
      }
      setPurchaseModalOpen(false);
      invalidate(["credit-purchases", "invoices", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar compra.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePurchase = async () => {
    if (!deletePurchaseTarget) return;
    const removedId = deletePurchaseTarget.id;
    setSaving(true);
    try {
      if (isPartnerPanel) {
        await apiFetch("/api/family/approval-requests", {
          method: "POST",
          body: JSON.stringify({
            operationType: "DELETE_CREDIT_PURCHASE",
            financialRecordId: removedId,
            proposedData: {
              description: deletePurchaseTarget.description,
              totalAmountCents: deletePurchaseTarget.totalAmountCents,
            },
          }),
        });
        toast.success("Solicitação de exclusão enviada para aprovação!");
      } else {
        await apiFetch(`/api/credit-purchases/${removedId}?panel=${panel}`, {
          method: "DELETE",
        });
        qc.setQueriesData<{ items: CreditPurchaseItem[] }>(
          { queryKey: ["credit-purchases"] },
          (prev) => (prev ? { ...prev, items: prev.items.filter((p) => p.id !== removedId) } : prev),
        );
        toast.success("Compra e parcelas removidas.");
      }
      setDeletePurchaseTarget(null);
      invalidate(["credit-purchases", "invoices", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir compra.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1.5 rounded-2xl bg-[var(--color-pink-soft)] p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("cards")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "cards"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Cartões e Compras
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("invoices")}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "invoices"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Faturas
        </button>
      </div>

      {activeTab === "invoices" ? (
        <InvoicesPage />
      ) : (
      <>
      {/* Cabeçalho e Lista de Cartões */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">
            Cartões de Crédito e Compras
          </h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Cada compra é exibida na sua data real, mas impacta o saldo somente no mês de
            vencimento da fatura.
          </p>
        </div>

        {!isSharedPanel && (
          <div className="flex flex-wrap gap-2">
            {!isPartnerPanel && (
              <Button variant="secondary" onClick={openCreateCard}>
                <CreditCard className="h-4 w-4" />
                Novo cartão / VR
              </Button>
            )}
            <Button onClick={openCreatePurchase}>
              <Plus className="h-4 w-4" />
              {isPartnerPanel ? "Solicitar compra no cartão" : "Nova compra no cartão"}
            </Button>
          </div>
        )}
      </div>

      {loadingCards ? (
        <div className="h-28 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : cards.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="Nenhum cartão cadastrado"
          description="Cadastre seu primeiro cartão informando dia de fechamento e dia de vencimento."
          action={
            <Button onClick={openCreateCard}>
              <Plus className="h-4 w-4" />
              Cadastrar cartão
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <Card key={card.id} className="flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg text-[var(--color-text)]">{card.name}</h3>
                    <Badge variant={card.cardType === "vr" ? "pink" : "navy"}>
                      {card.cardType === "vr" ? "VR" : "Crédito"}
                    </Badge>
                    <Badge variant={card.isActive ? "lime" : "slate"}>
                      {card.isActive ? "Ativo" : "Inativo"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    {card.bankName}
                    {card.identifier ? ` · ${card.identifier}` : ""}
                  </p>
                </div>
                {!isSharedPanel && !isPartnerPanel && (
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => openEditCard(card)}
                      aria-label={`Editar cartão ${card.name}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteCardTarget(card)}
                      aria-label={`Excluir cartão ${card.name}`}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--color-danger)]" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--color-pink-soft)] p-3 text-xs">
                {card.cardType === "vr" ? (
                  <>
                    <div>
                      <span className="text-[var(--color-text-muted)]">Modalidade</span>
                      <p className="font-extrabold text-[var(--color-text)]">Pré-pago / Débito</p>
                    </div>
                    <div>
                      <span className="text-[var(--color-text-muted)]">Recarga</span>
                      <p className="font-extrabold text-[var(--color-text)]">
                        {card.rechargeDay ? `Dia ${card.rechargeDay}` : "Variável"}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span className="text-[var(--color-text-muted)]">Fechamento</span>
                      <p className="font-extrabold text-[var(--color-text)]">
                        Dia {card.closingDay}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--color-text-muted)]">Vencimento</span>
                      <p className="font-extrabold text-[var(--color-text)]">Dia {card.dueDay}</p>
                    </div>
                  </>
                )}
                {card.limitCents && (
                  <div className="col-span-2 border-t border-[var(--color-border)] pt-1.5">
                    <span className="text-[var(--color-text-muted)]">
                      {card.cardType === "vr" ? "Crédito mensal estimado: " : "Limite: "}
                    </span>
                    <strong className="tabular-nums text-[var(--color-text)]">
                      {formatBRL(card.limitCents)}
                    </strong>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Filtros de Compras */}
      <div className="space-y-3">
        <h3 className="font-display text-lg text-[var(--color-text)]">
          Histórico de compras no cartão
        </h3>
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--color-text-muted)]" />
              <input
                type="text"
                placeholder="Buscar compra..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-3 pl-9 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
              />
            </div>

            <Select value={cardFilter} onChange={(e) => setCardFilter(e.target.value)}>
              <option value="">Todos os cartões</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>

            <Select value={personFilter} onChange={(e) => setPersonFilter(e.target.value)}>
              <option value="">Todos os responsáveis</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        </Card>

        {loadingPurchases ? (
          <div className="h-40 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
        ) : purchases.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="Nenhuma compra no cartão registrada"
            description="Ao registrar uma compra à vista ou parcelada, o Taimoney distribui automaticamente nas faturas corretas."
          />
        ) : (
          <div className="space-y-3">
            {purchases.map((p) => {
              const firstInst = p.installments[0];
              const lastInst = p.installments[p.installments.length - 1];
              const isExpanded = expandedPurchaseId === p.id;

              return (
                <Card key={p.id} className="space-y-3">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[var(--color-text)]">
                          {p.description}
                        </span>
                        <Badge variant="navy">{p.cardName}</Badge>
                        <Badge
                          variant={
                            p.personGroupType === "mosa"
                              ? "pink"
                              : p.personGroupType === "other"
                                ? "slate"
                                : "lime"
                          }
                        >
                          {p.personName}
                        </Badge>
                        <Badge variant="slate">{p.categoryName}</Badge>
                      </div>
                      <p className="text-xs text-[var(--color-text-muted)]">
                        Compra em <strong>{formatDateBR(p.purchaseDate)}</strong> ·{" "}
                        {p.installmentCount}x
                        {firstInst && (
                          <> · 1ª fatura: venc. {formatDateBR(firstInst.dueDate)}</>
                        )}
                        {p.installmentCount > 1 && lastInst && (
                          <> até {formatMonthBR(lastInst.dueMonth, true)}</>
                        )}
                      </p>
                      {p.notes && (
                        <p className="text-xs text-[var(--color-text-muted)]">{p.notes}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <div className="text-right">
                        <p className="text-base font-extrabold tabular-nums text-[var(--color-text)]">
                          {formatBRL(p.totalAmountCents)}
                        </p>
                        {p.installmentCount > 1 && firstInst && (
                          <p className="text-[11px] text-[var(--color-text-muted)] tabular-nums">
                            {p.installmentCount}x de ~{formatBRL(firstInst.amountCents)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setExpandedPurchaseId(isExpanded ? null : p.id)}
                        >
                          <Layers className="h-3.5 w-3.5" />
                          Parcelas
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => openEditPurchase(p)}
                          aria-label={`Editar ${p.description}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setDeletePurchaseTarget(p)}
                          aria-label={`Excluir ${p.description}`}
                        >
                          <Trash2 className="h-4 w-4 text-[var(--color-danger)]" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {isExpanded && p.installments.length > 0 && (
                    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-pink-soft)]/50 p-3">
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
                        Detalhamento das parcelas e faturas comprometidas
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {p.installments.map((inst) => (
                          <div
                            key={inst.id}
                            className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs"
                          >
                            <span>
                              <strong>
                                {inst.installmentNumber}/{inst.totalInstallments}
                              </strong>{" "}
                              · {formatDateBR(inst.dueDate)}
                            </span>
                            <span className="font-extrabold tabular-nums text-[var(--color-text)]">
                              {formatBRL(inst.amountCents)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de Cartão */}
      <Dialog
        open={cardModalOpen}
        onClose={() => setCardModalOpen(false)}
        title={editingCard ? "Editar cartão / VR" : "Novo cartão ou VR"}
        description="Informe apenas nome, instituição e uma identificação curta (ex: final 1234). Nunca insira número completo ou CVV."
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Banco ou instituição"
              placeholder={cardType === "vr" ? "Ex: Alelo, Flash, Sodexo" : "Ex: Nubank, Itaú, Inter"}
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              required
            />
            <Select
              label="Tipo de cartão"
              value={cardType}
              onChange={(e) => setCardType(e.target.value as "credit" | "vr")}
            >
              <option value="credit">Cartão de Crédito</option>
              <option value="vr">VR (Vale-Refeição / Alimentação)</option>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nome do cartão (opcional)"
              placeholder="Se vazio, usa o nome do banco"
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
            />
            <Input
              label="Final / Identificação (opcional)"
              placeholder="Ex: Final 4321"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
          </div>

          {cardType === "vr" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Dia da recarga (opcional)"
                type="text"
                inputMode="numeric"
                placeholder="Ex: 1 ou 15"
                value={rechargeDay}
                onChange={(e) => setRechargeDay(e.target.value.replace(/\D/g, ""))}
              />
              <CurrencyInput
                label="Crédito mensal estimado (opcional)"
                valueCents={limitCents}
                onChangeCents={setLimitCents}
              />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Dia de pagamento da fatura"
                type="text"
                inputMode="numeric"
                placeholder="Ex: 5"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value.replace(/\D/g, ""))}
                required
              />
              <Input
                label="Dia de fechamento (opcional)"
                type="text"
                inputMode="numeric"
                placeholder="Automático"
                value={closingDay}
                onChange={(e) => setClosingDay(e.target.value.replace(/\D/g, ""))}
              />
              <CurrencyInput
                label="Limite (opcional)"
                valueCents={limitCents}
                onChangeCents={setLimitCents}
              />
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-bold text-[var(--color-text)] cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded accent-[#FF5097]"
            />
            Cartão ativo para novas compras
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCardModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Salvar cartão"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal de Compra no Cartão */}
      <Dialog
        open={purchaseModalOpen}
        onClose={() => setPurchaseModalOpen(false)}
        title={editingPurchase ? "Editar compra no cartão" : "Nova compra no cartão"}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSavePurchase} className="space-y-4">
          <Input
            label="Descrição da compra"
            placeholder="Ex: Farmácia, Passagem aérea, Notebook"
            value={pDescription}
            onChange={(e) => setPDescription(e.target.value)}
            required
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <CurrencyInput
              label="Valor total da compra"
              valueCents={pTotalCents}
              onChangeCents={setPTotalCents}
              required
            />
            <Input
              label="Data real da compra"
              type="date"
              value={pDate}
              onChange={(e) => setPDate(e.target.value)}
              required
            />
            {selectedCardForPreview?.cardType === "vr" ? (
              <div className="flex items-end">
                <div className="w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-lime-soft)] px-3 py-2 text-xs font-bold text-[var(--color-text)]">
                  VR pré-pago (à vista)
                </div>
              </div>
            ) : (
              <Input
                label="Parcelas"
                type="text"
                inputMode="numeric"
                placeholder="1"
                value={pInstallments}
                onChange={(e) => setPInstallments(e.target.value.replace(/\D/g, ""))}
                required
              />
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Cartão"
              value={pCardId}
              onChange={(e) => {
                const nextId = e.target.value;
                setPCardId(nextId);
                const chosen = cards.find((c) => c.id === nextId);
                if (chosen?.cardType === "vr") {
                  setPInstallments("1");
                }
              }}
            >
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.cardType === "vr" ? "(VR)" : `(fecha ${c.closingDay}, vence ${c.dueDay})`}
                </option>
              ))}
            </Select>

            <PersonSelect
              label="Responsável pelo gasto"
              people={people}
              value={pPersonId}
              onChange={setPPersonId}
              required
            />

            <CategorySelect
              label="Categoria"
              categories={categories}
              value={pCategoryId}
              onChange={setPCategoryId}
              required
            />
          </div>

          <Input
            label="Observações (opcional)"
            value={pNotes}
            onChange={(e) => setPNotes(e.target.value)}
          />

          {/* Prévia em tempo real do fechamento/vencimento */}
          {installmentPreview.length > 0 && (
            <div className="rounded-2xl border border-[#cfe35b] bg-[var(--color-lime-soft)] p-3.5 text-xs dark:border-[#6a7f1f]">
              <p className="font-bold text-[#4e610d] dark:text-[#e4f482]">
                Prévia de impacto nas faturas ({installmentPreview.length} parcela
                {installmentPreview.length > 1 ? "s" : ""}):
              </p>
              <div className="mt-2 max-h-32 space-y-1 overflow-y-auto pr-1">
                {installmentPreview.map((item) => (
                  <div
                    key={item.installmentNumber}
                    className="flex items-center justify-between text-[var(--color-text)]"
                  >
                    <span>
                      Parcela {item.installmentNumber}/{item.totalInstallments} · Fecha{" "}
                      {formatDateBR(item.closingDate)} · Vence{" "}
                      <strong>{formatDateBR(item.dueDate)}</strong>
                    </span>
                    <strong className="tabular-nums">{formatBRL(item.amountCents)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPurchaseModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving
                ? "Salvando..."
                : editingPurchase
                  ? "Salvar alterações"
                  : "Registrar compra"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteCardTarget)}
        onClose={() => setDeleteCardTarget(null)}
        onConfirm={handleDeleteCard}
        title="Excluir cartão"
        description={`Deseja excluir o cartão "${deleteCardTarget?.name}" e todas as suas compras e faturas?`}
        loading={saving}
      />

      <ConfirmDialog
        open={Boolean(deletePurchaseTarget)}
        onClose={() => setDeletePurchaseTarget(null)}
        onConfirm={handleDeletePurchase}
        title="Excluir compra"
        description={`Deseja excluir "${deletePurchaseTarget?.description}" e todas as suas parcelas?`}
        loading={saving}
      />
      </>
      )}
    </div>
  );
}
