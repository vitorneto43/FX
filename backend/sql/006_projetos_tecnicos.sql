BEGIN;

CREATE TABLE IF NOT EXISTS technical_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL
    CHECK (category IN ('glass','aluminum','acm','facade','structural','architectural','other')),
  description TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','awaiting_review','approved','rejected','superseded')),
  revision VARCHAR(30) NOT NULL DEFAULT 'R00',
  project_date DATE NOT NULL DEFAULT CURRENT_DATE,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technical_project_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES technical_projects(id) ON DELETE CASCADE,
  file_name VARCHAR(220) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  file_data TEXT NOT NULL,
  revision VARCHAR(30) NOT NULL DEFAULT 'R00',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technical_project_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES technical_projects(id) ON DELETE CASCADE,
  code VARCHAR(60),
  environment VARCHAR(160),
  part_type VARCHAR(120) NOT NULL,
  material VARCHAR(120) NOT NULL,
  width NUMERIC(12,2),
  height NUMERIC(12,2),
  thickness VARCHAR(40),
  color VARCHAR(80),
  quantity NUMERIC(14,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit VARCHAR(20) NOT NULL DEFAULT 'un',
  processing TEXT,
  hardware TEXT,
  opening_direction VARCHAR(80),
  parking_side VARCHAR(80),
  notes TEXT,
  generated_material_id UUID REFERENCES work_operational_materials(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technical_project_history (
  id BIGSERIAL PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES technical_projects(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(180) NOT NULL,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_technical_projects_work
  ON technical_projects(work_id,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_technical_project_files_project
  ON technical_project_files(project_id,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_technical_project_parts_project
  ON technical_project_parts(project_id);

CREATE OR REPLACE VIEW technical_project_summary AS
SELECT
  p.id,
  p.work_id,
  p.supplier_id,
  p.name,
  p.category,
  p.status,
  p.revision,
  p.project_date,
  p.created_at,
  w.work_number,
  w.name AS work_name,
  c.name AS client_name,
  s.name AS supplier_name,
  COUNT(DISTINCT f.id)::int AS file_count,
  COUNT(DISTINCT part.id)::int AS part_count,
  COALESCE(SUM(
    CASE
      WHEN part.width IS NOT NULL AND part.height IS NOT NULL
      THEN (part.width * part.height / 1000000.0) * part.quantity
      ELSE 0
    END
  ),0)::numeric(14,3) AS total_area_m2
FROM technical_projects p
JOIN works w ON w.id=p.work_id
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN suppliers s ON s.id=p.supplier_id
LEFT JOIN technical_project_files f ON f.project_id=p.id
LEFT JOIN technical_project_parts part ON part.project_id=p.id
GROUP BY p.id,w.work_number,w.name,c.name,s.name;

COMMIT;
