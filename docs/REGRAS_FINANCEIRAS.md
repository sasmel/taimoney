# Regras Financeiras e Cálculo de Faturas — Taimoney

Este documento detalha as regras de negócio financeiras implementadas em `src/shared/finance/` e utilizadas de forma idêntica pelo backend (Cloudflare Workers) e pelas prévias em tempo real do frontend.

---

## 1. Precisão Monetária e Datas

- **Moeda:** Todos os valores monetários são persistidos e manipulados em **centavos inteiros** (`integer`), evitando erros de arredondamento de ponto flutuante (`0.1 + 0.2 !== 0.3`).
- **Datas:** Persistidas no formato ISO `YYYY-MM-DD` (e competência `YYYY-MM`), exibidas ao usuário como `DD/MM/AAAA`.
- **Fuso horário:** Padrão `America/Bahia`, configurável por usuário em **Configurações**. As funções de calendário de faturas operam sobre componentes `(ano, mês, dia)` sem conversões UTC implícitas.

---

## 2. Regra Fundamental do Cartão de Crédito (Fechamento vs Vencimento)

O Taimoney separa rigorosamente:
1. **Data real da compra (`purchase_date`)** — exibida no histórico de compras.
2. **Data de fechamento da fatura (`closing_date`)** — limite do ciclo de compras do cartão.
3. **Data de vencimento da fatura (`due_date`)** — data em que a obrigação vence.
4. **Mês de impacto financeiro (`due_month`)** — mês civil do `due_date`, usado no cálculo do saldo mensal projetado.

### Algoritmo de definição do ciclo (`calculateFirstInvoiceCycle`)

Dado `purchaseDate = (Y, M, D)`, `closingDay` e `dueDay`:

1. Calcula-se `closingThisMonth = clampDate(Y, M, closingDay)` (limitando ao último dia válido do mês quando o dia não existir).
2. **Regra de corte:**
   - Se `purchaseDate <= closingThisMonth`, a compra entra no ciclo `(Y, M)` (compras realizadas na data exata do fechamento pertencem à fatura que está fechando naquele dia).
   - Se `purchaseDate > closingThisMonth`, a compra vai para o próximo ciclo `(Y', M') = addMonths(Y, M, 1)`.
3. **Regra de vencimento (`buildCycleDates`):**
   - Calcula-se `sameMonthDue = clampDate(cycleYear, cycleMonth, dueDay)`.
   - Se `sameMonthDue > closingDate`, o vencimento é `sameMonthDue` (cartão cujo vencimento ocorre após o fechamento dentro do mesmo mês).
   - Caso contrário (`dueDay <= closingDay`), o vencimento é o `dueDay` do mês seguinte: `clampDate(nextYear, nextMonth, dueDay)`.

#### Exemplos práticos (Fechamento dia 25, Vencimento dia 5)

- **Exemplo A:** Compra em `20/03/2027` (`<= 25/03/2027`) → fecha em `25/03/2027` → vence em `05/04/2027` → impacto financeiro em **abril/2027**.
- **Exemplo B:** Compra em `28/03/2027` (`> 25/03/2027`) → fecha em `25/04/2027` → vence em `05/05/2027` → impacto financeiro em **maio/2027**.
- **Compra na data de fechamento:** `25/03/2027` (`<= 25/03/2027`) → fecha em `25/03/2027` → vence em `05/04/2027`.

### Tratamento de datas especiais (`clampDate`)

- Meses de 28, 29, 30 e 31 dias são tratados via `daysInMonth(year, month)` com verificação de ano bissexto (`isLeapYear`).
- Um cartão com fechamento no dia `31` fecha em `28/02` em ano comum (ex.: 2027) e em `29/02` em ano bissexto (ex.: 2028), e em `30` nos meses de abril, junho, setembro e novembro.

---

## 3. Parcelamento (`splitAmountInCents` e `generateInstallmentPlan`)

- Uma compra de `totalAmountCents` em `N` parcelas gera `N` registros em `installments`, associados às faturas dos ciclos `0, 1, ..., N-1` meses após o primeiro ciclo.
- Divisão em centavos inteiros:
  - `base = Math.floor(totalAmountCents / N)`
  - `remainder = totalAmountCents - base * N`
  - As primeiras `N - 1` parcelas recebem `base` e a última parcela recebe `base + remainder`.
  - Exemplo: `R$ 100,00` (`10000` centavos) em `3x` → `[3333, 3333, 3334]` = `10000` exato.
- **Alteração de fechamento/vencimento:** ao alterar `closingDay` ou `dueDay` de um cartão, `recalculateCardInvoices` atualiza as datas das faturas ainda não pagas e reatribui parcelas não pagas e sem override manual com base na `purchase_date` original.
- **Ajuste excepcional:** uma parcela individual pode ser realocada para outro ciclo (`PATCH /api/credit-purchases/installments/:id/invoice`) mantendo `is_manual_invoice_override = true` e preservando integralmente a `purchase_date` original.

---

## 4. Conferência e Pagamento de Fatura

- **Total calculado:** soma das parcelas vinculadas à fatura + soma dos ajustes manuais (`invoice_adjustments`, positivos para encargos ou negativos para estornos/descontos).
- **Separação por responsável:** cada compra vincula-se a uma pessoa (`people`) pertencente a um grupo (`self` = Meus gastos, `mosa` = Gastos de Mozi, `other` = Outras pessoas), exibindo os subtotais na fatura.
- **Comparação com o banco:**
  $$\text{Diferença} = \text{Total calculado pelo Taimoney} - \text{Total informado pelo banco}$$
- **Sem duplicidade ao pagar:** marcar uma fatura como paga registra `paid_at`, `paid_amount_cents` e `payment_notes`, alterando o status para `paid`. O impacto financeiro continua contabilizado exclusivamente uma vez pelo vencimento da fatura.

---

## 5. Regra do Saldo Mensal Projetado (`calculateMonthlySummary`)

Para qualquer mês selecionado `YYYY-MM`:

$$\text{Saldo Projetado} = \text{Receitas} + \text{Devoluções de Pix} - \text{Débito} - \text{Pix (despesas)} - \text{Pix Emprestados} - \text{Faturas com vencimento no mês}$$

Onde:
- **Débito e Pix (`cash_expenses`):** impactam o mês da `purchase_date`.
- **Pix emprestados (`pix_loans`):** reduzem o saldo no mês de `transfer_date`.
- **Devoluções (`loan_repayments`):** entram como recuperação de valor no mês de `repayment_date` (sem serem classificadas como receita de trabalho/renda mensal).
- **Cartão de crédito:** apenas parcelas e ajustes de faturas com `due_month == mês selecionado` reduzem o saldo do mês.
- **Parcelas futuras:** soma de todas as parcelas com `due_month > mês selecionado`.
