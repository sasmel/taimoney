import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { signUp } from "@/lib/auth-client";

export function RegisterPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("A senha deve ter no mínimo 8 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas informadas não coincidem.");
      return;
    }

    setLoading(true);
    try {
      const res = await signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
      });
      if (res.error) {
        setError(res.error.message || "Não foi possível criar sua conta.");
      } else {
        toast.success("Conta criada com sucesso!");
        navigate("/");
      }
    } catch {
      setError("Erro ao criar conta. Tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-background)] px-4 py-10">
      <div className="mb-5 flex flex-col items-center text-center">
        <BrandLogo variant="full" className="h-26" />
        <p className="mt-1 text-xs font-semibold text-[var(--color-text-muted)]">
          Crie sua conta gratuita para começar
        </p>
      </div>

      <Card className="w-full max-w-md p-6">
        <h2 className="font-display text-2xl text-[var(--color-text)]">Criar conta</h2>
        <p className="mt-1 mb-5 text-xs text-[var(--color-text-muted)]">
          Suas categorias, fuso horário (America/Bahia) e responsáveis padrão serão configurados
          automaticamente.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Nome"
            type="text"
            autoComplete="name"
            placeholder="Seu nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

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
            autoComplete="new-password"
            placeholder="Mínimo de 8 caracteres"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Input
            label="Confirmar senha"
            type="password"
            autoComplete="new-password"
            placeholder="Repita a senha"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />

          {error && (
            <div className="rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--color-danger)]">
              {error}
            </div>
          )}

          <p className="text-[11px] text-[var(--color-text-muted)]">
            Ao criar sua conta, você concorda com a{" "}
            <Link
              to="/privacidade"
              className="font-bold text-[var(--color-primary-strong)] underline"
            >
              Política de Privacidade e LGPD
            </Link>
            .
          </p>

          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? "Criando conta..." : "Criar minha conta"}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="mt-5 border-t border-[var(--color-border)] pt-4 text-center text-xs text-[var(--color-text-muted)]">
          Já possui conta?{" "}
          <Link
            to="/login"
            className="font-bold text-[var(--color-primary-strong)] hover:underline"
          >
            Entrar
          </Link>
        </div>
      </Card>
    </div>
  );
}
