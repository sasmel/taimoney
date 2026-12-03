import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, MailCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { authClient } from "@/lib/auth-client";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const redirectTo = `${window.location.origin}/redefinir-senha`;
      const res = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo,
      });
      if (res.error) {
        setError(res.error.message || "Não foi possível enviar a solicitação.");
      } else {
        setSent(true);
      }
    } catch {
      setError("Erro ao solicitar recuperação de senha.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <div className="mb-4">
        <BrandLogo variant="compact" className="h-12" />
      </div>

      <Card className="w-full max-w-md p-6">
        <Link
          to="/login"
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para o login
        </Link>

        {sent ? (
          <div className="space-y-3 py-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-secondary)] text-[#352630]">
              <MailCheck className="h-5 w-5" />
            </div>
            <h2 className="font-display text-2xl text-[var(--color-text)]">
              Solicitação enviada
            </h2>
            <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">
              Se houver uma conta associada ao e-mail <strong>{email}</strong>, você receberá as
              instruções para redefinir sua senha. Em ambiente local de desenvolvimento sem servidor
              de e-mail, verifique os logs do Worker.
            </p>
          </div>
        ) : (
          <>
            <h2 className="font-display text-2xl text-[var(--color-text)]">Recuperar senha</h2>
            <p className="mt-1 mb-5 text-xs text-[var(--color-text-muted)]">
              Informe seu e-mail cadastrado para receber o link de redefinição de senha.
            </p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="E-mail"
                type="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {error && (
                <div className="rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-danger)]">
                  {error}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Enviando..." : "Enviar instruções"}
              </Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
