import React, { useState } from "react";
import { CheckCircle2, HandCoins, Pencil, Plus, Trash2 } from "lucide-react";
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
  type PixLoanItem,
  useInvalidateFinance,
  usePixLoansQuery,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const STATUS_MAP: Record<
  PixLoanItem["status"],
  { label: string; variant: "amber" | "pink" | "lime" }
> = {
  pending: { label: "Pendente", variant: "amber" },
  partially_repaid: { label: "Parcialmente devolvido", variant: "pink" },
  repaid: { label: "Devolvido", variant: "lime" },
};

export function PixLoansPage() {
  const { month, timezone } = useMonth();
  const { panel } = usePanel();
  const isPartnerPanel = panel === "partner";
  const isSharedPanel = panel === "shared";
  const toast = useToast();
  const invalidate = useInvalidateFinance();

  const [scope, setScope] = useState<"all" | "month">("all");
  const [statusFilter, setStatusFilter] = useState("");

  const { data, isLoading } = usePixLoansQuery(
    scope === "month" ? month : undefined,
    statusFilter || undefined,
    panel,
  );

  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<PixLoanItem | null>(null);
  const [repayTarget, setRepayTarget] = useState<PixLoanItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PixLoanItem | null>(null);
  const [saving, setSaving] = useState(false);

  // Loan form
  const [personName, setPersonName] = useState("");
  const [amountCents, setAmountCents] = useState(0);
  const [transferDate, setTransferDate] = useState(() => getTodayInTimezone(timezone));
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");

  // Repayment form
  const [repayCents, setRepayCents] = useState(0);
  const [repayDate, setRepayDate] = useState(() => getTodayInTimezone(timezone));
  const [repayNotes, setRepayNotes] = useState("");

  const openCreate = () => {
    setEditingLoan(null);
    setPersonName("");
    setAmountCents(0);
    setTransferDate(getTodayInTimezone(timezone));
    setDescription("");
    setNotes("");
    setLoanModalOpen(true);
  };

  const openEdit = (loan: PixLoanItem) => {
    setEditingLoan(loan);
    setPersonName(loan.personName);
    setAmountCents(loan.amountCents);
    setTransferDate(loan.transferDate);
    setDescription(loan.description);
    setNotes(loan.notes || "");
    setLoanModalOpen(true);
  };

  const openRepay = (loan: PixLoanItem) => {
    setRepayTarget(loan);
    setRepayCents(loan.pendingCents);
    setRepayDate(getTodayInTimezone(timezone));
    setRepayNotes("");
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amountCents <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        personName,
        amountCents,
        transferDate,
        description,
        notes: notes || null,
      };
      if (editingLoan) {
        await apiFetch(`/api/pix-loans/${editingLoan.id}?panel=${panel}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("Empréstimo atualizado.");
      } else {
        await apiFetch(`/api/pix-loans?panel=${panel}`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("Pix emprestado registrado.");
      }
      invalidate();
      setLoanModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar empréstimo.");
    } finally {
      setSaving(false);
    }
  };

  const handleRepay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repayTarget) return;
    if (repayCents <= 0) {
      toast.error("Informe o valor devolvido.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/pix-loans/${repayTarget.id}/repayments?panel=${panel}`, {
        method: "POST",
        body: JSON.stringify({
          amountCents: repayCents,
          repaymentDate: repayDate,
          notes: repayNotes || null,
        }),
      });
      toast.success("Devolução registrada e saldo atualizado.");
      invalidate();
      setRepayTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao registrar devolução.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRepayment = async (loanId: string, repaymentId: string) => {
    setSaving(true);
    try {
      await apiFetch(`/api/pix-loans/${loanId}/repayments/${repaymentId}?panel=${panel}`, {
        method: "DELETE",
      });
      toast.success("Devolução removida.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao remover devolução.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLoan = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/pix-loans/${deleteTarget.id}?panel=${panel}`, { method: "DELETE" });
      toast.success("Registro excluído.");
      invalidate();
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir.");
    } finally {
      setSaving(false);
    }
  };

  const items = data?.items || [];
  const totalLent = items.reduce((s, i) => s + i.amountCents, 0);
  const totalRepaid = items.reduce((s, i) => s + i.repaidCents, 0);
  const totalPending = items.reduce((s, i) => s + i.pendingCents, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-xl text-[var(--color-text)]">Pix Emprestados</h2>
          <p className="text-xs text-[var(--color-text-muted)]">
            Controle valores emprestados via Pix e devoluções parciais ou totais sem confundir com
            receita do mês.
          </p>
        </div>

        {!isPartnerPanel && !isSharedPanel && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Novo empréstimo Pix
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Total emprestado</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(totalLent)}
          </p>
        </Card>
        <Card tone="lime" className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">Total devolvido</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-[var(--color-text)]">
            {formatBRL(totalRepaid)}
          </p>
        </Card>
        <Card tone="pink" className="p-4">
          <p className="text-xs font-bold text-[var(--color-text-muted)]">
            Saldo pendente a receber
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-[var(--color-primary-strong)]">
            {formatBRL(totalPending)}
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select value={scope} onChange={(e) => setScope(e.target.value as "all" | "month")}>
            <option value="all">Todos os períodos</option>
            <option value="month">Enviados em {formatMonthBR(month)}</option>
          </Select>

          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Todas as situações</option>
            <option value="pending">Pendente</option>
            <option value="partially_repaid">Parcialmente devolvido</option>
            <option value="repaid">Devolvido</option>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <div className="h-44 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Nenhum empréstimo Pix cadastrado"
          description="Registre valores emprestados para acompanhar facilmente quanto já foi devolvido."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Registrar empréstimo Pix
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((loan) => {
            const pct =
              loan.amountCents > 0
                ? Math.min(100, Math.round((loan.repaidCents / loan.amountCents) * 100))
                : 0;
            const st = STATUS_MAP[loan.status];

            return (
              <Card key={loan.id} className="space-y-3">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-[var(--color-text)]">
                        {loan.personName}
                      </span>
                      <Badge variant={st.variant}>{st.label}</Badge>
                    </div>
                    <p className="text-sm font-medium text-[var(--color-text)]">
                      {loan.description}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Transferido em {formatDateBR(loan.transferDate)}
                      {loan.notes ? ` · ${loan.notes}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {loan.pendingCents > 0 && (
                      <Button size="sm" variant="secondary" onClick={() => openRepay(loan)}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Registrar devolução
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => openEdit(loan)}
                      aria-label={`Editar empréstimo para ${loan.personName}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setDeleteTarget(loan)}
                      aria-label={`Excluir empréstimo para ${loan.personName}`}
                    >
                      <Trash2 className="h-4 w-4 text-[var(--color-danger)]" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-2 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-[var(--color-text-muted)]">Emprestado: </span>
                    <strong className="tabular-nums text-[var(--color-text)]">
                      {formatBRL(loan.amountCents)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[var(--color-text-muted)]">Devolvido: </span>
                    <strong className="tabular-nums text-[#4e610d] dark:text-[#e4f482]">
                      {formatBRL(loan.repaidCents)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[var(--color-text-muted)]">Pendente: </span>
                    <strong className="tabular-nums text-[var(--color-primary-strong)]">
                      {formatBRL(loan.pendingCents)}
                    </strong>
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--color-pink-soft)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-secondary)] border border-[#cfe35b] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {loan.repayments.length > 0 && (
                  <div className="border-t border-[var(--color-border)] pt-2.5">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--color-text-muted)]">
                      Devoluções registradas
                    </p>
                    <ul className="space-y-1">
                      {loan.repayments.map((rep) => (
                        <li
                          key={rep.id}
                          className="flex items-center justify-between text-xs text-[var(--color-text)]"
                        >
                          <span>
                            {formatDateBR(rep.repaymentDate)} —{" "}
                            <strong className="tabular-nums text-[#4e610d] dark:text-[#e4f482]">
                              {formatBRL(rep.amountCents)}
                            </strong>
                            {rep.notes ? ` (${rep.notes})` : ""}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteRepayment(loan.id, rep.id)}
                            className="font-bold text-[var(--color-danger)] hover:underline cursor-pointer"
                          >
                            Remover
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={loanModalOpen}
        onClose={() => setLoanModalOpen(false)}
        title={editingLoan ? "Editar empréstimo Pix" : "Novo empréstimo via Pix"}
        description="O valor reduzirá o saldo disponível apenas no mês da transferência."
      >
        <form onSubmit={handleSaveLoan} className="space-y-4">
          <Input
            label="Nome da pessoa"
            placeholder="Ex: Mozi, João, Maria"
            value={personName}
            onChange={(e) => setPersonName(e.target.value)}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Valor emprestado"
              valueCents={amountCents}
              onChangeCents={setAmountCents}
              required
            />
            <Input
              label="Data da transferência"
              type="date"
              value={transferDate}
              onChange={(e) => setTransferDate(e.target.value)}
              required
            />
          </div>
          <Input
            label="Motivo / descrição"
            placeholder="Ex: Ajuda com conta de luz"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
          <Input
            label="Observações (opcional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setLoanModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(repayTarget)}
        onClose={() => setRepayTarget(null)}
        title="Registrar devolução"
        description={
          repayTarget
            ? `Saldo pendente de ${repayTarget.personName}: ${formatBRL(repayTarget.pendingCents)}`
            : ""
        }
      >
        <form onSubmit={handleRepay} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <CurrencyInput
              label="Valor devolvido"
              valueCents={repayCents}
              onChangeCents={setRepayCents}
              required
            />
            <Input
              label="Data da devolução"
              type="date"
              value={repayDate}
              onChange={(e) => setRepayDate(e.target.value)}
              required
            />
          </div>
          <Input
            label="Observações (opcional)"
            placeholder="Ex: Primeira parte devolvida via Pix"
            value={repayNotes}
            onChange={(e) => setRepayNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRepayTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Confirmar devolução"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteLoan}
        title="Excluir empréstimo"
        description={`Deseja excluir o empréstimo para ${deleteTarget?.personName}?`}
        loading={saving}
      />
    </div>
  );
}
