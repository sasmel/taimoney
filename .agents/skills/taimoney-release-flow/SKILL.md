---
name: taimoney-release-flow
description: >-
  Executa o fluxo completo de versionamento e publicação do Taimoney sob demanda explícita do usuário:
  verificação (typecheck, testes, build), criação de branch feature/* a partir de develop, commit,
  push, merge/PR para develop e main, aplicação de migrations D1 remotas e deploy no Cloudflare Workers
  com verificação de health check. NUNCA executar sem solicitação expressa do usuário.
---

# Taimoney Release Flow (Feature → Commit → Push → PR/Merge → Publish)

> **Regra obrigatória:** Nunca execute nenhuma etapa de commit, push ou deploy por iniciativa própria.
> Ative e execute este fluxo **somente** quando o usuário solicitar expressamente (ex.: *"rode o processo de feature/commit/push/pr/publish"*).

---

## Pré-requisitos e Regras de Segurança
- **Identidade Git obrigatória (Antigravity / Gemini):**
  ```bash
  git config user.email "s4muk4z@gmail.com"
  ```
- **Nunca versionar nem enviar para produção:**
  - Estado local do Wrangler (`.wrangler/`), arquivos `.env` ou segredos.
  - Usuários de teste locais (`teste@taimoney.local`, `mozi.teste@taimoney.local`) — estes devem existir **apenas** no D1 local, nunca no banco remoto de produção.

---

## Passo 1 — Verificação de Qualidade Local
Antes de criar o commit, garanta que tudo compila, passa nos testes e gera o build atualizado:

```bash
npm run typecheck && npm test && npm run build
```

Se qualquer etapa falhar, corrija antes de prosseguir.

---

## Passo 2 — Criar Branch de Feature a partir de `develop`
1. Certifique-se de que `develop` existe (caso não exista, crie a partir de `main`).
2. Crie a branch `feature/<descricao-curta>` partindo de `develop`:
   ```bash
   git config user.email "s4muk4z@gmail.com"
   git checkout -b feature/<slug-da-feature> develop
   ```

---

## Passo 3 — Commit e Push da Feature Branch
1. Revise os arquivos alterados com `git status -s` para confirmar que nenhum arquivo indesejado entrou.
2. Faça o commit com mensagem clara em português (Conventional Commits: `feat:`, `fix:`, etc.) e envie para `origin`:
   ```bash
   git add -A
   git status -s
   git commit -m "feat: <resumo objetivo das alterações>"
   git push -u origin feature/<slug-da-feature>
   ```

---

## Passo 4 — PR / Merge para `develop` e `main`
- **Se `gh` CLI estiver instalado e autenticado:**
  1. Abra e conclua o PR de `feature/<slug-da-feature>` → `develop` (`gh pr create --base develop` + `gh pr merge --merge`).
  2. Abra e conclua o PR de `develop` → `main` (`gh pr create --base main` + `gh pr merge --merge`).
- **Se `gh` CLI não estiver instalado (fallback via Git/SSH preservando grafo exato de PR):**
  ```bash
  git checkout develop
  git merge --no-ff feature/<slug-da-feature> -m "Merge branch 'feature/<slug-da-feature>' into develop"
  git push origin develop

  git checkout main
  git merge --no-ff develop -m "Merge branch 'develop' into main"
  git push origin main
  ```
- Confira o grafo final com `git log --graph --oneline -n 6`.

---

## Passo 5 — Migrations Remotas no Cloudflare D1 (se houver novas)
Verifique se existem novas migrations em `migrations/` pendentes no banco de produção `taimoney-db`:

```bash
npx wrangler d1 migrations list taimoney-db --remote
```

Se houver migrations pendentes, aplique-as antes do deploy:

```bash
npx wrangler d1 migrations apply taimoney-db --remote
```

*(Apenas migrations estruturais versionadas em `migrations/`. Nunca insira dados/usuários de teste em produção.)*

---

## Passo 6 — Deploy em Produção e Verificação
Publique o Worker e os assets em `dist/client` no Cloudflare Workers e valide o health check:

```bash
npx wrangler deploy
curl -sS https://taimoney.s4muk4z.workers.dev/api/health
```

Confirme resposta `{"ok":true,"service":"taimoney-api",...}` e reporte ao usuário:
- Branch de feature criada e hashes dos commits/merges (`feature`, `develop`, `main`).
- Migrations aplicadas (se houver).
- Version ID do deploy e status do health check.
