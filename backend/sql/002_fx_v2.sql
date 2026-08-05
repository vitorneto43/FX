BEGIN;
ALTER TABLE products ADD COLUMN IF NOT EXISTS supply_policy varchar(20) NOT NULL DEFAULT 'on_demand' CHECK (supply_policy IN ('on_demand','frequent','critical'));
ALTER TABLE products ADD COLUMN IF NOT EXISTS lead_time_days integer NOT NULL DEFAULT 0 CHECK (lead_time_days>=0);
ALTER TABLE products ADD COLUMN IF NOT EXISTS safety_stock numeric(14,3) NOT NULL DEFAULT 0 CHECK (safety_stock>=0);
ALTER TABLE products ADD COLUMN IF NOT EXISTS average_daily_consumption numeric(14,3) NOT NULL DEFAULT 0 CHECK (average_daily_consumption>=0);
ALTER TABLE works ADD COLUMN IF NOT EXISTS code varchar(80);
ALTER TABLE works ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE works ADD COLUMN IF NOT EXISTS responsible_name varchar(160);
ALTER TABLE works ADD COLUMN IF NOT EXISTS technical_margin_percent numeric(6,2) NOT NULL DEFAULT 0 CHECK (technical_margin_percent BETWEEN 0 AND 100);
ALTER TABLE work_materials ADD COLUMN IF NOT EXISTS reserved_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity>=0);
ALTER TABLE work_materials ADD COLUMN IF NOT EXISTS returned_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (returned_quantity>=0);
ALTER TABLE work_materials ADD COLUMN IF NOT EXISTS loss_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (loss_quantity>=0);

CREATE TABLE IF NOT EXISTS project_documents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
 category varchar(40) NOT NULL DEFAULT 'other', title varchar(220) NOT NULL, original_name varchar(255) NOT NULL,
 mime_type varchar(120) NOT NULL, size_bytes integer NOT NULL CHECK(size_bytes>0), version integer NOT NULL DEFAULT 1,
 description text, file_data bytea NOT NULL, uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS stock_reservations(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
 product_id uuid NOT NULL REFERENCES products(id), quantity numeric(14,3) NOT NULL CHECK(quantity>0),
 status varchar(20) NOT NULL DEFAULT 'active' CHECK(status IN ('active','consumed','released','cancelled')),
 note text, created_by uuid REFERENCES users(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS procurement_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
 status varchar(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','approved','ordered','received','cancelled')),
 requested_by uuid REFERENCES users(id) ON DELETE SET NULL, approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
 notes text, created_at timestamptz NOT NULL DEFAULT now(), approved_at timestamptz);
CREATE TABLE IF NOT EXISTS procurement_request_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES procurement_requests(id) ON DELETE CASCADE,
 product_id uuid NOT NULL REFERENCES products(id), required_quantity numeric(14,3) NOT NULL DEFAULT 0,
 stock_available numeric(14,3) NOT NULL DEFAULT 0, reserved_elsewhere numeric(14,3) NOT NULL DEFAULT 0,
 margin_quantity numeric(14,3) NOT NULL DEFAULT 0, purchase_quantity numeric(14,3) NOT NULL DEFAULT 0,
 estimated_unit_cost numeric(14,2) NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS project_material_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_id uuid NOT NULL REFERENCES works(id) ON DELETE CASCADE,
 product_id uuid NOT NULL REFERENCES products(id), event_type varchar(30) NOT NULL CHECK(event_type IN ('planned','reserved','consumed','returned','reusable_surplus','loss','emergency_purchase','unplanned')),
 quantity numeric(14,3) NOT NULL CHECK(quantity>0), unit_cost numeric(14,2) NOT NULL DEFAULT 0,
 reason text, created_by uuid REFERENCES users(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS quality_cases(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_id uuid REFERENCES works(id) ON DELETE CASCADE,
 title varchar(220) NOT NULL, category varchar(30) NOT NULL, status varchar(20) NOT NULL DEFAULT 'define',
 define_problem text, measure_impact text, analyze_cause text, improve_action text, control_plan text,
 responsible_name varchar(160), due_date date, estimated_cost numeric(14,2) NOT NULL DEFAULT 0,
 actual_cost numeric(14,2) NOT NULL DEFAULT 0, created_by uuid REFERENCES users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS audit_logs(
 id bigserial PRIMARY KEY, user_id uuid REFERENCES users(id) ON DELETE SET NULL, action varchar(80) NOT NULL,
 entity_type varchar(80) NOT NULL, entity_id text, details jsonb, created_at timestamptz NOT NULL DEFAULT now());

CREATE INDEX IF NOT EXISTS idx_docs_work ON project_documents(work_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_product ON stock_reservations(product_id,status);
CREATE INDEX IF NOT EXISTS idx_requests_work ON procurement_requests(work_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quality_work ON quality_cases(work_id,created_at DESC);

CREATE OR REPLACE VIEW product_supply_position AS
SELECT p.id,p.name,p.unit,p.quantity AS physical_stock,
 COALESCE(SUM(r.quantity) FILTER(WHERE r.status='active'),0)::numeric(14,3) AS reserved_stock,
 GREATEST(p.quantity-COALESCE(SUM(r.quantity) FILTER(WHERE r.status='active'),0),0)::numeric(14,3) AS free_stock,
 p.minimum_stock,p.supply_policy,p.lead_time_days,p.safety_stock,p.average_daily_consumption,
 GREATEST((p.average_daily_consumption*p.lead_time_days)+p.safety_stock,p.minimum_stock)::numeric(14,3) AS calculated_minimum
FROM products p LEFT JOIN stock_reservations r ON r.product_id=p.id
WHERE p.active=TRUE GROUP BY p.id;
COMMIT;
