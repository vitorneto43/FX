BEGIN;

CREATE TABLE IF NOT EXISTS operational_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  task_type VARCHAR(50) NOT NULL,
  title VARCHAR(220) NOT NULL,
  description TEXT,
  responsible_name VARCHAR(160),
  due_date DATE,
  priority VARCHAR(20) NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('critical','high','normal','low')),
  status VARCHAR(20) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','in_progress','blocked','resolved','cancelled')),
  source VARCHAR(20) NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual','automatic')),
  source_key VARCHAR(120),
  blocking_reason TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(work_id, source_key)
);

CREATE TABLE IF NOT EXISTS kanban_transition_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_stage VARCHAR(30) NOT NULL,
  to_stage VARCHAR(30) NOT NULL,
  rule_key VARCHAR(80) NOT NULL,
  label VARCHAR(220) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE(from_stage,to_stage,rule_key)
);

INSERT INTO kanban_transition_rules(from_stage,to_stage,rule_key,label)
VALUES
('planning','review','plan_exists','Planejamento técnico precisa estar preenchido'),
('review','purchases','plan_approved','Planejamento técnico precisa estar aprovado'),
('purchases','awaiting_delivery','purchase_created','É necessário haver pedido de compra'),
('awaiting_delivery','conference','materials_received','Os materiais precisam estar recebidos'),
('conference','separation','materials_checked','Os materiais precisam estar conferidos'),
('separation','ready_to_schedule','materials_separated','Todos os materiais precisam estar separados'),
('ready_to_schedule','scheduled','scheduled_date','A obra precisa possuir data agendada'),
('scheduled','execution','release_status','A obra precisa estar liberada'),
('execution','completed','no_open_pending','A obra não pode possuir pendências abertas')
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_operational_tasks_work ON operational_tasks(work_id);
CREATE INDEX IF NOT EXISTS idx_operational_tasks_status ON operational_tasks(status,priority,due_date);
CREATE INDEX IF NOT EXISTS idx_operational_tasks_responsible ON operational_tasks(responsible_name);

CREATE OR REPLACE VIEW operational_panel_works AS
SELECT
  w.id,
  COALESCE(w.work_number,w.name) AS work_number,
  w.name,
  w.service_type,
  w.operational_stage,
  w.planned_date,
  w.scheduled_date,
  w.responsible_name,
  w.release_status,
  w.has_open_pending,
  c.name AS client_name,

  EXISTS (
    SELECT 1 FROM technical_plans tp
    WHERE tp.work_id=w.id
  ) AS plan_exists,

  EXISTS (
    SELECT 1 FROM technical_plans tp
    WHERE tp.work_id=w.id AND tp.review_status='approved'
  ) AS plan_approved,

  EXISTS (
    SELECT 1 FROM operational_purchase_items pi
    WHERE pi.work_id=w.id
  ) AS purchase_created,

  NOT EXISTS (
    SELECT 1
    FROM work_operational_materials m
    WHERE m.work_id=w.id
      AND m.status NOT IN ('received','checked','separated','loaded','used','returned')
  ) AS materials_received,

  NOT EXISTS (
    SELECT 1
    FROM work_operational_materials m
    WHERE m.work_id=w.id
      AND m.status NOT IN ('checked','separated','loaded','used','returned')
  ) AS materials_checked,

  NOT EXISTS (
    SELECT 1
    FROM work_operational_materials m
    WHERE m.work_id=w.id
      AND m.status NOT IN ('separated','loaded','used','returned')
  ) AS materials_separated,

  COUNT(t.id) FILTER (
    WHERE t.status IN ('open','in_progress','blocked')
  )::int AS open_tasks,

  COUNT(t.id) FILTER (
    WHERE t.status IN ('open','in_progress','blocked')
      AND t.priority='critical'
  )::int AS critical_tasks

FROM works w
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN operational_tasks t ON t.work_id=w.id
GROUP BY w.id,c.name;

COMMIT;
