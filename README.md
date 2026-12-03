# Taimoney — Controle Financeiro Pessoal (PWA Full-Stack)

Aplicativo web e Progressive Web App (PWA) para controle financeiro pessoal em português brasileiro (`pt-BR`, `BRL`, `DD/MM/AAAA`, fuso padrão `America/Bahia`), construído com React, TypeScript, Tailwind CSS, Hono, Better Auth, Drizzle ORM e Cloudflare Workers + D1.

---

## Funcionalidades Implementadas

- **Acesso Exclusivo por Convite e Segurança (Better Auth):** Cadastro público bloqueado no Better Auth (`/api/auth/sign-up/*`). Novos usuários entram apenas por convite administrativo (`/convite`) ou convite familiar (`/convite-familia`), com tokens criptográficos de uso único (apenas hash SHA-256 armazenado em banco), validação estrita de e-mail, expiração configurável (padrão 72h), revogação, rate limiting, login/logout, recuperação de senha, exportação LGPD (JSON) e exclusão definitiva de conta.
- **Administração da Plataforma (`/admin`):** Administradores (`platformRole = ADMIN`) podem gerar/revogar/reenviar convites administrativos, listar contas de usuários e ativar/desativar contas (revogando sessões imediatas), sem acesso a dados financeiros ou mensagens privadas dos usuários.
- **Modo Família (`Modo Família`) e 3 Painéis (`me`, `shared`, `partner`):** Suporte a grupo familiar com dois membros ativos (`OWNER` + `MEMBER`), consentimento individual de compartilhamento de histórico anterior (`FROM_ACTIVATION` ou `SHARE_ALL`) e alternância entre os painéis **Minhas Finanças**, **Casa / Compartilhado** e **Parceiro(a)**.
- **Solicitações de Aprovação (`/solicitacoes`):** Alterações propostas por um parceiro no painel do outro (`CREATE`, `UPDATE`, `DELETE` de receitas, débito/Pix e compras parceladas) passam por fila de aprovação atômica com verificação de conflito (`originalUpdatedAt`).
- **Notificações (`/notificacoes`) e Chat Familiar (`Recadinhos` - `/recadinhos`):** Notificações isoladas por usuário e chat privado exclusivo para membros de uma família ativa (com atualização automática via polling e contagem de não lidas).
- **Dashboard Mensal:** Navegação entre meses (`< Anterior | Mês Atual | Próximo >`), saldo disponível projetado, receitas, débito, Pix, cartão com vencimento no mês, Pix emprestados, próximo vencimento de fatura, total comprometido em parcelas futuras e resumo do cartão por responsável.
- **Receitas:** Lançamento único ou recorrente (vários meses com edição independente por mês) e histórico completo.
- **Despesas no Débito e Pix:** Contabilização imediata no mês da compra, filtros por método, categoria e busca textual.
- **Cartões de Crédito e Compras Parceladas:** Cadastro de múltiplos cartões (sem armazenar número completo ou CVV), separação por responsável (`Meus gastos`, `Gastos de Mosa`, `Outras pessoas`), prévia de faturas em tempo real, divisão em centavos inteiros com ajuste residual na última parcela e recálculo automático ao editar dias de fechamento/vencimento.
- **Faturas do Cartão:** Consulta por ciclo/cartão, composição por grupo de responsável, comparação com o total informado pelo banco (com destaque de divergência), ajustes manuais (encargos/estornos), ajuste excepcional de ciclo por parcela e marcação de pagamento sem duplicar despesa no saldo.
- **Pix Emprestados:** Controle de valores emprestados, devoluções parciais/totais, cálculo automático de saldo pendente e status (`Pendente`, `Parcialmente devolvido`, `Devolvido`).
- **Relatórios e Exportação:** Gráficos interativos (Recharts), histórico multi-mês, despesas por categoria, cartão por responsável, parcelas futuras, exportação CSV e impressão/PDF (`window.print()`).
- **PWA Instalável:** Manifest em português, ícones dedicados, Service Worker via `vite-plugin-pwa` (apenas recursos estáticos cacheados; respostas privadas de `/api/*` configuradas como `NetworkOnly`) e prompt controlado de atualização.

---

## Arquitetura

```text
Frontend React + Vite + PWA (dist/client)
        │
        ▼  (/api/*)
Cloudflare Worker + Hono + Better Auth + Drizzle ORM (src/worker/)
        │
        ▼
Cloudflare D1 / SQLite (migrations/)
```

Regras de negócio puras e schemas Zod residem em `src/shared/` e são compartilhados entre backend e frontend. Consulte a documentação técnica detalhada em [docs/REGRAS_FINANCEIRAS.md](./docs/REGRAS_FINANCEIRAS.md).

---

## Pré-requisitos

- Node.js `>= 20.19` (testado com `v20.20.2`)
- npm `>= 10`
- Conta Cloudflare + `wrangler` (para deploy em produção)

---

## Executando Localmente

### 1. Instalar dependências

```bash
npm install --omit=peer --ignore-scripts
npm rebuild better-sqlite3 esbuild workerd
```

### 2. Configurar variáveis de ambiente locais do Worker

Copie o arquivo de exemplo para `.dev.vars`:

```bash
cp .dev.vars.example .dev.vars
```

Edite `.dev.vars` e defina um segredo com pelo menos 32 caracteres em `BETTER_AUTH_SECRET` (por exemplo via `openssl rand -base64 32`).

### 3. Aplicar migrations no banco D1 local

```bash
npx wrangler d1 migrations apply taimoney-db --local
```

As migrations em `migrations/` incluem:
- `0001_initial.sql`: estrutura base de autenticação, contas financeiras, cartões, faturas e Pix emprestados.
- `0002_invites_family_chat.sql`: `platform_role` e `is_disabled` em `user`, tabelas `platform_invitations`, `family_groups`, `family_members` (com índice único parcial `WHERE status = 'ACTIVE'`), `family_invitations`, `financial_approval_requests`, `family_messages`, `family_message_reads`, `notifications`, `audit_logs`, além das colunas `scope`, `family_id`, `created_by_user_id` e `updated_by_user_id` nas tabelas financeiras.

### 4. Bootstrap do primeiro Administrador e Envio de E-mails

Como o cadastro público está desabilitado, configure um administrador inicial usando uma das opções abaixo:

1. **Via variável `ADMIN_EMAILS`:** defina `ADMIN_EMAILS="admin@seudominio.com.br"` em `.dev.vars` (local) ou via secret em produção e crie a conta via banco/convite.
2. **Via script oficial (usuário já existente):**

```bash
# Ambiente local
node scripts/promote-admin.mjs admin@seudominio.com.br

# Produção (Cloudflare D1 remoto)
node scripts/promote-admin.mjs admin@seudominio.com.br --remote
```

Para envio real de e-mails (convites e recuperação de senha) via **Resend**, configure `RESEND_API_KEY` e `EMAIL_FROM`. Quando essas variáveis não estiverem configuradas, o backend não simula envio: retorna `deliveryMode: "manual_link"` e a interface exibe o link seguro para cópia manual pelo remetente.

### 4. Iniciar ambiente de desenvolvimento (Frontend + Worker)

```bash
npm run dev
```

- Frontend Vite: `http://localhost:5173` (com proxy `/api` → `http://127.0.0.1:8787`)
- Worker local (Wrangler): `http://127.0.0.1:8787`

---

## Scripts Disponíveis

| Script | Descrição |
| --- | --- |
| `npm run dev` | Inicia cliente Vite e Worker Wrangler simultaneamente |
| `npm run build` | Gera build de produção do frontend e Service Worker em `dist/client` |
| `npm run preview` | Gera build e serve via `wrangler dev --local` |
| `npm run typecheck` | Valida TypeScript do frontend (`tsconfig.client.json`) e worker (`tsconfig.worker.json`) |
| `npm test` | Executa suíte de testes unitários, de integração e de UI com Vitest |
| `npm run db:generate` | Gera novas migrations SQL via Drizzle Kit |
| `npm run db:migrate:local` | Aplica migrations no D1 local |
| `npm run db:migrate:remote` | Aplica migrations no D1 remoto em produção |

---

## Configuração da Cloudflare e Deploy

### 1. Autenticar no Wrangler

```bash
npx wrangler login
```

### 2. Criar o banco de dados Cloudflare D1

```bash
npx wrangler d1 create taimoney-db
```

Copie o `database_id` retornado pelo comando e atualize o campo `"database_id"` em `wrangler.jsonc`:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "taimoney-db",
    "database_id": "SEU_DATABASE_ID_AQUI",
    "migrations_dir": "migrations"
  }
]
```

### 3. Backup e Aplicação de Migrations no D1 de Produção

Antes de aplicar migrations em produção, exporte um backup completo fora do repositório:

```bash
npx wrangler d1 export taimoney-db --remote --output=/tmp/taimoney-predeploy-backup.sql
```

Em seguida, aplique somente as migrations pendentes:

```bash
npm run db:migrate:remote
npx wrangler d1 migrations list taimoney-db --remote
```

### 4. Configurar segredos de produção

```bash
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
npx wrangler secret put TRUSTED_ORIGINS
npx wrangler secret put ADMIN_EMAILS
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM
```

- `BETTER_AUTH_SECRET`: string aleatória forte (`openssl rand -base64 32`).
- `BETTER_AUTH_URL`: URL pública de produção (`https://taimoney.s4muk4z.workers.dev` ou domínio customizado).
- `TRUSTED_ORIGINS`: origens legítimas permitidas separadas por vírgula (ex.: `https://taimoney.s4muk4z.workers.dev`).
- `ADMIN_EMAILS` *(pendente de configuração externa conforme e-mail do administrador)*: e-mails de administradores iniciais separados por vírgula (ou promoção via `node scripts/promote-admin.mjs <email> --remote`).
- `RESEND_API_KEY` e `EMAIL_FROM` *(pendentes de credencial/domínio verificado no Resend)*: envio real de convites e recuperação de senha (ex.: `Taimoney <noreply@seudominio.com.br>`). Sem essas variáveis, os endpoints operam em `deliveryMode: "manual_link"` sem simular envio.

### 5. Build, Deploy e Rollback / Recuperação

```bash
npm run build
npx wrangler deploy
```

#### Ambiente de Produção Publicado
- **URL de Produção:** `https://taimoney.s4muk4z.workers.dev`
- **Worker:** `taimoney` (D1 `taimoney-db`, `database_id`: `48980696-b913-40d5-8bda-cd3d99799d1e`)
- **Commit de Release (código):** `6ed19c4f63aa1d4d5b3ea1de587f7a25f15b046b` (branch `main`, `v1.0.0`)
- **Versão Ativa na Cloudflare:** `91b4a85b-a02d-42d6-8ff9-390bb8c23ae7`

#### Procedimento de Rollback e Recuperação
1. Liste os deployments recentes e identifique o `Version ID` estável anterior:
   ```bash
   npx wrangler deployments list
   ```
2. Reverta o Worker para a versão anterior sem apagar dados do D1:
   ```bash
   npx wrangler rollback <VERSION_ID>
   ```
3. Caso seja necessário restaurar o banco após validação de compatibilidade, utilize o arquivo SQL exportado previamente com `npx wrangler d1 execute taimoney-db --remote --file=/tmp/taimoney-predeploy-backup.sql` (apenas após confirmar ausência de perda de dados recentes).

---

## Relatório de Testes Executados

A suíte automatizada (`npm test`) é composta por:

1. **`tests/finance.test.ts` (15 testes unitários):**
   - Compra antes, na data exata e depois do fechamento;
   - Parcelamento em 2x, 3x, 6x e 12x com centavos residuais ajustados na última parcela;
   - Parcelamento atravessando dezembro/janeiro;
   - Fechamento dia 31, fevereiro em ano comum (2027) e ano bissexto (2028);
   - Cartões com vencimento no mesmo mês vs mês seguinte ao fechamento;
   - Status de fatura (`open`, `closed`, `overdue`, `paid`) e conferência com o banco;
   - Impacto de débito/Pix, crédito no mês de vencimento, Pix emprestado e devoluções parciais no saldo mensal.
2. **`tests/api.test.ts` (5 testes de integração ponta a ponta com SQLite real + Better Auth):**
   - Rejeição de rotas privadas sem sessão (`401`);
   - Isolamento estrito entre Usuário A e Usuário B;
   - Fluxo completo de receitas recorrentes, débito/Pix, compras parceladas no cartão, conferência com banco, pagamento de fatura sem duplicidade no saldo, Pix emprestados e devoluções parciais;
   - Recálculo de faturas ao alterar `closingDay`/`dueDay` do cartão e exclusão de compras parceladas;
   - Ajuste excepcional de ciclo de parcela sem alterar `purchaseDate`, ajuste manual de fatura, exportação CSV/LGPD JSON e exclusão definitiva de conta.
3. **`tests/family-security.test.ts` (6 testes de segurança, convites, Modo Família, aprovações e chat):**
   - Bloqueio do cadastro público no Better Auth e cadastro exclusivo via convite válido;
   - Rejeição de convite com e-mail diferente, reutilizado, revogado e expirado;
   - Desativação imediata de conta por admin (`401` em sessão revogada e `403` em novo login) sem expor dados financeiros;
   - Convite familiar para usuário novo/existente, bloqueio de autoaceitação/revogação/expiração e limite de 1 família ativa / 2 membros;
   - Consentimento de histórico (`FROM_ACTIVATION` vs `SHARE_ALL`) e separação dos 3 painéis (`me`, `shared`, `partner`) sem duplicidade;
   - Isolamento estrito entre famílias distintas e usuário individual, fluxo completo de solicitações de aprovação e chat privado (`Recadinhos`).
4. **`tests/ui.test.tsx` (3 testes de interface com React Testing Library):**
   - Formatação e máscara BRL no `CurrencyInput`;
   - Renderização do `EmptyState` e `LoginPage` (aviso de acesso exclusivo por convite).
