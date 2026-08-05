BEGIN;

ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS person_type VARCHAR(10) NOT NULL DEFAULT 'pf'
    CHECK (person_type IN ('pf','pj')),
  ADD COLUMN IF NOT EXISTS whatsapp VARCHAR(40),
  ADD COLUMN IF NOT EXISTS source VARCHAR(120);

CREATE TABLE IF NOT EXISTS client_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  address TEXT NOT NULL,
  number VARCHAR(30),
  complement VARCHAR(120),
  condominium VARCHAR(160),
  block VARCHAR(60),
  apartment VARCHAR(60),
  neighborhood VARCHAR(120),
  city VARCHAR(120),
  state VARCHAR(2),
  postal_code VARCHAR(20),
  access_instructions TEXT,
  parking_available BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_hours TEXT,
  local_contact VARCHAR(160),
  condominium_restrictions TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technical_installations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id UUID NOT NULL REFERENCES client_locations(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(80) NOT NULL,
  system_name VARCHAR(120),
  manufacturer VARCHAR(120),
  approximate_installation_date DATE,
  installer_company VARCHAR(160),
  openings_count INTEGER,
  leaves_count INTEGER,
  profile_color VARCHAR(80),
  glass_thickness VARCHAR(40),
  glass_color VARCHAR(80),
  parking_side VARCHAR(40),
  opening_direction VARCHAR(80),
  approximate_height NUMERIC(12,2),
  total_width NUMERIC(12,2),
  protection_net BOOLEAN NOT NULL DEFAULT FALSE,
  curtain BOOLEAN NOT NULL DEFAULT FALSE,
  closing_type VARCHAR(120),
  roller_type VARCHAR(120),
  lock_model VARCHAR(120),
  parking_type VARCHAR(120),
  technical_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS installation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id UUID NOT NULL REFERENCES technical_installations(id) ON DELETE CASCADE,
  visit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  diagnosis TEXT,
  service_performed TEXT,
  replaced_items TEXT,
  technician_name VARCHAR(160),
  warranty TEXT,
  pending_items TEXT,
  future_recommendations TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE works
  ADD COLUMN IF NOT EXISTS location_id UUID REFERENCES client_locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS installation_id UUID REFERENCES technical_installations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS work_number VARCHAR(40),
  ADD COLUMN IF NOT EXISTS service_type VARCHAR(120),
  ADD COLUMN IF NOT EXISTS seller_name VARCHAR(160),
  ADD COLUMN IF NOT EXISTS planner_name VARCHAR(160),
  ADD COLUMN IF NOT EXISTS reviewer_name VARCHAR(160),
  ADD COLUMN IF NOT EXISTS planned_date DATE,
  ADD COLUMN IF NOT EXISTS scheduled_date DATE,
  ADD COLUMN IF NOT EXISTS operational_stage VARCHAR(30) NOT NULL DEFAULT 'planning'
    CHECK (operational_stage IN (
      'planning','review','purchases','awaiting_delivery','conference',
      'separation','ready_to_schedule','scheduled','execution','pending','completed'
    )),
  ADD COLUMN IF NOT EXISTS release_status VARCHAR(20) NOT NULL DEFAULT 'blocked'
    CHECK (release_status IN ('blocked','released')),
  ADD COLUMN IF NOT EXISTS has_open_pending BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_works_work_number
  ON works(work_number) WHERE work_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS work_sales_scope (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL UNIQUE REFERENCES works(id) ON DELETE CASCADE,
  proposal_description TEXT,
  sold_services TEXT,
  mentioned_materials TEXT,
  special_conditions TEXT,
  exclusions TEXT,
  payment_terms TEXT,
  informed_deadline TEXT,
  proposal_version VARCHAR(40),
  seller_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technical_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL UNIQUE REFERENCES works(id) ON DELETE CASCADE,
  environment VARCHAR(160),
  system_name VARCHAR(120),
  color VARCHAR(80),
  leaves_count INTEGER,
  height NUMERIC(12,2),
  total_width NUMERIC(12,2),
  openings_count INTEGER,
  parking_side VARCHAR(80),
  opening_direction VARCHAR(80),
  current_condition JSONB NOT NULL DEFAULT '{}'::jsonb,
  work_needs JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_safety JSONB NOT NULL DEFAULT '{}'::jsonb,
  service_specific JSONB NOT NULL DEFAULT '{}'::jsonb,
  technical_summary TEXT,
  review_status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (review_status IN ('draft','submitted','approved','rejected')),
  review_notes TEXT,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS glass_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  environment VARCHAR(160),
  identification VARCHAR(120),
  glass_type VARCHAR(120),
  thickness VARCHAR(40),
  color VARCHAR(80),
  width NUMERIC(12,2),
  height NUMERIC(12,2),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  processing TEXT,
  drawing_notes TEXT,
  drilling TEXT,
  cutout TEXT,
  side VARCHAR(40),
  tempered BOOLEAN NOT NULL DEFAULT TRUE,
  polished BOOLEAN NOT NULL DEFAULT FALSE,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  request_date DATE,
  order_number VARCHAR(100),
  expected_date DATE,
  received BOOLEAN NOT NULL DEFAULT FALSE,
  checked BOOLEAN NOT NULL DEFAULT FALSE,
  divergence TEXT,
  checked_by VARCHAR(160),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_operational_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  free_text_name VARCHAR(180),
  category VARCHAR(100),
  model VARCHAR(120),
  system_name VARCHAR(120),
  color VARCHAR(80),
  measurement VARCHAR(120),
  required_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (required_quantity >= 0),
  origin VARCHAR(30) NOT NULL DEFAULT 'buy'
    CHECK (origin IN ('buy','stock','reused','customer_supplied')),
  status VARCHAR(30) NOT NULL DEFAULT 'to_define'
    CHECK (status IN (
      'to_define','requested','purchased','awaiting_delivery','received',
      'checked','separated','loaded','used','returned','divergence'
    )),
  responsible_name VARCHAR(160),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (product_id IS NOT NULL OR free_text_name IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS operational_purchase_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number VARCHAR(40) UNIQUE,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  requester_name VARCHAR(160),
  buyer_name VARCHAR(160),
  status VARCHAR(30) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','ordered','awaiting_delivery','received','divergence','cancelled')),
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  freight NUMERIC(14,2) NOT NULL DEFAULT 0,
  request_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_date DATE,
  payment_terms TEXT,
  receipt_document TEXT,
  supplier_order_number VARCHAR(100),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operational_purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES operational_purchase_requests(id) ON DELETE CASCADE,
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  material_id UUID REFERENCES work_operational_materials(id) ON DELETE SET NULL,
  description VARCHAR(220) NOT NULL,
  quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receiving_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_item_id UUID NOT NULL REFERENCES operational_purchase_items(id) ON DELETE CASCADE,
  correct_product BOOLEAN,
  correct_model BOOLEAN,
  correct_color BOOLEAN,
  correct_quantity BOOLEAN,
  correct_measurement BOOLEAN,
  undamaged BOOLEAN,
  correct_work_link BOOLEAN,
  result VARCHAR(30) NOT NULL
    CHECK (result IN ('ok','divergence','partial')),
  divergence_description TEXT,
  divergent_quantity NUMERIC(14,3),
  responsible_name VARCHAR(160),
  required_action TEXT,
  supplier_contacted BOOLEAN NOT NULL DEFAULT FALSE,
  solution_expected_date DATE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS separation_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  material_id UUID NOT NULL REFERENCES work_operational_materials(id) ON DELETE CASCADE,
  checked BOOLEAN NOT NULL DEFAULT FALSE,
  separated BOOLEAN NOT NULL DEFAULT FALSE,
  loaded BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(work_id, material_id)
);

CREATE TABLE IF NOT EXISTS work_history (
  id BIGSERIAL PRIMARY KEY,
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(180) NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_locations_client ON client_locations(client_id);
CREATE INDEX IF NOT EXISTS idx_installations_location ON technical_installations(location_id);
CREATE INDEX IF NOT EXISTS idx_works_stage ON works(operational_stage);
CREATE INDEX IF NOT EXISTS idx_works_planned_date ON works(planned_date);
CREATE INDEX IF NOT EXISTS idx_glass_work ON glass_items(work_id);
CREATE INDEX IF NOT EXISTS idx_materials_work ON work_operational_materials(work_id);
CREATE INDEX IF NOT EXISTS idx_purchase_status ON operational_purchase_requests(status);
CREATE INDEX IF NOT EXISTS idx_history_work ON work_history(work_id, created_at DESC);

CREATE OR REPLACE VIEW operational_work_board AS
SELECT
  w.id,
  COALESCE(w.work_number, 'SEM-NÚMERO') AS work_number,
  w.name,
  w.service_type,
  w.operational_stage,
  w.planned_date,
  w.scheduled_date,
  w.responsible_name,
  w.has_open_pending,
  c.name AS client_name,
  COUNT(DISTINCT wom.id) FILTER (
    WHERE wom.status NOT IN ('received','checked','separated','loaded','used','returned')
  )::int AS pending_materials,
  COUNT(DISTINCT gi.id) FILTER (
    WHERE gi.request_date IS NULL
  )::int AS glass_to_order,
  COUNT(DISTINCT gi.id) FILTER (
    WHERE gi.received = TRUE AND gi.checked = FALSE
  )::int AS glass_to_check
FROM works w
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN work_operational_materials wom ON wom.work_id=w.id
LEFT JOIN glass_items gi ON gi.work_id=w.id
GROUP BY w.id,c.name;

CREATE OR REPLACE VIEW operational_dashboard_counts AS
SELECT
  COUNT(*) FILTER (WHERE operational_stage='planning')::int AS awaiting_planning,
  COUNT(*) FILTER (WHERE operational_stage='review')::int AS awaiting_review,
  COUNT(*) FILTER (WHERE glass_to_order>0)::int AS glass_to_order,
  COUNT(*) FILTER (WHERE pending_materials>0)::int AS materials_to_buy,
  COUNT(*) FILTER (WHERE operational_stage='awaiting_delivery')::int AS awaiting_delivery,
  COUNT(*) FILTER (WHERE operational_stage='conference')::int AS awaiting_conference,
  COUNT(*) FILTER (WHERE operational_stage='separation')::int AS awaiting_separation,
  COUNT(*) FILTER (WHERE has_open_pending=TRUE)::int AS works_with_pending,
  COUNT(*) FILTER (
    WHERE COALESCE(scheduled_date,planned_date) <= CURRENT_DATE + INTERVAL '5 days'
      AND operational_stage NOT IN ('ready_to_schedule','scheduled','execution','completed')
  )::int AS near_incomplete
FROM operational_work_board;

COMMIT;
