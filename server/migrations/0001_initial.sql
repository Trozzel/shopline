CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE job_status AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');
CREATE TYPE service_status AS ENUM ('OPEN', 'WAITING_FOR_CUSTOMER', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE service_origin AS ENUM ('REQUESTED', 'DISCOVERED');
CREATE TYPE proposal_status AS ENUM ('PENDING', 'APPROVED', 'DECLINED', 'SUPERSEDED');
CREATE TYPE proposal_item_kind AS ENUM ('PART', 'LABOR', 'OTHER');
CREATE TYPE decision_kind AS ENUM ('APPROVED', 'DECLINED');
CREATE TYPE decision_actor AS ENUM ('CUSTOMER', 'MECHANIC');
CREATE TYPE decision_source AS ENUM ('PORTAL', 'PHONE', 'IN_PERSON', 'CHAT');
CREATE TYPE message_sender AS ENUM ('CUSTOMER', 'MECHANIC');
CREATE TYPE invoice_status AS ENUM ('DRAFT', 'FINALIZED');
CREATE TYPE payment_status AS ENUM ('UNPAID', 'PAID');
CREATE TYPE payment_method AS ENUM ('CASH', 'CARD', 'CHECK', 'ZELLE', 'VENMO', 'CASH_APP', 'OTHER');
CREATE TYPE notification_channel AS ENUM ('SMS', 'EMAIL');

CREATE TABLE shops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    address TEXT,
    state CHAR(2) NOT NULL,
    default_sales_tax_rate NUMERIC(6, 5),
    authorization_statement TEXT NOT NULL DEFAULT 'I authorize the work described above for the amount shown.',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived_at TIMESTAMPTZ
);

CREATE TABLE mechanics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id),
    email CITEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    notification_channels notification_channel[] NOT NULL DEFAULT ARRAY['SMS']::notification_channel[],
    phone TEXT,
    email_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived_at TIMESTAMPTZ
);

CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id),
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    notification_channels notification_channel[] NOT NULL DEFAULT ARRAY['SMS']::notification_channel[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived_at TIMESTAMPTZ
);

CREATE TABLE vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id),
    customer_id UUID NOT NULL REFERENCES customers(id),
    year SMALLINT NOT NULL CHECK (year BETWEEN 1886 AND 9999),
    make TEXT NOT NULL,
    model TEXT NOT NULL,
    color TEXT NOT NULL,
    license_plate TEXT NOT NULL,
    vin TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived_at TIMESTAMPTZ
);

CREATE TABLE jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES shops(id),
    number BIGINT NOT NULL,
    customer_id UUID NOT NULL REFERENCES customers(id),
    vehicle_id UUID NOT NULL REFERENCES vehicles(id),
    mileage INTEGER NOT NULL CHECK (mileage >= 0),
    status job_status NOT NULL DEFAULT 'OPEN',
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    promised_completion_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ,
    archived_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (shop_id, number)
);

CREATE TABLE job_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES jobs(id),
    description TEXT NOT NULL,
    position SMALLINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (job_id, position)
);

CREATE TABLE services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES jobs(id),
    title TEXT NOT NULL,
    description TEXT,
    origin service_origin NOT NULL,
    status service_status NOT NULL DEFAULT 'OPEN',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ
);

CREATE TABLE proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id UUID NOT NULL REFERENCES services(id),
    version SMALLINT NOT NULL,
    status proposal_status NOT NULL DEFAULT 'PENDING',
    customer_approval_required BOOLEAN NOT NULL DEFAULT true,
    subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
    authorization_statement TEXT NOT NULL,
    created_by_mechanic_id UUID NOT NULL REFERENCES mechanics(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (service_id, version)
);

CREATE UNIQUE INDEX one_pending_proposal_per_service ON proposals(service_id) WHERE status = 'PENDING';

CREATE TABLE proposal_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id UUID NOT NULL REFERENCES proposals(id),
    kind proposal_item_kind NOT NULL,
    description TEXT NOT NULL,
    quantity NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    position SMALLINT NOT NULL
);

CREATE TABLE proposal_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id UUID NOT NULL REFERENCES proposals(id),
    decision decision_kind NOT NULL,
    actor decision_actor NOT NULL,
    source decision_source,
    customer_id UUID REFERENCES customers(id),
    recorded_by_mechanic_id UUID REFERENCES mechanics(id),
    authorization_statement TEXT,
    decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE service_updates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id UUID NOT NULL REFERENCES services(id),
    mechanic_id UUID NOT NULL REFERENCES mechanics(id),
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE update_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    update_id UUID NOT NULL REFERENCES service_updates(id),
    storage_key TEXT NOT NULL UNIQUE,
    content_type TEXT NOT NULL,
    bytes BIGINT NOT NULL CHECK (bytes >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE job_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES jobs(id),
    sender message_sender NOT NULL,
    customer_id UUID REFERENCES customers(id),
    mechanic_id UUID REFERENCES mechanics(id),
    body TEXT NOT NULL,
    read_by_mechanic_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((sender = 'CUSTOMER' AND customer_id IS NOT NULL AND mechanic_id IS NULL) OR (sender = 'MECHANIC' AND mechanic_id IS NOT NULL AND customer_id IS NULL))
);

CREATE TABLE invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL UNIQUE REFERENCES jobs(id),
    shop_id UUID NOT NULL REFERENCES shops(id),
    number BIGINT NOT NULL,
    status invoice_status NOT NULL DEFAULT 'DRAFT',
    apply_sales_tax BOOLEAN NOT NULL DEFAULT false,
    sales_tax_rate NUMERIC(6, 5),
    subtotal_cents INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
    tax_cents INTEGER NOT NULL DEFAULT 0 CHECK (tax_cents >= 0),
    total_cents INTEGER NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
    customer_note TEXT,
    payment_status payment_status NOT NULL DEFAULT 'UNPAID',
    payment_method payment_method,
    paid_at TIMESTAMPTZ,
    finalized_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (shop_id, number)
);

CREATE TABLE job_access_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES jobs(id),
    token_digest TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX jobs_shop_status_idx ON jobs(shop_id, status, updated_at DESC);
CREATE INDEX job_messages_unread_idx ON job_messages(job_id) WHERE read_by_mechanic_at IS NULL;
CREATE INDEX services_job_idx ON services(job_id);
