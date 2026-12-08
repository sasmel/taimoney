ALTER TABLE incomes ADD COLUMN income_type TEXT NOT NULL DEFAULT 'regular';
ALTER TABLE credit_cards ADD COLUMN recharge_day INTEGER;
