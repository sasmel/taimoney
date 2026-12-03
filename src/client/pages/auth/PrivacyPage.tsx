import { Link } from "react-router-dom";
import { ArrowLeft, Shield } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Card } from "@/components/ui/Card";

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-[var(--color-background)] px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-primary-strong)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Taimoney
          </Link>
          <BrandLogo variant="compact" className="h-9" />
        </div>

        <Card className="space-y-4 p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--color-pink-soft)] text-[var(--color-primary-strong)]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl text-[var(--color-text)]">
                Política de Privacidade e LGPD — Taimoney
              </h1>
              <p className="text-xs text-[var(--color-text-muted)]">
                Transparência sobre coleta, uso, proteção e exclusão de dados
              </p>
            </div>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-[var(--color-text)]">
            <h2 className="font-display text-base">1. Dados coletados e finalidade</h2>
            <p className="text-[var(--color-text-muted)]">
              O Taimoney armazena apenas os dados cadastrais mínimos necessários para autenticação
              (nome, e-mail e hash criptográfico da senha) e os lançamentos financeiros inseridos
              por você (receitas, despesas em débito/Pix, cartões cadastrados sem número completo ou
              CVV, compras, faturas e empréstimos via Pix).
            </p>

            <h2 className="pt-2 font-display text-base">2. Segurança e isolamento</h2>
            <p className="text-[var(--color-text-muted)]">
              Nunca armazenamos número completo de cartão, código de segurança (CVV) ou senhas
              bancárias. Todas as consultas no servidor exigem sessão autenticada e validam o
              isolamento por usuário, garantindo que seus dados financeiros não sejam acessados por
              outras contas.
            </p>

            <h2 className="pt-2 font-display text-base">3. Seus direitos (LGPD)</h2>
            <p className="text-[var(--color-text-muted)]">
              Em <strong>Configurações &gt; Privacidade e Dados (LGPD)</strong>, você pode:
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[var(--color-text-muted)]">
              <li>Exportar integralmente seus dados em formato JSON ou CSV;</li>
              <li>Corrigir ou excluir lançamentos individuais a qualquer momento;</li>
              <li>Excluir permanentemente sua conta e todos os dados vinculados.</li>
            </ul>

            <h2 className="pt-2 font-display text-base">4. Uso de armazenamento local e PWA</h2>
            <p className="text-[var(--color-text-muted)]">
              O Taimoney utiliza cookies HttpOnly para manutenção de sessão autenticada e
              armazenamento local apenas para preferências visuais (como tema claro/escuro).
              Respostas privadas da API não são armazenadas no cache público do Service Worker.
            </p>
          </section>
        </Card>
      </div>
    </div>
  );
}
