BEGIN;

-- FX v13 — Agenda Inteligente de Obras
-- A agenda é operacional e sempre vinculada à Obra.

CREATE TABLE IF NOT EXISTS schedule_resources_v13 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_type VARCHAR(20) NOT NULL CHECK(resource_type IN ('team','vehicle','technician','other')),
  name VARCHAR(160) NOT NULL,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(resource_type,name)
);

CREATE TABLE IF NOT EXISTS work_schedule_events_v13 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  event_type VARCHAR(24) NOT NULL DEFAULT 'installation'
    CHECK(event_type IN ('survey','installation','maintenance','return','delivery','other')),
  status VARCHAR(24) NOT NULL DEFAULT 'planned'
    CHECK(status IN ('planned','confirmed','in_progress','done','cancelled')),
  title VARCHAR(220) NOT NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  responsible_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  team_resource_id UUID REFERENCES schedule_resources_v13(id) ON DELETE SET NULL,
  vehicle_resource_id UUID REFERENCES schedule_resources_v13(id) ON DELETE SET NULL,
  client_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  address TEXT,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK(end_at > start_at)
);

CREATE INDEX IF NOT EXISTS idx_work_schedule_v13_period ON work_schedule_events_v13(start_at,end_at);
CREATE INDEX IF NOT EXISTS idx_work_schedule_v13_work ON work_schedule_events_v13(work_id,start_at DESC);
CREATE INDEX IF NOT EXISTS idx_work_schedule_v13_responsible ON work_schedule_events_v13(responsible_user_id,start_at) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_work_schedule_v13_team ON work_schedule_events_v13(team_resource_id,start_at) WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_work_schedule_v13_vehicle ON work_schedule_events_v13(vehicle_resource_id,start_at) WHERE status <> 'cancelled';

CREATE OR REPLACE VIEW work_schedule_readiness_v13 AS
SELECT
  w.id work_id,
  COALESCE(w.work_number,w.name) work_number,
  w.name work_name,
  w.client_id,
  c.name client_name,
  w.flow_stage,
  w.waiting_reason,
  w.waiting_since,
  w.planned_date,
  w.scheduled_date,
  COALESCE((SELECT COUNT(*) FROM work_stock_summary_v11 s WHERE s.work_id=w.id AND s.missing_quantity>0),0)::int missing_item_count,
  COALESCE((SELECT COUNT(*) FROM work_purchase_requests_v12 p WHERE p.work_id=w.id AND p.status NOT IN ('received','cancelled')),0)::int open_purchase_count,
  COALESCE((SELECT COUNT(*) FROM work_checklist_items ci WHERE ci.work_id=w.id AND ci.stage='scheduling' AND ci.required=TRUE AND ci.completed=FALSE),0)::int pending_schedule_checklist,
  CASE
    WHEN w.waiting_reason IS NOT NULL AND BTRIM(w.waiting_reason)<>'' THEN 'blocked'
    WHEN COALESCE((SELECT COUNT(*) FROM work_stock_summary_v11 s WHERE s.work_id=w.id AND s.missing_quantity>0),0)>0 THEN 'materials_pending'
    WHEN COALESCE((SELECT COUNT(*) FROM work_purchase_requests_v12 p WHERE p.work_id=w.id AND p.status NOT IN ('received','cancelled')),0)>0 THEN 'purchase_pending'
    ELSE 'ready'
  END readiness_status,
  (
    CASE WHEN w.flow_stage='scheduling' THEN 40 ELSE 0 END +
    CASE WHEN w.scheduled_date IS NULL THEN 20 ELSE 0 END +
    CASE WHEN w.planned_date IS NOT NULL AND w.planned_date <= NOW() + INTERVAL '7 days' THEN 20 ELSE 0 END +
    CASE WHEN w.waiting_reason IS NULL OR BTRIM(w.waiting_reason)='' THEN 10 ELSE 0 END +
    CASE WHEN COALESCE((SELECT COUNT(*) FROM work_stock_summary_v11 s WHERE s.work_id=w.id AND s.missing_quantity>0),0)=0 THEN 10 ELSE 0 END
  )::int priority_score
FROM works w
LEFT JOIN clients c ON c.id=w.client_id
WHERE w.flow_stage <> 'completed';

CREATE OR REPLACE VIEW work_schedule_calendar_v13 AS
SELECT
  e.*,
  COALESCE(w.work_number,w.name) work_number,
  w.name work_name,
  c.name client_name,
  w.flow_stage,
  w.waiting_reason,
  u.name responsible_name,
  team.name team_name,
  vehicle.name vehicle_name
FROM work_schedule_events_v13 e
JOIN works w ON w.id=e.work_id
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN users u ON u.id=e.responsible_user_id
LEFT JOIN schedule_resources_v13 team ON team.id=e.team_resource_id
LEFT JOIN schedule_resources_v13 vehicle ON vehicle.id=e.vehicle_resource_id;

COMMIT;
