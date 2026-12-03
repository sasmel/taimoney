import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Lock, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { signIn } from "@/lib/auth-client";

export function LoginPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await signIn.email({
        email: email.trim(),
        password,
      });
      if (res.error) {
        setError(res.error.message || "E-mail ou senha inválidos.");
      } else {
        toast.success("Bem-vindo(a) de volta ao Taimoney.");
        navigate("/");
      }
    } catch {
      setError("Não foi possível entrar. Verifique sua conexão e tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <div className="mb-5 flex flex-col items-center text-center">
        <BrandLogo variant="full" className="h-28" />
        <p className="mt-1 text-xs font-semibold text-[var(--color-text-muted)]">
          Suas finanças organizadas de um jeito leve e divertido
        </p>
      </div>

      <Card className="w-full max-w-md p-6">
        <div className="mb-5">
          <h2 className="font-display text-2xl text-[var(--color-text)]">Entrar na conta</h2>
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            Acompanhe receitas, débito, Pix, faturas de cartão e valores emprestados.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="E-mail"
            type="email"
            autoComplete="email"
            placeholder="voce@exemplo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="Senha"
            type="password"
            autoComplete="current-password"
            placeholder="Sua senha"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && (
            <div className="rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-danger)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between text-xs">
            <Link
              to="/recuperar-senha"
              className="font-bold text-[var(--color-primary-strong)] hover:underline"
            >
              Esqueci minha senha
            </Link>
            <Link
              to="/privacidade"
              className="font-semibold text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            >
              Privacidade e LGPD
            </Link>
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? "Entrando..." : "Entrar"}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-2 rounded-2xl bg-[var(--color-pink-soft)] px-3 py-2.5 text-center text-xs font-semibold text-[var(--color-text-muted)]">
          <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary-strong)]" />
          <span>O acesso ao Taimoney é exclusivo por convite.</span>
        </div>
      </Card>

      <p className="mt-6 flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-muted)]">
        <ShieldCheck className="h-4 w-4 text-[var(--color-primary)]" />
        Seus dados financeiros ficam isolados e protegidos por usuário.
      </p>
    </div>
  );
}
