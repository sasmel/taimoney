ALTER TABLE cash_expenses ADD COLUMN is_recurring INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cash_expenses ADD COLUMN recurrence_group_id TEXT;
ALTER TABLE credit_cards ADD COLUMN card_type TEXT NOT NULL DEFAULT 'credit';
