ALTER TABLE financial_settings ADD COLUMN pix_key TEXT;
ALTER TABLE financial_settings ADD COLUMN pix_receiver_name TEXT;
ALTER TABLE financial_settings ADD COLUMN pix_bank_name TEXT;

CREATE TABLE IF NOT EXISTS billings (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES financial_profiles(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'PERSONAL',
  family_id TEXT REFERENCES family_groups(id) ON DELETE SET NULL,
  person_name TEXT NOT NULL,
  reference_month TEXT NOT NULL,
  items_json TEXT NOT NULL,
  total_amount_cents INTEGER NOT NULL,
  pix_key TEXT NOT NULL,
  pix_receiver_name TEXT NOT NULL,
  pix_bank_name TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  confirmed_at TEXT,
  confirmed_income_id TEXT REFERENCES incomes(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_billings_user_month ON billings(user_id, reference_month);
CREATE INDEX IF NOT EXISTS idx_billings_user_status ON billings(user_id, status);
