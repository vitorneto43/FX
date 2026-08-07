BEGIN;

-- FX v9 — Gestão Operacional por Obras
-- Mantém a Central da Obra v8 e adiciona o fluxo operacional permanente.

ALTER TABLE works
  ADD COLUMN IF NOT EXISTS flow_stage VARCHAR(30) NOT NULL DEFAULT 'new_work',
  ADD COLUMN IF NOT EXISTS waiting_reason VARCHAR(120),
  ADD COLUMN IF NOT EXISTS waiting_since TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS technical_manager VARCHAR(160),
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname='works_flow_stage_check'
  ) THEN
    ALTER TABLE works ADD CONSTRAINT works_flow_stage_check
      CHECK (flow_stage IN ('new_work','purchases','scheduling','execution','completed'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS work_checklist_template_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage VARCHAR(30) NOT NULL CHECK (stage IN ('new_work','purchases','scheduling','execution','completed')),
  item_key VARCHAR(100) NOT NULL UNIQUE,
  label VARCHAR(220) NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  template_item_id UUID REFERENCES work_checklist_template_items(id) ON DELETE SET NULL,
  stage VARCHAR(30) NOT NULL CHECK (stage IN ('new_work','purchases','scheduling','execution','completed')),
  item_key VARCHAR(100) NOT NULL,
  label VARCHAR(220) NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  completed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(work_id,item_key)
);

CREATE TABLE IF NOT EXISTS work_technical_specs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  field_key VARCHAR(100) NOT NULL,
  field_label VARCHAR(180) NOT NULL,
  field_value TEXT,
  field_type VARCHAR(30) NOT NULL DEFAULT 'text',
  position INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(work_id,field_key)
);

CREATE TABLE IF NOT EXISTS work_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  category VARCHAR(20) NOT NULL CHECK (category IN ('before','during','after')),
  file_url TEXT NOT NULL,
  file_name VARCHAR(255),
  caption TEXT,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_stage_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  from_stage VARCHAR(30),
  to_stage VARCHAR(30) NOT NULL,
  reason TEXT,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_works_flow_stage ON works(flow_stage);
CREATE INDEX IF NOT EXISTS idx_works_waiting_since ON works(waiting_since) WHERE waiting_since IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_work_checklist_items_work_stage ON work_checklist_items(work_id,stage,position);
CREATE INDEX IF NOT EXISTS idx_work_specs_work ON work_technical_specs(work_id,position);
CREATE INDEX IF NOT EXISTS idx_work_photos_work_category ON work_photos(work_id,category,created_at);
CREATE INDEX IF NOT EXISTS idx_work_stage_history_work ON work_stage_history(work_id,created_at DESC);

INSERT INTO work_checklist_template_items(stage,item_key,label,position,required)
VALUES
  ('new_work','new_check_proposal','Conferir proposta',10,TRUE),
  ('new_work','new_check_measurements','Conferir medidas',20,TRUE),
  ('new_work','new_check_materials','Conferir materiais',30,TRUE),
  ('new_work','new_check_specs','Conferir especificações',40,TRUE),
  ('new_work','new_generate_glass_order','Gerar pedido de vidro',50,TRUE),

  ('purchases','purchases_order_sent','Pedido enviado',10,TRUE),
  ('purchases','purchases_material_received','Material recebido',20,TRUE),
  ('purchases','purchases_checked','Conferência realizada',30,TRUE),
  ('purchases','purchases_separated','Material separado',40,TRUE),

  ('scheduling','schedule_client_confirmed','Cliente confirmado',10,TRUE),
  ('scheduling','schedule_team_defined','Equipe definida',20,TRUE),
  ('scheduling','schedule_vehicle_defined','Veículo definido',30,TRUE),

  ('execution','execution_before_photos','Fotos antes',10,TRUE),
  ('execution','execution_after_photos','Fotos depois',20,TRUE),
  ('execution','execution_payment','Recebimento',30,TRUE),
  ('execution','execution_warranty','Garantia entregue',40,TRUE)
ON CONFLICT(item_key) DO UPDATE SET
  stage=EXCLUDED.stage,
  label=EXCLUDED.label,
  position=EXCLUDED.position,
  required=EXCLUDED.required,
  active=TRUE,
  updated_at=NOW();

-- Cria snapshots de checklist para todas as obras existentes sem reiniciar itens já gravados.
INSERT INTO work_checklist_items(
  work_id,template_item_id,stage,item_key,label,position,required
)
SELECT
  w.id,t.id,t.stage,t.item_key,t.label,t.position,t.required
FROM works w
CROSS JOIN work_checklist_template_items t
WHERE t.active=TRUE
ON CONFLICT(work_id,item_key) DO NOTHING;

-- Campos técnicos iniciais. São snapshots por obra e podem ser ampliados futuramente.
INSERT INTO work_technical_specs(work_id,field_key,field_label,position)
SELECT w.id,x.field_key,x.field_label,x.position
FROM works w
CROSS JOIN (VALUES
  ('system_type','Tipo do sistema',10),
  ('leaf_count','Quantidade de folhas',20),
  ('color','Cor',30),
  ('glass_type','Tipo do vidro',40),
  ('thickness','Espessura',50),
  ('roller_model','Modelo da roldana',60),
  ('lock_model','Modelo da fechadura',70),
  ('parking','Estacionamentos',80),
  ('silicone','Silicone utilizado',90),
  ('profile','Perfil utilizado',100)
) AS x(field_key,field_label,position)
ON CONFLICT(work_id,field_key) DO NOTHING;

CREATE OR REPLACE VIEW work_central_summary AS
SELECT
  -- Preserve exactly the v8 column order. PostgreSQL allows CREATE OR REPLACE
  -- to append columns, but not to rename/reorder existing view columns.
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
    WHERE t.status IN ('open','in_progress','blocked') AND t.priority='critical'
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
    WHEN w.flow_stage='completed' THEN 100
    WHEN w.flow_stage='execution' THEN 80
    WHEN w.flow_stage='scheduling' THEN 60
    WHEN w.flow_stage='purchases' THEN 40
    ELSE 20
  END AS progress_percent,

  -- v9 columns are appended after every legacy v8 view column.
  w.flow_stage,
  w.waiting_reason,
  w.waiting_since,
  COALESCE(w.technical_manager,w.responsible_name) AS technical_manager,
  w.sale_date,
  w.completed_at,
  COUNT(DISTINCT ci.id) FILTER (
    WHERE ci.required=TRUE AND ci.completed=FALSE
  )::int AS checklist_pending_count

FROM works w
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN work_services s ON s.work_id=w.id
LEFT JOIN operational_tasks t ON t.work_id=w.id
LEFT JOIN work_operational_materials m ON m.work_id=w.id
LEFT JOIN glass_items g ON g.work_id=w.id
LEFT JOIN procurement_requests p ON p.work_id=w.id
LEFT JOIN work_checklist_items ci ON ci.work_id=w.id
GROUP BY w.id,c.name;
COMMIT;
