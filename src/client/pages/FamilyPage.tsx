import React, { useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  HeartHandshake,
  LogOut,
  MailPlus,
  Send,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { formatDateBR } from "@shared/finance/dates";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { usePanel } from "@/contexts/PanelContext";
import { useFamilyQuery, useInvalidateFinance } from "@/hooks/useAppQueries";
import { apiFetch } from "@/lib/api";

export function FamilyPage() {
  const toast = useToast();
  const invalidate = useInvalidateFinance();
  const { setPanel } = usePanel();
  const { data, isLoading } = useFamilyQuery();

  const [familyName, setFamilyName] = useState("");
  const [invitedEmail, setInvitedEmail] = useState("");
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [acceptPref, setAcceptPref] = useState<"FROM_ACTIVATION" | "SHARE_ALL">(
    "FROM_ACTIVATION",
  );
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLastInviteUrl(null);
    try {
      const res = await apiFetch<{
        deliveryMode: "resend" | "manual_link";
        inviteUrl?: string;
      }>("/api/family/invitations", {
        method: "POST",
        body: JSON.stringify({
          familyName: familyName.trim() || undefined,
          invitedEmail: invitedEmail.trim(),
        }),
      });
      setInvitedEmail("");
      if (res.inviteUrl) {
        setLastInviteUrl(res.inviteUrl);
        toast.success("Convite familiar criado! Copie o link abaixo para enviar ao seu parceiro.");
      } else {
        toast.success("Convite familiar enviado por e-mail!");
      }
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar convite familiar.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/family/invitations/${id}/revoke`, { method: "POST" });
      toast.success("Convite revogado.");
      setLastInviteUrl(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao revogar convite.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptDirect = async (id: string) => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/family/invitations/${id}/accept-direct`, {
        method: "POST",
        body: JSON.stringify({ historicalSharingPreference: acceptPref }),
      });
      toast.success("Modo Família ativado!");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao aceitar convite.");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreferenceChange = async (pref: "SHARE_ALL" | "FROM_ACTIVATION") => {
    setSubmitting(true);
    try {
      await apiFetch("/api/family/sharing-preference", {
        method: "PATCH",
        body: JSON.stringify({ historicalSharingPreference: pref }),
      });
      toast.success("Preferência de privacidade do histórico atualizada.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar preferência.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveFamily = async () => {
    setSubmitting(true);
    try {
      await apiFetch("/api/family/leave", { method: "POST" });
      setPanel("me");
      setLeaveOpen(false);
      toast.success("Você saiu da família. Seus dados pessoais foram preservados.");
      invalidate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao sair da família.");
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading || !data) {
    return <div className="h-44 animate-pulse rounded-3xl bg-[var(--color-pink-soft)]" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl text-[var(--color-text)]">Modo Família</h2>
        <p className="text-xs text-[var(--color-text-muted)]">
          Compartilhe a organização financeira com seu parceiro mantendo painéis individuais,
          painel conjunto, aprovações e Recadinhos.
        </p>
      </div>

      {/* Convites recebidos pelo usuário autenticado */}
      {data.receivedInvites.length > 0 && (
        <Card tone="lime" className="space-y-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MailPlus className="h-4 w-4 text-[var(--color-primary-strong)]" />
              Convite familiar recebido!
            </CardTitle>
            <Badge variant="pink">Aguardando sua resposta</Badge>
          </CardHeader>

          {data.receivedInvites.map((inv) => (
            <div key={inv.id} className="space-y-3">
              <p className="text-sm font-bold text-[var(--color-text)]">
                <strong>{inv.inviterName}</strong> ({inv.inviterEmail}) convidou você para a família{" "}
                <strong>"{inv.familyName}"</strong>.
              </p>

              <Select
                label="O que deseja compartilhar do seu painel pessoal?"
                value={acceptPref}
                onChange={(e) =>
                  setAcceptPref(e.target.value as "FROM_ACTIVATION" | "SHARE_ALL")
                }
              >
                <option value="FROM_ACTIVATION">
                  Compartilhar somente movimentações a partir da ativação da família
                </option>
                <option value="SHARE_ALL">
                  Compartilhar também meu histórico financeiro anterior
                </option>
              </Select>

              <Button onClick={() => handleAcceptDirect(inv.id)} disabled={submitting}>
                <CheckCircle2 className="h-4 w-4" />
                Aceitar convite e ativar Modo Família
              </Button>
            </div>
          ))}
        </Card>
      )}

      {/* Estado ATIVO */}
      {data.state === "ACTIVE" && data.family && data.partner && data.myMember && (
        <div className="space-y-5">
          <Card tone="pink" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--color-secondary)] text-[#352630]">
                  <HeartHandshake className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-lg text-[var(--color-text)]">
                      {data.family.name}
                    </h3>
                    <Badge variant="lime">Família Ativa</Badge>
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)]">
                    Ativada em {data.family.activatedAt ? formatDateBR(data.family.activatedAt.slice(0, 10)) : "—"} ·
                    2 membros ativos
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    window.location.href = "/api/account/export";
                  }}
                >
                  <Download className="h-4 w-4" />
                  Exportar meus dados
                </Button>
                <Button size="sm" variant="danger" onClick={() => setLeaveOpen(true)}>
                  <LogOut className="h-4 w-4" />
                  Sair / Encerrar família
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
                <p className="text-[11px] font-bold uppercase text-[var(--color-text-muted)]">
                  Você
                </p>
                <p className="mt-1 text-sm font-extrabold text-[var(--color-text)]">
                  Membro ({data.myMember.role === "OWNER" ? "Criador" : "Parceiro"})
                </p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                  Histórico compartilhado:{" "}
                  <strong>
                    {data.myMember.historicalSharingPreference === "SHARE_ALL"
                      ? "Completo (inclui anteriores)"
                      : "Somente após ativação"}
                  </strong>
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
                <p className="text-[11px] font-bold uppercase text-[var(--color-text-muted)]">
                  Seu parceiro(a)
                </p>
                <p className="mt-1 text-sm font-extrabold text-[var(--color-text)]">
                  {data.partner.name}
                </p>
                <p className="text-xs text-[var(--color-text-muted)]">{data.partner.email}</p>
              </div>
            </div>
          </Card>

          <Card className="space-y-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--color-primary)]" />
                Sua privacidade de histórico anterior
              </CardTitle>
            </CardHeader>
            <p className="text-xs text-[var(--color-text-muted)]">
              Escolha se {data.partner.name} pode consultar também seus registros pessoais criados
              antes da ativação da família.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={
                  data.myMember.historicalSharingPreference === "FROM_ACTIVATION"
                    ? "primary"
                    : "outline"
                }
                disabled={submitting}
                onClick={() => handlePreferenceChange("FROM_ACTIVATION")}
              >
                Somente após ativação
              </Button>
              <Button
                size="sm"
                variant={
                  data.myMember.historicalSharingPreference === "SHARE_ALL"
                    ? "secondary"
                    : "outline"
                }
                disabled={submitting}
                onClick={() => handlePreferenceChange("SHARE_ALL")}
              >
                Compartilhar todo o histórico
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Estado NONE ou PENDING (criar / convidar parceiro) */}
      {data.state !== "ACTIVE" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="space-y-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--color-primary)]" />
                {data.state === "PENDING"
                  ? "Família aguardando aceite"
                  : "Criar família e convidar parceiro"}
              </CardTitle>
              {data.state === "PENDING" && <Badge variant="amber">Pendente</Badge>}
            </CardHeader>

            <form onSubmit={handleSendInvite} className="space-y-4">
              {data.state === "NONE" && (
                <Input
                  label="Nome da família (opcional)"
                  placeholder="Ex: Família Silva, Casa Nossa"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                />
              )}

              <Input
                label="E-mail do parceiro(a)"
                type="email"
                placeholder="parceiro@exemplo.com"
                value={invitedEmail}
                onChange={(e) => setInvitedEmail(e.target.value)}
                hint="Se a pessoa ainda não tiver conta no Taimoney, o convite autoriza a criação da conta para entrar na sua família."
                required
              />

              <Button type="submit" disabled={submitting} className="w-full">
                <Send className="h-4 w-4" />
                {submitting ? "Enviando convite..." : "Enviar convite familiar"}
              </Button>
            </form>

            {lastInviteUrl && (
              <div className="rounded-2xl border border-[#cfe35b] bg-[var(--color-lime-soft)] p-3.5 text-xs space-y-2">
                <p className="font-bold text-[var(--color-text)]">
                  Link do convite gerado (envie para o seu parceiro):
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={lastInviteUrl}
                    className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px]"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(lastInviteUrl);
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

          <Card className="space-y-3">
            <CardHeader>
              <CardTitle>Convites enviados</CardTitle>
            </CardHeader>
            {data.sentInvitations.length === 0 ? (
              <p className="text-xs text-[var(--color-text-muted)]">
                Nenhum convite familiar pendente enviado ainda.
              </p>
            ) : (
              <div className="divide-y divide-[var(--color-border)]">
                {data.sentInvitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[var(--color-text)]">{inv.invitedEmail}</p>
                      <p className="text-[var(--color-text-muted)]">
                        Status: <strong>{inv.status}</strong> · Expira em{" "}
                        {formatDateBR(inv.expiresAt.slice(0, 10))}
                      </p>
                    </div>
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
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onConfirm={handleLeaveFamily}
        title="Sair e encerrar família"
        description="O vínculo familiar será encerrado imediatamente, solicitações pendentes serão canceladas e o chat ficará inacessível. Seus dados pessoais serão preservados."
        confirmLabel="Confirmar saída"
        loading={submitting}
      />
    </div>
  );
}
