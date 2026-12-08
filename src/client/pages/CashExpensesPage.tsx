import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDownUp, HandCoins, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR, getTodayInTimezone } from "@shared/finance/dates";
import { CategorySelect } from "@/components/CategorySelect";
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
  type CashExpenseItem,
  useCashExpensesQuery,
  useInvalidateFinance,
  useSettingsQuery,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";
import { PixLoansPage } from "./PixLoansPage";

export function CashExpensesPage() {
  const [activeTab, setActiveTab] = useState<"expenses" | "pix-loans">("expenses");
  const { month, timezone } = useMonth();
  const { panel } = usePanel();
  const isPartnerPanel = panel === "partner";
  const isSharedPanel = panel === "shared";
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();

  const [scope, setScope] = useState<"month" | "all">("month");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");

  const { data: settingsData } = useSettingsQuery();
  const { data, isLoading } = useCashExpensesQuery({
    month: scope === "month" ? month : undefined,
    categoryId: categoryFilter || undefined,
    q: search || undefined,
    panel,
  });

  const categories = settingsData?.categories || [];

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CashExpenseItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CashExpenseItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amountCents, setAmountCents] = useState(0);
  const [purchaseDate, setPurchaseDate] = useState(() => getTodayInTimezone(timezone));
  const [paymentMethod, setPaymentMethod] = useState<"debit" | "pix">("pix");
  const [notes, setNotes] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceMonths, setRecurrenceMonths] = useState("12");

  const openCreate = () => {
    setEditing(null);
    setDescription("");
    setCategoryId(categories[0]?.id || "");
    setAmountCents(0);
    setPurchaseDate(getTodayInTimezone(timezone));
    setPaymentMethod("pix");
    setNotes("");
    setIsRecurring(false);
    setRecurrenceMonths("12");
    setModalOpen(true);
  };

  useEffect(() => {
    if (searchParams.get("novo") === "1" && categories.length > 0) {
      openCreate();
      searchParams.delete("novo");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, categories.length]);

  const openEdit = (item: CashExpenseItem) => {
    setEditing(item);
    setDescription(item.description);
    setCategoryId(item.categoryId);
    setAmountCents(item.amountCents);
    setPurchaseDate(item.purchaseDate);
    setPaymentMethod(item.paymentMethod);
    setNotes(item.notes || "");
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amountCents <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    if (!categoryId) {
      toast.error("Selecione uma categoria.");
      return;
    }
    const parsedRecurrenceMonths = Number(recurrenceMonths);
    if (!editing && isRecurring && (!recurrenceMonths || parsedRecurrenceMonths < 1 || parsedRecurrenceMonths > 36)) {
      toast.error("Informe a quantidade de meses entre 1 e 36.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        description,
        categoryId,
        amountCents,
        purchaseDate,
        paymentMethod,
        notes: notes || null,
        ...(!editing
          ? {
              isRecurring,
              recurrenceMonths: isRecurring ? parsedRecurrenceMonths : 1,
            }
          : {}),
      };
      if (isPartnerPanel) {
        await apiFetch("/api/family/approval-requests", {
          method: "POST",
          body: JSON.stringify({
            operationType: editing ? "UPDATE_CASH_EXPENSE" : "CREATE_CASH_EXPENSE",
            financialRecordId: editing ? editing.id : null,
            proposedData: payload,
          }),
        });
        toast.success("Solicitação enviada para aprovação do parceiro!");
      } else if (editing) {
        const res = await apiFetch<{ item: CashExpenseItem }>(
          `/api/cash-expenses/${editing.id}?panel=${panel}`,
          {
            method: "PUT",
            body: JSON.stringify(payload),
          },
        );
        qc.setQueriesData<{ items: CashExpenseItem[] }>({ queryKey: ["cash-expenses"] }, (prev) =>
          prev
            ? { ...prev, items: prev.items.map((it) => (it.id === res.item.id ? res.item : it)) }
            : prev,
        );
        toast.success("Despesa atualizada.");
      } else {
        const res = await apiFetch<{ item: CashExpenseItem; items: CashExpenseItem[] }>(
          `/api/cash-expenses?panel=${panel}`,
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );
        const createdList = res.items || [res.item];
        for (const [qKey] of qc.getQueriesData<{ items: CashExpenseItem[] }>({
          queryKey: ["cash-expenses"],
        })) {
          const filterObj = qKey[1] as { month?: string } | undefined;
          const matching = filterObj?.month
            ? createdList.filter((it) => it.purchaseMonth === filterObj.month)
            : createdList;
          if (matching.length === 0) continue;
          qc.setQueryData<{ items: CashExpenseItem[] }>(qKey, (prev) =>
            prev ? { ...prev, items: [...matching, ...prev.items] } : prev,
          );
        }
        toast.success(
          isRecurring
            ? `Despesa fixa registrada para ${parsedRecurrenceMonths} meses.`
            : "Despesa registrada.",
        );
      }
      setModalOpen(false);
      invalidate(["cash-expenses", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar despesa.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const removedId = deleteTarget.id;
    setSaving(true);
    try {
      if (isPartnerPanel) {
        await apiFetch("/api/family/approval-requests", {
          method: "POST",
          body: JSON.stringify({
            operationType: "DELETE_CASH_EXPENSE",
            financialRecordId: removedId,
            proposedData: {
              description: deleteTarget.description,
              amountCents: deleteTarget.amountCents,
            },
          }),
        });
        toast.success("Solicitação de exclusão enviada para aprovação!");
      } else {
        await apiFetch(`/api/cash-expenses/${removedId}?panel=${panel}`, {
          method: "DELETE",
        });
        qc.setQueriesData<{ items: CashExpenseItem[] }>({ queryKey: ["cash-expenses"] }, (prev) =>
          prev ? { ...prev, items: prev.items.filter((it) => it.id !== removedId) } : prev,
        );
        toast.success("Despesa excluída.");
      }
      setDeleteTarget(null);
      invalidate(["cash-expenses", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir despesa.");
    } finally {
      setSaving(false);
    }
  };

  const items = data?.items || [];
  const totalCash = items.reduce((s, i) => s + i.amountCents, 0);

  return (
    <div className="space-y-5">
      <div className="no-print flex items-center gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("expenses")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
            activeTab === "expenses"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          <ArrowDownUp className="h-3.5 w-3.5" />
          Débito / Pix
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("pix-loans")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
            activeTab === "pix-loans"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          <HandCoins className="h-3.5 w-3.5" />
          Pix Emprestados
        </button>
      </div>

      {activeTab === "pix-loans" ? (
        <PixLoansPage />
      ) : (
        <>
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">
            Despesas no Débito ou Pix
          </h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Saídas imediatas da conta impactam exatamente o mês da data da compra.
          </p>
        </div>

        {!isSharedPanel && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {isPartnerPanel ? "Solicitar lançamento" : "Nova despesa"}
          </Button>
        )}
      </div>

      {/* Resumo rápido unificado */}
      <Card tone="pink" className="flex items-center justify-between p-4">
        <div>
          <p className="text-xs font-bold text-[var(--color-text-muted)]">
            Débito ou Pix · Total filtrado
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(totalCash)}
          </p>
        </div>
        <span className="text-xs font-bold text-[var(--color-text-muted)]">
          {items.length} lançamento(s)
        </span>
      </Card>

      {/* Filtros */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--color-text-muted)]" />
            <input
              type="text"
              placeholder="Buscar descrição..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] pr-3 pl-9 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
            />
          </div>

          <Select value={scope} onChange={(e) => setScope(e.target.value as "month" | "all")}>
            <option value="month">Apenas {formatMonthBR(month)}</option>
            <option value="all">Histórico completo</option>
          </Select>

          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <div className="h-44 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ArrowDownUp}
          title="Nenhuma despesa encontrada"
          description="Registre seus gastos no débito ou Pix com poucos toques."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Adicionar despesa
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="divide-y divide-[var(--color-border)]">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--color-text)]">
                      {item.description}
                    </span>
                    <Badge variant="pink">Débito ou Pix</Badge>
                    <Badge variant="slate">{item.categoryName}</Badge>
                    {item.isRecurring && <Badge variant="navy">Recorrente</Badge>}
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Data: {formatDateBR(item.purchaseDate)}
                    {item.notes ? ` · ${item.notes}` : ""}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="text-base font-extrabold tabular-nums text-[var(--color-text)]">
                    {formatBRL(item.amountCents)}
                  </span>
                  {!isSharedPanel && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => openEdit(item)}
                        aria-label={`Editar ${item.description}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setDeleteTarget(item)}
                        aria-label={`Excluir ${item.description}`}
                      >
                        <Trash2 className="h-4 w-4 text-[var(--color-danger)]" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Editar despesa" : "Nova despesa no Débito ou Pix"}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Descrição da compra"
            placeholder="Ex: Supermercado, Almoço, Combustível"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Valor"
              valueCents={amountCents}
              onChangeCents={setAmountCents}
              required
            />
            <Input
              label="Data da compra"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              required
            />
          </div>

          <CategorySelect
            label="Categoria"
            categories={categories}
            value={categoryId}
            onChange={setCategoryId}
            required
          />

          <Input
            label="Observações (opcional)"
            placeholder="Detalhes opcionais"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          {!editing && (
            <div className="space-y-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-pink-soft)] p-3.5">
              <label className="flex items-center gap-2 text-xs font-bold text-[var(--color-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FF5097]"
                />
                Repetir nos próximos meses (despesa fixa / recorrente)
              </label>

              {isRecurring && (
                <Input
                  label="Quantidade de meses (1 a 36)"
                  type="text"
                  inputMode="numeric"
                  placeholder="12"
                  value={recurrenceMonths}
                  onChange={(e) => setRecurrenceMonths(e.target.value.replace(/\D/g, ""))}
                />
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : editing ? "Salvar" : "Registrar despesa"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir despesa"
        description={`Deseja excluir "${deleteTarget?.description}"?`}
        loading={saving}
      />
        </>
      )}
    </div>
  );
}
