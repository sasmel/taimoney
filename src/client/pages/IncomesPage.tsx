import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Receipt, Repeat, Trash2, TrendingUp } from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR, formatMonthBR, getTodayInTimezone } from "@shared/finance/dates";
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
  type IncomeItem,
  useIncomesQuery,
  useInvalidateFinance,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";
import { BillingsPage } from "./BillingsPage";

export function IncomesPage() {
  const [activeTab, setActiveTab] = useState<"incomes" | "billings">("incomes");
  const { month, timezone } = useMonth();
  const { panel } = usePanel();
  const isPartnerPanel = panel === "partner";
  const isSharedPanel = panel === "shared";
  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateFinance();
  const [viewMode, setViewMode] = useState<"month" | "all">("month");
  const { data, isLoading } = useIncomesQuery(viewMode === "month" ? month : undefined, panel);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<IncomeItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IncomeItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [description, setDescription] = useState("");
  const [amountCents, setAmountCents] = useState(0);
  const [receivedDate, setReceivedDate] = useState(() => getTodayInTimezone(timezone));
  const [referenceMonth, setReferenceMonth] = useState(month);
  const [incomeType, setIncomeType] = useState<"regular" | "vr">("regular");
  const [notes, setNotes] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceMonths, setRecurrenceMonths] = useState("12");

  const openCreate = () => {
    setEditing(null);
    setDescription("");
    setAmountCents(0);
    setReceivedDate(getTodayInTimezone(timezone));
    setReferenceMonth(month);
    setIncomeType("regular");
    setNotes("");
    setIsRecurring(false);
    setRecurrenceMonths("12");
    setModalOpen(true);
  };

  const openEdit = (item: IncomeItem) => {
    setEditing(item);
    setDescription(item.description);
    setAmountCents(item.amountCents);
    setReceivedDate(item.receivedDate);
    setReferenceMonth(item.referenceMonth);
    setIncomeType(item.incomeType || "regular");
    setNotes(item.notes || "");
    setIsRecurring(false);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amountCents <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    const parsedRecurrenceMonths = Number(recurrenceMonths);
    if (!editing && isRecurring && (!recurrenceMonths || parsedRecurrenceMonths < 2 || parsedRecurrenceMonths > 36)) {
      toast.error("Informe a quantidade de meses entre 2 e 36.");
      return;
    }
    setSaving(true);
    try {
      if (isPartnerPanel) {
        await apiFetch("/api/family/approval-requests", {
          method: "POST",
          body: JSON.stringify({
            operationType: editing ? "UPDATE_INCOME" : "CREATE_INCOME",
            financialRecordId: editing ? editing.id : null,
            proposedData: editing
              ? {
                  description,
                  amountCents,
                  receivedDate,
                  referenceMonth,
                  incomeType,
                  notes: notes || null,
                }
              : {
                  description,
                  amountCents,
                  receivedDate,
                  referenceMonth,
                  incomeType,
                  notes: notes || null,
                  isRecurring,
                  recurrenceMonths: isRecurring ? parsedRecurrenceMonths : 1,
                },
          }),
        });
        toast.success("Solicitação enviada para aprovação do parceiro!");
      } else if (editing) {
        const res = await apiFetch<{ item: IncomeItem }>(`/api/incomes/${editing.id}?panel=${panel}`, {
          method: "PUT",
          body: JSON.stringify({
            description,
            amountCents,
            receivedDate,
            referenceMonth,
            incomeType,
            notes: notes || null,
          }),
        });
        qc.setQueriesData<{ items: IncomeItem[] }>({ queryKey: ["incomes"] }, (prev) =>
          prev
            ? { ...prev, items: prev.items.map((it) => (it.id === res.item.id ? res.item : it)) }
            : prev,
        );
        toast.success("Receita atualizada.");
      } else {
        const res = await apiFetch<{ item: IncomeItem; items: IncomeItem[] }>(
          `/api/incomes?panel=${panel}`,
          {
            method: "POST",
            body: JSON.stringify({
              description,
              amountCents,
              receivedDate,
              referenceMonth,
              incomeType,
              notes: notes || null,
              isRecurring,
              recurrenceMonths: isRecurring ? parsedRecurrenceMonths : 1,
            }),
          },
        );
        const createdList = res.items || [res.item];
        for (const [qKey] of qc.getQueriesData<{ items: IncomeItem[] }>({ queryKey: ["incomes"] })) {
          const queryMonth = qKey[1] as string | undefined;
          const matching =
            queryMonth && queryMonth !== "all"
              ? createdList.filter((it) => it.referenceMonth === queryMonth)
              : createdList;
          if (matching.length === 0) continue;
          qc.setQueryData<{ items: IncomeItem[] }>(qKey, (prev) =>
            prev ? { ...prev, items: [...matching, ...prev.items] } : prev,
          );
        }
        toast.success(
          isRecurring
            ? `Receita recorrente cadastrada para ${parsedRecurrenceMonths} meses.`
            : "Receita cadastrada.",
        );
      }
      setModalOpen(false);
      invalidate(["incomes", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar receita.");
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
            operationType: "DELETE_INCOME",
            financialRecordId: removedId,
            proposedData: {
              description: deleteTarget.description,
              amountCents: deleteTarget.amountCents,
            },
          }),
        });
        toast.success("Solicitação de exclusão enviada para aprovação!");
      } else {
        await apiFetch(`/api/incomes/${removedId}?panel=${panel}`, { method: "DELETE" });
        qc.setQueriesData<{ items: IncomeItem[] }>({ queryKey: ["incomes"] }, (prev) =>
          prev ? { ...prev, items: prev.items.filter((it) => it.id !== removedId) } : prev,
        );
        toast.success("Receita excluída.");
      }
      setDeleteTarget(null);
      invalidate(["incomes", "dashboard"]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir receita.");
    } finally {
      setSaving(false);
    }
  };

  const items = data?.items || [];
  const totalCents = items.reduce((s, i) => s + i.amountCents, 0);

  return (
    <div className="space-y-5">
      <div className="no-print flex items-center gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("incomes")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
            activeTab === "incomes"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          <TrendingUp className="h-3.5 w-3.5" />
          Receitas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("billings")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
            activeTab === "billings"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)] shadow-xs"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          <Receipt className="h-3.5 w-3.5" />
          Cobranças
        </button>
      </div>

      {activeTab === "billings" ? (
        <BillingsPage />
      ) : (
        <>
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">Receitas</h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Cadastre salários, rendas extras e receitas recorrentes por mês de referência.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`rounded-xl px-3 py-1.5 font-bold cursor-pointer transition-colors ${
                viewMode === "month"
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)]"
                  : "text-[var(--color-text-muted)]"
              }`}
            >
              {formatMonthBR(month)}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={`rounded-xl px-3 py-1.5 font-bold cursor-pointer transition-colors ${
                viewMode === "all"
                  ? "bg-[var(--color-primary)] text-[var(--color-primary-ink)]"
                  : "text-[var(--color-text-muted)]"
              }`}
            >
              Histórico completo
            </button>
          </div>
          {!isSharedPanel && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              {isPartnerPanel ? "Solicitar receita" : "Nova receita"}
            </Button>
          )}
        </div>
      </div>

      <Card tone="lime" className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-[#4e610d] dark:text-[#e4f482]">
            {viewMode === "month" ? `Receitas da conta em ${formatMonthBR(month)}` : "Receitas da conta no histórico"}
          </p>
          <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(items.filter((i) => i.incomeType !== "vr").reduce((s, i) => s + i.amountCents, 0))}
          </p>
          {items.some((i) => i.incomeType === "vr") && (
            <p className="mt-1 text-xs font-bold text-[var(--color-primary-strong)] tabular-nums">
              Créditos de VR (à parte):{" "}
              {formatBRL(items.filter((i) => i.incomeType === "vr").reduce((s, i) => s + i.amountCents, 0))}
            </p>
          )}
        </div>
        <Badge variant="lime">{items.length} lançamento(s)</Badge>
      </Card>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="Nenhuma receita registrada"
          description="Adicione seu salário ou entradas financeiras para calcular o saldo projetado do mês."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Cadastrar primeira receita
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
                    {item.incomeType === "vr" && <Badge variant="navy">Somente VR</Badge>}
                    {item.isRecurring && (
                      <Badge variant="pink">
                        <Repeat className="h-3 w-3" />
                        Recorrente
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Recebimento: {formatDateBR(item.receivedDate)} · Referência:{" "}
                    {formatMonthBR(item.referenceMonth)}
                  </p>
                  {item.notes && (
                    <p className="text-xs text-[var(--color-text-muted)]">{item.notes}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="text-base font-extrabold tabular-nums text-[#4e610d] dark:text-[#e4f482]">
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
        title={editing ? "Editar receita" : "Nova receita"}
        description="Você pode ajustar valores de meses específicos individualmente depois."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <Select
            label="Tipo de receita"
            value={incomeType}
            onChange={(e) => setIncomeType(e.target.value as "regular" | "vr")}
          >
            <option value="regular">Conta corrente (Salário / Renda)</option>
            <option value="vr">Somente VR (Crédito pré-pago à parte)</option>
          </Select>

          <Input
            label="Descrição"
            placeholder={incomeType === "vr" ? "Ex: Recarga VR Alelo, Vale-Alimentação" : "Ex: Salário, Freelance, Dividendos"}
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
              label="Data de recebimento"
              type="date"
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              required
            />
          </div>

          <Input
            label="Mês de referência"
            type="month"
            value={referenceMonth}
            onChange={(e) => setReferenceMonth(e.target.value)}
            required
          />

          {!editing && (
            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-pink-soft)]/50 p-3.5 space-y-3">
              <label className="flex items-center gap-2 text-xs font-bold text-[var(--color-text)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FF5097]"
                />
                Repetir mensalmente (receita recorrente)
              </label>
              {isRecurring && (
                <Input
                  label="Quantidade de meses a gerar"
                  type="text"
                  inputMode="numeric"
                  placeholder="12"
                  value={recurrenceMonths}
                  onChange={(e) => setRecurrenceMonths(e.target.value.replace(/\D/g, ""))}
                  hint="Entre 2 e 36 meses. Cada mês gerado poderá ser editado separadamente."
                />
              )}
            </div>
          )}

          <Input
            label="Observações (opcional)"
            placeholder="Anotações adicionais"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : editing ? "Salvar alterações" : "Cadastrar"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Excluir receita"
        description={`Deseja excluir "${deleteTarget?.description}"?`}
        loading={saving}
      />
        </>
      )}
    </div>
  );
}
