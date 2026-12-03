import { useState } from "react";
import { Check, CheckSquare, Clock, X } from "lucide-react";
import { formatBRL } from "@shared/finance/currency";
import { formatDateBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import {
  type ApprovalRequestItem,
  useApprovalsQuery,
  useFamilyQuery,
  useInvalidateFinance,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

const OP_LABELS: Record<string, string> = {
  CREATE_INCOME: "Incluir receita",
  UPDATE_INCOME: "Editar receita",
  DELETE_INCOME: "Excluir receita",
  CREATE_CASH_EXPENSE: "Incluir despesa (Débito/Pix)",
  UPDATE_CASH_EXPENSE: "Editar despesa (Débito/Pix)",
  DELETE_CASH_EXPENSE: "Excluir despesa (Débito/Pix)",
  CREATE_CREDIT_PURCHASE: "Incluir compra no cartão",
  UPDATE_CREDIT_PURCHASE: "Editar compra no cartão",
  DELETE_CREDIT_PURCHASE: "Excluir compra no cartão",
};

const STATUS_BADGE: Record<
  ApprovalRequestItem["status"],
  { label: string; variant: "amber" | "lime" | "rose" | "slate" }
> = {
  PENDING: { label: "Pendente", variant: "amber" },
  APPROVED: { label: "Aprovada", variant: "lime" },
  REJECTED: { label: "Rejeitada", variant: "rose" },
  CANCELLED: { label: "Cancelada", variant: "slate" },
};

export function ApprovalsPage() {
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const { data: familyData } = useFamilyQuery();
  const isFamilyActive = familyData?.state === "ACTIVE";
  const { data, isLoading } = useApprovalsQuery(isFamilyActive);

  const [dirFilter, setDirFilter] = useState<"all" | "received" | "sent">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [approveTarget, setApproveTarget] = useState<ApprovalRequestItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ApprovalRequestItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [processing, setProcessing] = useState(false);

  if (!isFamilyActive) {
    return (
      <EmptyState
        icon={CheckSquare}
        title="Modo Família não está ativo"
        description="As solicitações de aprovação aparecem quando você forma uma família ativa."
      />
    );
  }

  const handleApprove = async () => {
    if (!approveTarget) return;
    setProcessing(true);
    try {
      await apiFetch(`/api/family/approval-requests/${approveTarget.id}/approve`, {
        method: "POST",
      });
      toast.success("Solicitação aprovada e aplicada ao seu painel pessoal!");
      setApproveTarget(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao aprovar solicitação.");
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setProcessing(true);
    try {
      await apiFetch(`/api/family/approval-requests/${rejectTarget.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ rejectionReason: rejectionReason.trim() || null }),
      });
      toast.success("Solicitação rejeitada sem alterações financeiras.");
      setRejectTarget(null);
      setRejectionReason("");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao rejeitar solicitação.");
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = async (id: string) => {
    setProcessing(true);
    try {
      await apiFetch(`/api/family/approval-requests/${id}/cancel`, { method: "POST" });
      toast.success("Solicitação cancelada.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao cancelar.");
    } finally {
      setProcessing(false);
    }
  };

  const items = (data?.items || []).filter((item) => {
    if (dirFilter !== "all" && item.direction !== dirFilter) return false;
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    return true;
  });

  const renderSummary = (item: ApprovalRequestItem) => {
    const d = item.proposedData;
    const desc = typeof d.description === "string" ? d.description : "";
    const cents =
      typeof d.amountCents === "number"
        ? d.amountCents
        : typeof d.totalAmountCents === "number"
          ? d.totalAmountCents
          : null;
    const inst = typeof d.installmentCount === "number" ? d.installmentCount : null;
    const parts = [
      desc ? `"${desc}"` : null,
      cents !== null ? formatBRL(cents) : null,
      inst && inst > 1 ? `${inst}x` : null,
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : `Registro ${item.financialRecordId || ""}`;
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl text-[var(--color-text)]">Solicitações</h2>
        <p className="text-xs text-[var(--color-text-muted)]">
          Aprove ou rejeite alterações propostas no seu painel pessoal e acompanhe suas
          solicitações enviadas.
        </p>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            value={dirFilter}
            onChange={(e) => setDirFilter(e.target.value as "all" | "received" | "sent")}
          >
            <option value="all">Recebidas e enviadas</option>
            <option value="received">Recebidas (para eu decidir)</option>
            <option value="sent">Enviadas por mim</option>
          </Select>

          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">Todos os status</option>
            <option value="PENDING">Pendentes</option>
            <option value="APPROVED">Aprovadas</option>
            <option value="REJECTED">Rejeitadas</option>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <div className="h-44 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="Nenhuma solicitação encontrada"
          description="Quando um membro solicitar inclusão, edição ou exclusão no painel pessoal do parceiro, ela aparecerá aqui."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const st = STATUS_BADGE[item.status];
            return (
              <Card key={item.id} className="space-y-3">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--color-text)]">
                        {OP_LABELS[item.operationType] || item.operationType}
                      </span>
                      <Badge variant={st.variant}>{st.label}</Badge>
                      <Badge variant="pink">
                        {item.direction === "received"
                          ? `De: ${item.requesterName}`
                          : `Para: ${item.targetName}`}
                      </Badge>
                    </div>
                    <p className="text-sm font-semibold text-[var(--color-text)]">
                      {renderSummary(item)}
                    </p>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Criada em {formatDateBR(item.createdAt.slice(0, 10))}
                      {item.rejectionReason ? ` · Motivo: ${item.rejectionReason}` : ""}
                    </p>
                  </div>

                  {item.status === "PENDING" && item.direction === "received" && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setApproveTarget(item)}
                        disabled={processing}
                      >
                        <Check className="h-4 w-4" />
                        APROVAR
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => setRejectTarget(item)}
                        disabled={processing}
                      >
                        <X className="h-4 w-4" />
                        REJEITAR
                      </Button>
                    </div>
                  )}

                  {item.status === "PENDING" && item.direction === "sent" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCancel(item.id)}
                      disabled={processing}
                    >
                      Cancelar solicitação
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Confirmação de aprovação */}
      <Dialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Confirmar aprovação"
        description="Revise os dados antes de aplicar a operação no seu painel pessoal."
      >
        {approveTarget && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--color-lime-soft)] p-3.5 text-xs space-y-1">
              <p className="font-bold text-[var(--color-text)]">
                Operação: {OP_LABELS[approveTarget.operationType] || approveTarget.operationType}
              </p>
              <p className="text-[var(--color-text)]">{renderSummary(approveTarget)}</p>
              <p className="text-[var(--color-text-muted)]">
                Solicitado por: {approveTarget.requesterName}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApproveTarget(null)}>
                Voltar
              </Button>
              <Button variant="secondary" onClick={handleApprove} disabled={processing}>
                {processing ? "Aplicando..." : "Confirmar e Aprovar"}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Modal de rejeição */}
      <Dialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Rejeitar solicitação"
        description="Nenhuma alteração será feita nos seus dados financeiros."
      >
        <form onSubmit={handleReject} className="space-y-4">
          <Input
            label="Motivo da rejeição (opcional)"
            placeholder="Ex: Valor diferente da nota fiscal"
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={processing}>
              {processing ? "Rejeitando..." : "Confirmar Rejeição"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
