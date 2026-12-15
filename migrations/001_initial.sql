CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address text NOT NULL UNIQUE CHECK (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  display_name text NOT NULL DEFAULT 'Circle member' CHECK (char_length(display_name) BETWEEN 1 AND 60),
  avatar_url text CHECK (avatar_url IS NULL OR char_length(avatar_url) <= 2048),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS auth_challenges (
  nonce text PRIMARY KEY,
  wallet_address text NOT NULL,
  domain text NOT NULL,
  message text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_challenges_expiry_idx ON auth_challenges(expires_at);
CREATE TABLE IF NOT EXISTS revoked_sessions(jti text PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS revoked_sessions_expiry_idx ON revoked_sessions(expires_at);

CREATE TABLE IF NOT EXISTS circles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  creator_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS circle_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER','MEMBER')),
  membership_status text NOT NULL DEFAULT 'ACTIVE' CHECK (membership_status IN ('ACTIVE','LEFT','REMOVED')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(circle_id,user_id)
);
CREATE INDEX IF NOT EXISTS circle_members_user_idx ON circle_members(user_id,circle_id) WHERE membership_status='ACTIVE';

CREATE TABLE IF NOT EXISTS invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  invite_code_hash text NOT NULL UNIQUE, created_by uuid NOT NULL REFERENCES profiles(id), expires_at timestamptz NOT NULL,
  max_uses integer NOT NULL CHECK(max_uses BETWEEN 1 AND 100), uses integer NOT NULL DEFAULT 0 CHECK(uses >= 0),
  created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS invitations_expiry_idx ON invitations(expires_at);

CREATE TABLE IF NOT EXISTS messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  content text NOT NULL CHECK(char_length(content) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(), edited_at timestamptz
);
CREATE INDEX IF NOT EXISTS messages_circle_id_idx ON messages(circle_id,id DESC);

CREATE TABLE IF NOT EXISTS loan_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  borrower_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  amount_raw numeric(20,0) NOT NULL CHECK(amount_raw > 0), token_mint text NOT NULL,
  mint_decimals smallint NOT NULL CHECK(mint_decimals BETWEEN 0 AND 18), due_at timestamptz NOT NULL,
  description text NOT NULL DEFAULT '' CHECK(char_length(description) <= 1000),
  status text NOT NULL DEFAULT 'REQUESTED' CHECK(status IN ('REQUESTED','OFFERED','ACCEPTED','CANCELLED','EXPIRED')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(due_at > created_at)
);
ALTER TABLE loan_requests ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE loan_requests SET expires_at=created_at+interval '14 days' WHERE expires_at IS NULL;
ALTER TABLE loan_requests ALTER COLUMN expires_at SET DEFAULT (now()+interval '14 days');
ALTER TABLE loan_requests ALTER COLUMN expires_at SET NOT NULL;
ALTER TABLE loan_requests DROP CONSTRAINT IF EXISTS loan_requests_expiry_after_creation;
ALTER TABLE loan_requests ADD CONSTRAINT loan_requests_expiry_after_creation CHECK(expires_at>created_at);
CREATE INDEX IF NOT EXISTS loan_requests_expiry_idx ON loan_requests(status,expires_at) WHERE status IN ('REQUESTED','OFFERED');
CREATE INDEX IF NOT EXISTS loan_requests_circle_status_idx ON loan_requests(circle_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS loan_requests_borrower_idx ON loan_requests(borrower_id,created_at DESC);

CREATE TABLE IF NOT EXISTS loan_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES loan_requests(id) ON DELETE CASCADE,
  lender_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  amount_raw numeric(20,0) NOT NULL CHECK(amount_raw > 0), proposed_due_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','WITHDRAWN','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(request_id,lender_id)
);
CREATE INDEX IF NOT EXISTS loan_offers_request_idx ON loan_offers(request_id,status,created_at);

CREATE TABLE IF NOT EXISTS loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL UNIQUE REFERENCES loan_requests(id) ON DELETE RESTRICT,
  offer_id uuid NOT NULL UNIQUE REFERENCES loan_offers(id) ON DELETE RESTRICT,
  borrower_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  lender_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  amount_raw numeric(20,0) NOT NULL CHECK(amount_raw > 0), token_mint text NOT NULL,
  mint_decimals smallint NOT NULL CHECK(mint_decimals BETWEEN 0 AND 18), due_at timestamptz NOT NULL,
  funding_signature text UNIQUE, repayment_signature text UNIQUE,
  status text NOT NULL DEFAULT 'ACCEPTED' CHECK(status IN ('ACCEPTED','FUNDED','REPAID','CANCELLED')),
  accepted_at timestamptz NOT NULL DEFAULT now(), funded_at timestamptz, repaid_at timestamptz
);
CREATE INDEX IF NOT EXISTS loans_borrower_circle_idx ON loans(borrower_id,accepted_at DESC);
CREATE INDEX IF NOT EXISTS loans_lender_idx ON loans(lender_id,accepted_at DESC);
CREATE INDEX IF NOT EXISTS loans_due_idx ON loans(due_at) WHERE status='FUNDED';

CREATE TABLE IF NOT EXISTS market_context_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), borrower_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  wallet_address text NOT NULL, circle_id uuid NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  loan_request_id uuid REFERENCES loan_requests(id) ON DELETE SET NULL, data_json jsonb NOT NULL,
  source text NOT NULL, captured_at timestamptz NOT NULL, disclosed_to_circle boolean NOT NULL DEFAULT false,
  disclosed_at timestamptz
);
CREATE INDEX IF NOT EXISTS market_context_circle_idx ON market_context_snapshots(circle_id,captured_at DESC) WHERE disclosed_to_circle;

CREATE TABLE IF NOT EXISTS transaction_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), loan_id uuid NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
  transaction_signature text NOT NULL UNIQUE, transaction_type text NOT NULL CHECK(transaction_type IN ('FUNDING','REPAYMENT')),
  verified boolean NOT NULL, details_json jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transaction_verifications_loan_idx ON transaction_verifications(loan_id,created_at);

CREATE OR REPLACE FUNCTION circlesignal_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid
$$;
CREATE OR REPLACE FUNCTION circlesignal_is_member(target_circle uuid,target_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
  SELECT EXISTS(SELECT 1 FROM circle_members cm WHERE cm.circle_id=target_circle AND cm.user_id=target_user AND cm.membership_status='ACTIVE')
$$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','circles','circle_members','invitations','messages','loan_requests','loan_offers','loans','market_context_snapshots','transaction_verifications'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS profiles_self_read ON profiles;
CREATE POLICY profiles_self_read ON profiles FOR SELECT USING (id=circlesignal_user_id() OR EXISTS (
 SELECT 1 FROM circle_members mine WHERE mine.user_id=circlesignal_user_id() AND mine.membership_status='ACTIVE' AND circlesignal_is_member(mine.circle_id,profiles.id)));
DROP POLICY IF EXISTS profiles_self_update ON profiles;
CREATE POLICY profiles_self_update ON profiles FOR UPDATE USING(id=circlesignal_user_id()) WITH CHECK(id=circlesignal_user_id());
DROP POLICY IF EXISTS circles_member_read ON circles;
CREATE POLICY circles_member_read ON circles FOR SELECT USING(circlesignal_is_member(circles.id,circlesignal_user_id()));
DROP POLICY IF EXISTS circles_creator_insert ON circles;
CREATE POLICY circles_creator_insert ON circles FOR INSERT WITH CHECK(creator_id=circlesignal_user_id());
DROP POLICY IF EXISTS members_circle_read ON circle_members;
CREATE POLICY members_circle_read ON circle_members FOR SELECT USING(circlesignal_is_member(circle_members.circle_id,circlesignal_user_id()));
DROP POLICY IF EXISTS messages_member_read ON messages;
CREATE POLICY messages_member_read ON messages FOR SELECT USING(circlesignal_is_member(messages.circle_id,circlesignal_user_id()));
DROP POLICY IF EXISTS messages_member_insert ON messages;
CREATE POLICY messages_member_insert ON messages FOR INSERT WITH CHECK(sender_id=circlesignal_user_id() AND circlesignal_is_member(messages.circle_id,circlesignal_user_id()));
DROP POLICY IF EXISTS requests_member_read ON loan_requests;
CREATE POLICY requests_member_read ON loan_requests FOR SELECT USING(circlesignal_is_member(loan_requests.circle_id,circlesignal_user_id()));
DROP POLICY IF EXISTS offers_member_read ON loan_offers;
CREATE POLICY offers_member_read ON loan_offers FOR SELECT USING(EXISTS(SELECT 1 FROM loan_requests r WHERE r.id=loan_offers.request_id AND circlesignal_is_member(r.circle_id,circlesignal_user_id())));
DROP POLICY IF EXISTS loans_party_read ON loans;
CREATE POLICY loans_party_read ON loans FOR SELECT USING(borrower_id=circlesignal_user_id() OR lender_id=circlesignal_user_id() OR EXISTS(SELECT 1 FROM loan_requests r WHERE r.id=loans.request_id AND circlesignal_is_member(r.circle_id,circlesignal_user_id())));
DROP POLICY IF EXISTS market_owner_read ON market_context_snapshots;
CREATE POLICY market_owner_read ON market_context_snapshots FOR SELECT USING(borrower_id=circlesignal_user_id() OR (disclosed_to_circle AND circlesignal_is_member(market_context_snapshots.circle_id,circlesignal_user_id())));
DROP POLICY IF EXISTS verifications_member_read ON transaction_verifications;
CREATE POLICY verifications_member_read ON transaction_verifications FOR SELECT USING(EXISTS(SELECT 1 FROM loans l JOIN loan_requests r ON r.id=l.request_id WHERE l.id=transaction_verifications.loan_id AND circlesignal_is_member(r.circle_id,circlesignal_user_id())));

CREATE OR REPLACE FUNCTION notify_circle_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM pg_notify('circle_messages', json_build_object('circleId',NEW.circle_id,'id',NEW.id::text)::text); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS messages_notify ON messages;
CREATE TRIGGER messages_notify AFTER INSERT ON messages FOR EACH ROW EXECUTE FUNCTION notify_circle_message();
