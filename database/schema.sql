-- Stonexa GraniteFlow — PostgreSQL schema DESIGN DRAFT (Step 1)
-- ============================================================
-- Yeh file abhi kahin execute nahi hoti. Step 2 me Alembic migrations
-- isi design se banengi. Poora design: SCHEMA.md (repo root).
--
-- Global rules (har table par lagu):
--   * company_id (+ branch_id jahan relevant ho) — multi-tenant scoping (Part 11)
--   * Audit columns: created_at, created_by, updated_at, updated_by
--   * Stock/payment changes append-only history ke saath (edit-delete nahi)
--   * Rates effective-dated hain (purani dar history preserve rehti hai)

-- ---------------------------------------------------------------
-- Step 2: Company, Branch, Users, Roles
-- ---------------------------------------------------------------
CREATE TABLE companies (
    id          BIGSERIAL PRIMARY KEY,
    name        TEXT NOT NULL,
    code        TEXT NOT NULL UNIQUE,
    status      TEXT NOT NULL DEFAULT 'Active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT
);

CREATE TABLE branches (
    id          BIGSERIAL PRIMARY KEY,
    company_id  BIGINT NOT NULL REFERENCES companies(id),
    name        TEXT NOT NULL,
    code        TEXT NOT NULL,
    city        TEXT,
    type        TEXT,  -- Factory / Wholesale / Head Office
    status      TEXT NOT NULL DEFAULT 'Active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT,
    UNIQUE (company_id, code)
);

CREATE TABLE roles (
    id          BIGSERIAL PRIMARY KEY,
    company_id  BIGINT NOT NULL REFERENCES companies(id),
    name        TEXT NOT NULL,  -- Owner / Supervisor / Operator ...
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    status      TEXT NOT NULL DEFAULT 'Active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT,
    UNIQUE (company_id, name)
);

CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    company_id    BIGINT NOT NULL REFERENCES companies(id),
    branch_id     BIGINT REFERENCES branches(id),
    email         TEXT NOT NULL,
    full_name     TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by    BIGINT,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by    BIGINT,
    UNIQUE (company_id, email)
);

CREATE TABLE user_roles (
    user_id BIGINT NOT NULL REFERENCES users(id),
    role_id BIGINT NOT NULL REFERENCES roles(id),
    PRIMARY KEY (user_id, role_id)
);

-- ---------------------------------------------------------------
-- Step 3: Masters (Party, Granite Varieties, Machines, Units...)
-- ---------------------------------------------------------------
CREATE TABLE parties (
    id          BIGSERIAL PRIMARY KEY,
    company_id  BIGINT NOT NULL REFERENCES companies(id),
    branch_id   BIGINT REFERENCES branches(id),
    name        TEXT NOT NULL,
    type        TEXT NOT NULL,  -- Supplier / Customer / Both
    mobile      TEXT,
    gstin       TEXT,
    address     TEXT,
    status      TEXT NOT NULL DEFAULT 'Active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT
);

CREATE TABLE granite_varieties (
    id                  BIGSERIAL PRIMARY KEY,
    company_id          BIGINT NOT NULL REFERENCES companies(id),
    name                TEXT NOT NULL,
    base_colour         TEXT,
    origin              TEXT,
    available_thickness TEXT,  -- e.g. '18, 20, 30 mm'
    status              TEXT NOT NULL DEFAULT 'Active',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by          BIGINT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by          BIGINT,
    UNIQUE (company_id, name)
);

CREATE TABLE units (
    id          BIGSERIAL PRIMARY KEY,
    company_id  BIGINT NOT NULL REFERENCES companies(id),
    name        TEXT NOT NULL,
    symbol      TEXT NOT NULL,
    category    TEXT,  -- Area / Length / Weight / Thickness
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT,
    UNIQUE (company_id, symbol)
);

CREATE TABLE machines (
    id                BIGSERIAL PRIMARY KEY,
    company_id        BIGINT NOT NULL REFERENCES companies(id),
    branch_id         BIGINT REFERENCES branches(id),
    code              TEXT NOT NULL,  -- MACH-001
    name              TEXT NOT NULL,
    category          TEXT,  -- Block Cutting / Polishing
    machine_type      TEXT,  -- Single Blade / Multi Blade / Automatic Polishing
    blade_count       INT,
    blade_spacing     TEXT,
    max_block         TEXT,  -- e.g. '12 × 6 × 6 ft'
    supported_thickness TEXT,  -- e.g. '16, 18, 20, 30 mm'
    cost_per_hour     NUMERIC(12, 2),
    status            TEXT NOT NULL DEFAULT 'Active',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by        BIGINT,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by        BIGINT,
    UNIQUE (company_id, code)
);

CREATE TABLE thickness_master (
    id            BIGSERIAL PRIMARY KEY,
    company_id    BIGINT NOT NULL REFERENCES companies(id),
    code          TEXT NOT NULL,  -- THK-18
    name          TEXT NOT NULL,
    nominal_mm    NUMERIC(8, 2) NOT NULL,
    unit          TEXT NOT NULL DEFAULT 'mm',
    tolerance_mm  NUMERIC(8, 2) NOT NULL DEFAULT 0.5,
    status        TEXT NOT NULL DEFAULT 'Active',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by    BIGINT,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by    BIGINT,
    UNIQUE (company_id, code)
);

CREATE TABLE products (
    id           BIGSERIAL PRIMARY KEY,
    company_id   BIGINT NOT NULL REFERENCES companies(id),
    name         TEXT NOT NULL,
    product_type TEXT,  -- Block / Slab / Tile / Cut-to-Size
    stock_unit   TEXT,  -- MT / sq.ft / Nos
    status       TEXT NOT NULL DEFAULT 'Active',  -- Active / Future (Phase 2)
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by   BIGINT,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by   BIGINT
);

CREATE TABLE processes (
    id             BIGSERIAL PRIMARY KEY,
    company_id     BIGINT NOT NULL REFERENCES companies(id),
    name           TEXT NOT NULL,  -- Block Cutting / Polishing / Edge Cutting
    input_product  TEXT,
    output_product TEXT,
    status         TEXT NOT NULL DEFAULT 'Active',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by     BIGINT,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by     BIGINT
);

CREATE TABLE cost_heads (
    id          BIGSERIAL PRIMARY KEY,
    company_id  BIGINT NOT NULL REFERENCES companies(id),
    code        TEXT NOT NULL,  -- CH-001..
    name        TEXT NOT NULL,
    category    TEXT,  -- Purchase / Production / Overhead
    status      TEXT NOT NULL DEFAULT 'Active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT,
    UNIQUE (company_id, code)
);

CREATE TABLE rates (
    id             BIGSERIAL PRIMARY KEY,
    company_id     BIGINT NOT NULL REFERENCES companies(id),
    code           TEXT NOT NULL,  -- RATE-01..
    name           TEXT NOT NULL,
    rate_type      TEXT,  -- Machine / Labour / Electricity
    rate           NUMERIC(12, 2) NOT NULL,
    unit           TEXT,  -- sq.ft / kWh / kg
    effective_from DATE NOT NULL,
    status         TEXT NOT NULL DEFAULT 'Active',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by     BIGINT,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by     BIGINT,
    UNIQUE (company_id, code)
);

-- ---------------------------------------------------------------
-- Aane wale steps (design sirf — tables tab banenge jab module aayega):
--   Step 4: purchases, purchase_items, blocks, block_measurements
--   Step 5: production_orders, production_batches, production_operations,
--           slab_master, slab_measurements, quality_inspections
--   Step 6: inventory_transactions (append-only), warehouses, locations,
--           stock_reservations
--   Step 7: production_costs, cost_allocation_entries, inventory_valuation
--   Step 8: sales_orders, invoices, payments, dispatch_notes
--   Step 9: ledger_entries, gst_returns
-- Poora table-map: ../SCHEMA.md
