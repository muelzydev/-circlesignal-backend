ALTER TABLE loan_requests ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE loan_requests SET expires_at=created_at+interval '14 days' WHERE expires_at IS NULL;
ALTER TABLE loan_requests ALTER COLUMN expires_at SET DEFAULT (now()+interval '14 days');
ALTER TABLE loan_requests ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE loan_requests DROP CONSTRAINT IF EXISTS loan_requests_expiry_after_creation;
ALTER TABLE loan_requests ADD CONSTRAINT loan_requests_expiry_after_creation CHECK(expires_at>created_at);
CREATE INDEX IF NOT EXISTS loan_requests_expiry_idx ON loan_requests(status,expires_at) WHERE status IN ('REQUESTED','OFFERED');
