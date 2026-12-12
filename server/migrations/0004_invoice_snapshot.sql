ALTER TABLE invoices ADD COLUMN items JSONB NOT NULL DEFAULT '[]';
ALTER TABLE shops ADD COLUMN next_invoice_number BIGINT NOT NULL DEFAULT 1001;
UPDATE shops sh SET next_invoice_number=GREATEST(1001,COALESCE((SELECT max(number)+1 FROM invoices WHERE shop_id=sh.id),1001));
