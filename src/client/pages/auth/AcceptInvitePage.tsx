import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Lock, Sparkles, Users } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";

interface AcceptInvitePageProps {
  mode: "platform" | "family";
}

export function AcceptInvitePage({ mode }: AcceptInvitePageProps) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const token = searchParams.get("token") || "";

  const [checking, setChecking] = useState(true);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [invitedEmail, setInvitedEmail] = useState("");
  const [invitedName, setInvitedName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [inviterName, setInviterName] = useState("");
  const [accountExists, setAccountExists] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sharingPref, setSharingPref] = useState<"FROM_ACTIVATION" | "SHARE_ALL">(
    "FROM_ACTIVATION",
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function validate() {
      if (!token) {
        setInviteError(
          "O cadastro público está desabilitado. Utilize um link de convite válido.",
        );
        setChecking(false);
        return;
      }

      setChecking(true);
      setInviteError(null);
      try {
        if (mode === "platform") {
          const data = await apiFetch<{
            valid: boolean;
            invitedName: string;
            invitedEmail: string;
          }>(`/api/invitations/validate?token=${encodeURIComponent(token)}`);
          if (!active) return;
          setInvitedName(data.invitedName);
          setName(data.invitedName);
          setInvitedEmail(data.invitedEmail);
          setEmail(data.invitedEmail);
        } else {
          const data = await apiFetch<{
            valid: boolean;
            familyName: string;
            inviterName: string;
            invitedEmail: string;
            accountExists: boolean;
          }>(`/api/family/invitations/validate?token=${encodeURIComponent(token)}`);
          if (!active) return;
          setFamilyName(data.familyName);
          setInviterName(data.inviterName);
          setInvitedEmail(data.invitedEmail);
          setEmail(data.invitedEmail);
          setAccountExists(data.accountExists);
        }
      } catch (err) {
        if (!active) return;
        setInviteError(
          err instanceof Error ? err.message : "Convite inválido, expirado ou já utilizado.",
        );
      } finally {
        if (active) setChecking(false);
      }
    }
    validate();
    return () => {
      active = false;
    };
  }, [mode, token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (mode === "platform" || !accountExists) {
      if (password.length < 8) {
        setSubmitError("A senha deve ter no mínimo 8 caracteres.");
        return;
      }
      if (password !== confirmPassword) {
        setSubmitError("As senhas informadas não coincidem.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "platform") {
        await apiFetch("/api/invitations/accept", {
          method: "POST",
          body: JSON.stringify({
            token,
            name: name.trim(),
            email: email.trim(),
            password,
          }),
        });
        toast.success("Convite aceito! Bem-vindo(a) ao Taimoney.");
        window.location.href = "/";
      } else {
        await apiFetch("/api/family/invitations/accept", {
          method: "POST",
          body: JSON.stringify({
            token,
            email: email.trim(),
            name: accountExists ? undefined : name.trim(),
            password: password || undefined,
            historicalSharingPreference: sharingPref,
          }),
        });
        toast.success("Você entrou na família! Modo Família ativado.");
        window.location.href = "/familia";
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Erro ao aceitar convite.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <div className="mb-5 flex flex-col items-center text-center">
        <BrandLogo variant="full" className="h-26" />
      </div>

      <Card className="w-full max-w-md p-6">
        {checking ? (
          <div className="py-8 text-center text-sm font-semibold text-[var(--color-text-muted)]">
            Validando convite...
          </div>
        ) : inviteError ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-pink-soft)] text-[var(--color-primary-strong)]">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="font-display text-2xl text-[var(--color-text)]">
              Acesso exclusivo por convite
            </h2>
            <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
              {inviteError}
            </p>
            <Button onClick={() => navigate("/login")} className="w-full">
              Ir para o login
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-5 space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-secondary)] px-3 py-0.5 text-xs font-bold text-[#352630]">
                {mode === "family" ? (
                  <>
                    <Users className="h-3.5 w-3.5" />
                    <span>Convite Familiar</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Convite Exclusivo</span>
                  </>
                )}
              </div>
              <h2 className="font-display text-2xl text-[var(--color-text)]">
                {mode === "family"
                  ? `Entrar em "${familyName}"`
                  : `Bem-vindo(a), ${invitedName}`}
              </h2>
              <p className="text-xs text-[var(--color-text-muted)]">
                {mode === "family"
                  ? `${inviterName} convidou você (${invitedEmail}) para o Modo Família.`
                  : `Defina sua senha para ativar a conta vinculada ao e-mail ${invitedEmail}.`}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="E-mail do convite"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              {(mode === "platform" || !accountExists) && (
                <Input
                  label="Seu nome"
                  type="text"
                  placeholder="Como prefere ser chamado(a)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              )}

              <Input
                label={accountExists && mode === "family" ? "Sua senha atual (ou deixe em branco se já logado)" : "Criar senha"}
                type="password"
                placeholder="Mínimo de 8 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={mode === "platform" || !accountExists}
              />

              {(mode === "platform" || !accountExists) && (
                <Input
                  label="Confirmar senha"
                  type="password"
                  placeholder="Repita a senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              )}

              {mode === "family" && (
                <Select
                  label="Compartilhamento do seu histórico pessoal anterior"
                  value={sharingPref}
                  onChange={(e) =>
                    setSharingPref(e.target.value as "FROM_ACTIVATION" | "SHARE_ALL")
                  }
                  hint="Você poderá alterar essa escolha depois na área Família."
                >
                  <option value="FROM_ACTIVATION">
                    Compartilhar somente a partir da ativação da família
                  </option>
                  <option value="SHARE_ALL">
                    Compartilhar também meu histórico pessoal anterior
                  </option>
                </Select>
              )}

              {submitError && (
                <div className="rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-danger)]">
                  {submitError}
                </div>
              )}

              <p className="text-[11px] text-[var(--color-text-muted)]">
                Ao continuar, você concorda com a{" "}
                <Link
                  to="/privacidade"
                  className="font-bold text-[var(--color-primary-strong)] underline"
                >
                  Política de Privacidade e LGPD
                </Link>
                .
              </p>

              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting
                  ? "Processando..."
                  : mode === "family"
                    ? "Aceitar e entrar na família"
                    : "Ativar minha conta"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
