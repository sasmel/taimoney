-- Status de acerto de parcelas de cartão em nome de outras pessoas (PENDING | PAID | ASSUMED)
ALTER TABLE installments ADD COLUMN third_party_status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE installments ADD COLUMN third_party_resolved_at TEXT;
