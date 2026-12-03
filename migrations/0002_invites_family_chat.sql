-- Migration 0002: Convites Privados, Modo Família, Painéis, Aprovações, Notificações, Chat (Recadinhos) e Auditoria

-- 1. Campos de papel administrativo e status de conta na tabela user (Better Auth)
ALTER TABLE user ADD COLUMN platform_role TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE user ADD COLUMN is_disabled INTEGER NOT NULL DEFAULT 0;

-- 2. Convites Administrativos da Plataforma
CREATE TABLE IF NOT EXISTS platform_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  invited_name TEXT NOT NULL,
  invited_email TEXT NOT NULL,
  invited_by_admin_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  accepted_user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  revoked_at TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED'
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_platform_invitations_email ON platform_invitations(invited_email);
CREATE INDEX IF NOT EXISTS idx_platform_invitations_status ON platform_invitations(status);

-- 3. Grupos Familiares
CREATE TABLE IF NOT EXISTS family_groups (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING' | 'ACTIVE' | 'CLOSED'
  activated_at TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_family_groups_status ON family_groups(status);

-- 4. Membros da Família
CREATE TABLE IF NOT EXISTS family_members (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'MEMBER', -- 'OWNER' | 'MEMBER'
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'LEFT'
  historical_sharing_preference TEXT NOT NULL DEFAULT 'FROM_ACTIVATION', -- 'SHARE_ALL' | 'FROM_ACTIVATION'
  joined_at TEXT NOT NULL,
  left_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_family_members_unique_active_user ON family_members(user_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS idx_family_members_family_user ON family_members(family_id, user_id);
CREATE INDEX IF NOT EXISTS idx_family_members_family_status ON family_members(family_id, status);

-- 5. Convites Familiares
CREATE TABLE IF NOT EXISTS family_invitations (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  inviter_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  invited_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  accepted_user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  revoked_at TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED'
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_family_invitations_family ON family_invitations(family_id);
CREATE INDEX IF NOT EXISTS idx_family_invitations_email ON family_invitations(invited_email);

-- 6. Solicitações e Aprovações no Painel do Parceiro
CREATE TABLE IF NOT EXISTS financial_approval_requests (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  requester_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  target_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  operation_type TEXT NOT NULL,
  financial_record_id TEXT,
  original_updated_at TEXT,
  proposed_data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by_user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  rejection_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_approval_requests_family ON financial_approval_requests(family_id, status);
CREATE INDEX IF NOT EXISTS idx_approval_requests_target ON financial_approval_requests(target_user_id, status);
CREATE INDEX IF NOT EXISTS idx_approval_requests_requester ON financial_approval_requests(requester_user_id, status);

-- 7. Chat Privado da Família (Recadinhos)
CREATE TABLE IF NOT EXISTS family_messages (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  sender_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_family_messages_family_created ON family_messages(family_id, created_at);

CREATE TABLE IF NOT EXISTS family_message_reads (
  id TEXT PRIMARY KEY NOT NULL,
  family_id TEXT NOT NULL REFERENCES family_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  last_read_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_family_message_reads_unique ON family_message_reads(family_id, user_id);

-- 8. Central de Notificações
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  family_id TEXT REFERENCES family_groups(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  reference_id TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at, created_at);

-- 9. Auditoria de Operações Sensíveis
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_family ON audit_logs(family_id, created_at);

-- 10. Classificação de Escopo e Propriedade nas Tabelas Financeiras Existentes
ALTER TABLE incomes ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE incomes ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE incomes ADD COLUMN created_by_user_id TEXT;
ALTER TABLE incomes ADD COLUMN updated_by_user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_incomes_family_scope ON incomes(family_id, scope, reference_month);

ALTER TABLE cash_expenses ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE cash_expenses ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE cash_expenses ADD COLUMN created_by_user_id TEXT;
ALTER TABLE cash_expenses ADD COLUMN updated_by_user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_cash_expenses_family_scope ON cash_expenses(family_id, scope, purchase_month);

ALTER TABLE credit_cards ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE credit_cards ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE credit_cards ADD COLUMN created_by_user_id TEXT;
ALTER TABLE credit_cards ADD COLUMN updated_by_user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_credit_cards_family_scope ON credit_cards(family_id, scope);

ALTER TABLE invoices ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE invoices ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_family_scope ON invoices(family_id, scope, due_month);

ALTER TABLE credit_purchases ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE credit_purchases ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE credit_purchases ADD COLUMN created_by_user_id TEXT;
ALTER TABLE credit_purchases ADD COLUMN updated_by_user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_credit_purchases_family_scope ON credit_purchases(family_id, scope, purchase_date);

ALTER TABLE installments ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE installments ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_installments_family_scope ON installments(family_id, scope, due_month);

ALTER TABLE invoice_adjustments ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE invoice_adjustments ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE invoice_adjustments ADD COLUMN created_by_user_id TEXT;

ALTER TABLE pix_loans ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE pix_loans ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE pix_loans ADD COLUMN created_by_user_id TEXT;
ALTER TABLE pix_loans ADD COLUMN updated_by_user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_pix_loans_family_scope ON pix_loans(family_id, scope, transfer_month);

ALTER TABLE loan_repayments ADD COLUMN scope TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE loan_repayments ADD COLUMN family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL;
ALTER TABLE loan_repayments ADD COLUMN created_by_user_id TEXT;
