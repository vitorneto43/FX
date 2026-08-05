BEGIN;

CREATE TABLE IF NOT EXISTS work_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  service_type VARCHAR(120) NOT NULL,
  environment VARCHAR(160) NOT NULL,
  description TEXT,
  technical_responsible VARCHAR(160),
  status VARCHAR(30) NOT NULL DEFAULT 'awaiting_planning'
    CHECK (status IN (
      'awaiting_planning','planning','awaiting_review','approved',
      'materials','purchases','conference','separation',
      'scheduled','execution','pending','completed','cancelled'
    )),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE technical_plans
  ADD COLUMN IF NOT EXISTS service_id UUID REFERENCES work_services(id) ON DELETE CASCADE;

ALTER TABLE glass_items
  ADD COLUMN IF NOT EXISTS service_id UUID REFERENCES work_services(id) ON DELETE CASCADE;

ALTER TABLE work_operational_materials
  ADD COLUMN IF NOT EXISTS service_id UUID REFERENCES work_services(id) ON DELETE CASCADE;

ALTER TABLE operational_tasks
  ADD COLUMN IF NOT EXISTS service_id UUID REFERENCES work_services(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS origin_module VARCHAR(50),
  ADD COLUMN IF NOT EXISTS origin_record_id UUID;

ALTER TABLE works
  ADD COLUMN IF NOT EXISTS crm_number VARCHAR(80),
  ADD COLUMN IF NOT EXISTS crm_title VARCHAR(180),
  ADD COLUMN IF NOT EXISTS crm_link TEXT,
  ADD COLUMN IF NOT EXISTS priority VARCHAR(20) NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('critical','high','normal','low')),
  ADD COLUMN IF NOT EXISTS sale_date DATE;

CREATE INDEX IF NOT EXISTS idx_work_services_work ON work_services(work_id,created_at);
CREATE INDEX IF NOT EXISTS idx_work_services_status ON work_services(status);
CREATE INDEX IF NOT EXISTS idx_operational_tasks_service ON operational_tasks(service_id);

CREATE OR REPLACE VIEW work_central_summary AS
SELECT
  w.id,
  COALESCE(w.work_number,w.name) AS work_number,
  w.name,
  w.crm_number,
  w.crm_title,
  w.crm_link,
  w.address,
  w.status,
  w.operational_stage,
  w.release_status,
  w.priority,
  w.responsible_name,
  w.seller_name,
  w.planned_date,
  w.scheduled_date,
  w.contracted_value,
  c.name AS client_name,

  COUNT(DISTINCT s.id)::int AS service_count,

  COUNT(DISTINCT t.id) FILTER (
    WHERE t.status IN ('open','in_progress','blocked')
  )::int AS open_task_count,

  COUNT(DISTINCT t.id) FILTER (
    WHERE t.status IN ('open','in_progress','blocked')
      AND t.priority='critical'
  )::int AS critical_task_count,

  COUNT(DISTINCT m.id) FILTER (
    WHERE m.status IN ('to_define','requested','purchased','awaiting_delivery')
  )::int AS incomplete_material_count,

  COUNT(DISTINCT g.id) FILTER (
    WHERE g.request_date IS NULL
  )::int AS glass_to_order_count,

  COUNT(DISTINCT p.id) FILTER (
    WHERE p.status IN ('draft','submitted')
  )::int AS pending_purchase_count,

  CASE
    WHEN w.operational_stage='completed' THEN 100
    WHEN w.operational_stage='execution' THEN 90
    WHEN w.operational_stage='scheduled' THEN 80
    WHEN w.operational_stage='ready_to_schedule' THEN 70
    WHEN w.operational_stage='separation' THEN 60
    WHEN w.operational_stage='conference' THEN 50
    WHEN w.operational_stage='awaiting_delivery' THEN 40
    WHEN w.operational_stage='purchases' THEN 30
    WHEN w.operational_stage='review' THEN 20
    WHEN w.operational_stage='planning' THEN 10
    ELSE 0
  END AS progress_percent

FROM works w
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN work_services s ON s.work_id=w.id
LEFT JOIN operational_tasks t ON t.work_id=w.id
LEFT JOIN work_operational_materials m ON m.work_id=w.id
LEFT JOIN glass_items g ON g.work_id=w.id
LEFT JOIN procurement_requests p ON p.work_id=w.id
GROUP BY w.id,c.name;

CREATE OR REPLACE VIEW work_service_summary AS
SELECT
  s.id,
  s.work_id,
  s.service_type,
  s.environment,
  s.description,
  s.technical_responsible,
  s.status,
  EXISTS(
    SELECT 1 FROM technical_plans tp WHERE tp.service_id=s.id
  ) AS has_plan,
  COUNT(DISTINCT m.id)::int AS material_count,
  COUNT(DISTINCT g.id)::int AS glass_count,
  COUNT(DISTINCT t.id) FILTER (
    WHERE t.status IN ('open','in_progress','blocked')
  )::int AS open_task_count
FROM work_services s
LEFT JOIN work_operational_materials m ON m.service_id=s.id
LEFT JOIN glass_items g ON g.service_id=s.id
LEFT JOIN operational_tasks t ON t.service_id=s.id
GROUP BY s.id;

COMMIT;
