CREATE TABLE payment_links (
  id TEXT PRIMARY KEY,
  amount_paise INTEGER NOT NULL CHECK(amount_paise > 0 AND amount_paise <= 10000000),
  note TEXT NOT NULL,
  merchant_name TEXT NOT NULL,
  upi_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CREATED' CHECK(status IN ('CREATED','PENDING_REVIEW','VERIFIED','REJECTED','CANCELLED')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  utr TEXT,
  claimed_at TEXT,
  reviewed_at TEXT,
  decision_note TEXT,
  reviewed_by TEXT,
  review_event_id TEXT
);
--> statement-breakpoint
CREATE UNIQUE INDEX unique_receiving_reference ON payment_links(upi_id, upper(utr)) WHERE utr IS NOT NULL;
--> statement-breakpoint
CREATE INDEX payment_links_created ON payment_links(created_at DESC);
--> statement-breakpoint
CREATE TABLE gateway_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE gateway_audit (id TEXT PRIMARY KEY, payment_id TEXT NOT NULL REFERENCES payment_links(id), event TEXT NOT NULL, actor TEXT NOT NULL, details TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE request_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 1, expires_at INTEGER NOT NULL);
