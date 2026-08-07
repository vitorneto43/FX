BEGIN;

-- FX v10 — Laudo Técnico Mobile
-- Todo laudo pertence a uma Obra. Nenhum dado operacional é duplicado fora da obra.

CREATE TABLE IF NOT EXISTS work_technical_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL UNIQUE REFERENCES works(id) ON DELETE CASCADE,
  report_number VARCHAR(40),
  inspection_date DATE,
  inspector_name VARCHAR(160),
  property_contact VARCHAR(160),
  property_condition TEXT,
  diagnosis TEXT,
  recommendation TEXT,
  execution_notes TEXT,
  conclusion TEXT,
  client_name_at_signature VARCHAR(160),
  client_approved BOOLEAN,
  client_signature_at TIMESTAMPTZ,
  technician_name_at_signature VARCHAR(160),
  technician_signature_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','in_progress','ready','approved','closed')),
  finalized_at TIMESTAMPTZ,
  finalized_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_technical_report_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES work_technical_reports(id) ON DELETE CASCADE,
  item_key VARCHAR(100) NOT NULL,
  label VARCHAR(220) NOT NULL,
  category VARCHAR(80) NOT NULL DEFAULT 'Inspeção',
  position INTEGER NOT NULL DEFAULT 0,
  result VARCHAR(20) CHECK(result IS NULL OR result IN ('ok','attention','na')),
  notes TEXT,
  checked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(report_id,item_key)
);

CREATE INDEX IF NOT EXISTS idx_work_technical_reports_work ON work_technical_reports(work_id);
CREATE INDEX IF NOT EXISTS idx_work_technical_reports_status ON work_technical_reports(status);
CREATE INDEX IF NOT EXISTS idx_work_technical_report_items_report ON work_technical_report_items(report_id,category,position);

-- Um rascunho por obra existente. O número usa o work_number quando disponível.
INSERT INTO work_technical_reports(work_id,report_number,status)
SELECT w.id, 'LT-' || COALESCE(NULLIF(w.work_number,''),LEFT(w.id::text,8)), 'draft'
FROM works w
ON CONFLICT(work_id) DO NOTHING;

-- Checklist técnico padrão: snapshot por laudo. Pode ser ampliado depois sem alterar laudos antigos.
INSERT INTO work_technical_report_items(report_id,item_key,label,category,position)
SELECT r.id,x.item_key,x.label,x.category,x.position
FROM work_technical_reports r
CROSS JOIN (VALUES
 ('structure','Estrutura e fixações','Estrutura',10),
 ('profiles','Perfis, trilhos e acabamentos','Estrutura',20),
 ('glass','Vidros: integridade, tipo e espessura','Vidros',30),
 ('rollers','Roldanas e componentes móveis','Ferragens',40),
 ('locks','Fechaduras, puxadores e travas','Ferragens',50),
 ('sealing','Silicone, vedação e estanqueidade','Vedação',60),
 ('alignment','Prumo, nível e alinhamento','Funcionamento',70),
 ('movement','Abertura, fechamento e deslizamento','Funcionamento',80),
 ('safety','Condições gerais de segurança','Segurança',90),
 ('environment','Condições do local de instalação','Ambiente',100)
) AS x(item_key,label,category,position)
ON CONFLICT(report_id,item_key) DO NOTHING;

COMMIT;
