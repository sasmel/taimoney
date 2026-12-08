import React, { useState } from "react";
import { Copy, RefreshCw, ShieldAlert, UserCheck, UserPlus, UserX, XCircle } from "lucide-react";
import { formatDateBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  useAdminInvitationsQuery,
  useAdminUsersQuery,
  useInvalidateFinance,
  useSettingsQuery,
} from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

export function AdminPage() {
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const { data: settingsData } = useSettingsQuery();
  const isAdmin = settingsData?.user?.platformRole === "ADMIN";

  const { data: invitesData } = useAdminInvitationsQuery(isAdmin);
  const { data: usersData } = useAdminUsersQuery(isAdmin);

  const [invitedName, setInvitedName] = useState("");
  const [invitedEmail, setInvitedEmail] = useState("");
  const [expiresInHours, setExpiresInHours] = useState("72");
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isAdmin) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Acesso restrito"
        description="Esta área é exclusiva para administradores da plataforma."
      />
    );
  }

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedHours = Number(expiresInHours);
    if (!expiresInHours || !Number.isInteger(parsedHours) || parsedHours < 1 || parsedHours > 720) {
      toast.error("Informe uma validade entre 1 e 720 horas.");
      return;
    }
    setSubmitting(true);
    setGeneratedLink(null);
    try {
      const res = await apiFetch<{
        deliveryMode: "resend" | "manual_link";
        inviteUrl?: string;
      }>("/api/admin/invitations", {
        method: "POST",
        body: JSON.stringify({
          invitedName: invitedName.trim(),
          invitedEmail: invitedEmail.trim(),
          expiresInHours: parsedHours,
        }),
      });
      setInvitedName("");
      setInvitedEmail("");
      if (res.inviteUrl) {
        setGeneratedLink(res.inviteUrl);
        toast.success("Convite criado! Copie o link para enviar ao convidado.");
      } else {
        toast.success("Convite enviado por e-mail!");
      }
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar convite.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/invitations/${id}/revoke`, { method: "POST" });
      toast.success("Convite revogado.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao revogar.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async (id: string) => {
    setSubmitting(true);
    setGeneratedLink(null);
    try {
      const res = await apiFetch<{ inviteUrl?: string; deliveryMode: string }>(
        `/api/admin/invitations/${id}/resend`,
        { method: "POST" },
      );
      if (res.inviteUrl) {
        setGeneratedLink(res.inviteUrl);
        toast.success("Novo link de convite gerado!");
      } else {
        toast.success("Convite reenviado por e-mail!");
      }
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao reenviar convite.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleUser = async (userId: string, isDisabled: boolean) => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isDisabled }),
      });
      toast.success(isDisabled ? "Conta desativada." : "Conta reativada.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar status da conta.");
    } finally {
      setSubmitting(false);
    }
  };

  const invites = invitesData?.items || [];
  const users = usersData?.items || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl text-[var(--color-text)]">
          Administração da Plataforma
        </h2>
        <p className="text-xs text-[var(--color-text-muted)]">
          Gerencie convites de acesso ao Taimoney e contas cadastradas. Dados financeiros e
          mensagens dos usuários permanecem privados.
        </p>
      </div>

      {/* Formulário de novo convite administrativo */}
      <Card className="space-y-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[var(--color-primary)]" />
            Convidar usuário para o Taimoney
          </CardTitle>
        </CardHeader>

        <form onSubmit={handleCreateInvite} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Input
            label="Nome do convidado"
            placeholder="Ex: Ana Paula"
            value={invitedName}
            onChange={(e) => setInvitedName(e.target.value)}
            required
          />
          <Input
            label="E-mail"
            type="email"
            placeholder="ana@exemplo.com"
            value={invitedEmail}
            onChange={(e) => setInvitedEmail(e.target.value)}
            required
          />
          <Input
            label="Validade (horas)"
            type="text"
            inputMode="numeric"
            placeholder="72"
            value={expiresInHours}
            onChange={(e) => setExpiresInHours(e.target.value.replace(/\D/g, ""))}
            required
          />
          <Button type="submit" disabled={submitting}>
            Enviar convite
          </Button>
        </form>

        {generatedLink && (
          <div className="rounded-2xl border border-[#cfe35b] bg-[var(--color-lime-soft)] p-3.5 text-xs space-y-2">
            <p className="font-bold text-[var(--color-text)]">
              Link de convite de uso único (copie e envie ao destinatário):
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={generatedLink}
                className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px]"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigator.clipboard?.writeText(generatedLink);
                  toast.success("Link copiado!");
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Lista de convites */}
      <Card className="space-y-3">
        <CardHeader>
          <CardTitle>Convites administrativos ({invites.length})</CardTitle>
        </CardHeader>
        {invites.length === 0 ? (
          <p className="text-xs text-[var(--color-text-muted)]">Nenhum convite enviado ainda.</p>
        ) : (
          <div className="divide-y divide-[var(--color-border)]">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col justify-between gap-2 py-3 text-xs sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--color-text)]">{inv.invitedName}</span>
                    <span className="text-[var(--color-text-muted)]">({inv.invitedEmail})</span>
                    <Badge
                      variant={
                        inv.status === "ACCEPTED"
                          ? "lime"
                          : inv.status === "PENDING"
                            ? "amber"
                            : "rose"
                      }
                    >
                      {inv.status}
                    </Badge>
                  </div>
                  <p className="text-[var(--color-text-muted)]">
                    Criado em {formatDateBR(inv.createdAt.slice(0, 10))} · Validade:{" "}
                    {formatDateBR(inv.expiresAt.slice(0, 10))}
                  </p>
                </div>

                <div className="flex gap-2">
                  {inv.status !== "ACCEPTED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleResend(inv.id)}
                      disabled={submitting}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reenviar
                    </Button>
                  )}
                  {inv.status === "PENDING" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleRevoke(inv.id)}
                      disabled={submitting}
                    >
                      <XCircle className="h-3.5 w-3.5 text-[var(--color-danger)]" />
                      Revogar
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Usuários cadastrados */}
      <Card className="space-y-3">
        <CardHeader>
          <CardTitle>Contas cadastradas ({users.length})</CardTitle>
        </CardHeader>
        <div className="divide-y divide-[var(--color-border)]">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex flex-col justify-between gap-2 py-3 text-xs sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[var(--color-text)]">{u.name}</span>
                  <span className="text-[var(--color-text-muted)]">{u.email}</span>
                  <Badge variant={u.platformRole === "ADMIN" ? "pink" : "slate"}>
                    {u.platformRole}
                  </Badge>
                  {u.isDisabled && <Badge variant="rose">Desativada</Badge>}
                </div>
              </div>

              {u.id !== settingsData?.user?.id && (
                <Button
                  size="sm"
                  variant={u.isDisabled ? "secondary" : "outline"}
                  onClick={() => handleToggleUser(u.id, !u.isDisabled)}
                  disabled={submitting}
                >
                  {u.isDisabled ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5" />
                      Reativar conta
                    </>
                  ) : (
                    <>
                      <UserX className="h-3.5 w-3.5 text-[var(--color-danger)]" />
                      Desativar conta
                    </>
                  )}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
