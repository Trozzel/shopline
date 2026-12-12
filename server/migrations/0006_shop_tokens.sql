CREATE TABLE shop_tokens (
 token_digest text PRIMARY KEY, shop_id uuid NOT NULL REFERENCES shops(id),
 mechanic_id uuid REFERENCES mechanics(id), email citext NOT NULL,
 purpose text NOT NULL CHECK(purpose IN ('INVITE','RESET')),
 expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE notification_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), shop_id uuid NOT NULL REFERENCES shops(id),
 channel notification_channel NOT NULL, destination text NOT NULL, subject text NOT NULL, body text NOT NULL,
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(),
 delivered_at timestamptz, last_error text
);
