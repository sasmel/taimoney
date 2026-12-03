-- Migration 0001: Schema inicial do Taimoney (Better Auth + Domínio Financeiro)

CREATE TABLE IF NOT EXISTS user (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_session_user_id ON session(user_id);

CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER,
  scope TEXT,
  password TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_user_id ON account(user_id);

CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_verification_identifier ON verification(identifier);

CREATE TABLE IF NOT EXISTS financial_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'BRL',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_financial_profiles_owner ON financial_profiles(owner_user_id);

CREATE TABLE IF NOT EXISTS financial_settings (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  timezone TEXT NOT NULL DEFAULT 'America/Bahia',
  theme TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#059669',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_categories_user ON expense_categories(user_id);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  group_type TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_people_user ON people(user_id);

CREATE TABLE IF NOT EXISTS incomes (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  received_date TEXT NOT NULL,
  reference_month TEXT NOT NULL,
  notes TEXT,
  is_recurring INTEGER NOT NULL DEFAULT 0,
  recurrence_group_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_incomes_user_month ON incomes(user_id, reference_month);

CREATE TABLE IF NOT EXISTS cash_expenses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  purchase_date TEXT NOT NULL,
  purchase_month TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cash_expenses_user_month ON cash_expenses(user_id, purchase_month);
CREATE INDEX IF NOT EXISTS idx_cash_expenses_user_date ON cash_expenses(user_id, purchase_date);

CREATE TABLE IF NOT EXISTS credit_cards (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  identifier TEXT NOT NULL,
  limit_cents INTEGER,
  closing_day INTEGER NOT NULL,
  due_day INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_credit_cards_user ON credit_cards(user_id);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
  cycle_year INTEGER NOT NULL,
  cycle_month INTEGER NOT NULL,
  closing_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  due_month TEXT NOT NULL,
  bank_reported_total_cents INTEGER,
  paid_at TEXT,
  paid_amount_cents INTEGER,
  payment_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_card_cycle ON invoices(card_id, cycle_year, cycle_month);
CREATE INDEX IF NOT EXISTS idx_invoices_user_due_month ON invoices(user_id, due_month);

CREATE TABLE IF NOT EXISTS credit_purchases (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
    description TEXT NOT NULL,
  total_amount_cents INTEGER NOT NULL,
  purchase_date TEXT NOT NULL,
  installment_count INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_credit_purchases_user_date ON credit_purchases(user_id, purchase_date);
CREATE INDEX IF NOT EXISTS idx_credit_purchases_card ON credit_purchases(card_id);

CREATE TABLE IF NOT EXISTS installments (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  purchase_id TEXT NOT NULL REFERENCES credit_purchases(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  installment_number INTEGER NOT NULL,
  total_installments INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  due_month TEXT NOT NULL,
  is_manual_invoice_override INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_installments_user_due_month ON installments(user_id, due_month);
CREATE INDEX IF NOT EXISTS idx_installments_invoice ON installments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_installments_purchase ON installments(purchase_id);

CREATE TABLE IF NOT EXISTS invoice_adjustments (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invoice_adjustments_invoice ON invoice_adjustments(invoice_id);

CREATE TABLE IF NOT EXISTS pix_loans (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  direction TEXT NOT NULL DEFAULT 'lent',
  person_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  transfer_date TEXT NOT NULL,
  transfer_month TEXT NOT NULL,
  description TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pix_loans_user_month ON pix_loans(user_id, transfer_month);

CREATE TABLE IF NOT EXISTS loan_repayments (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  loan_id TEXT NOT NULL REFERENCES pix_loans(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  repayment_date TEXT NOT NULL,
  repayment_month TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loan_repayments_loan ON loan_repayments(loan_id);
CREATE INDEX IF NOT EXISTS idx_loan_repayments_user_month ON loan_repayments(user_id, repayment_month);
