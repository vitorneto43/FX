BEGIN;

CREATE TABLE IF NOT EXISTS technical_project_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES technical_projects(id) ON DELETE CASCADE,
  revision_code VARCHAR(30) NOT NULL,
  title VARCHAR(180),
  description TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','awaiting_review','approved','rejected','superseded')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, revision_code)
);

CREATE TABLE IF NOT EXISTS technical_project_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES technical_projects(id) ON DELETE CASCADE,
  revision_id UUID REFERENCES technical_project_revisions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  comment TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','resolved')),
  resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technical_project_hotspots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES technical_projects(id) ON DELETE CASCADE,
  file_id UUID REFERENCES technical_project_files(id) ON DELETE CASCADE,
  revision_id UUID REFERENCES technical_project_revisions(id) ON DELETE CASCADE,
  part_id UUID REFERENCES technical_project_parts(id) ON DELETE SET NULL,
  label VARCHAR(120),
  x_percent NUMERIC(7,4) NOT NULL CHECK (x_percent >= 0 AND x_percent <= 100),
  y_percent NUMERIC(7,4) NOT NULL CHECK (y_percent >= 0 AND y_percent <= 100),
  width_percent NUMERIC(7,4) CHECK (width_percent >= 0 AND width_percent <= 100),
  height_percent NUMERIC(7,4) CHECK (height_percent >= 0 AND height_percent <= 100),
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE technical_project_files
  ADD COLUMN IF NOT EXISTS revision_id UUID REFERENCES technical_project_revisions(id) ON DELETE SET NULL;

ALTER TABLE technical_project_parts
  ADD COLUMN IF NOT EXISTS revision_id UUID REFERENCES technical_project_revisions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS drawing_reference VARCHAR(120),
  ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual','visual','imported'));

CREATE INDEX IF NOT EXISTS idx_project_revisions_project
  ON technical_project_revisions(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_comments_project
  ON technical_project_comments(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_hotspots_project
  ON technical_project_hotspots(project_id, file_id);

INSERT INTO technical_project_revisions
  (project_id, revision_code, title, description, status, created_by, approved_by, approved_at, created_at)
SELECT
  p.id,
  p.revision,
  'Revisão inicial',
  p.description,
  p.status,
  p.created_by,
  p.approved_by,
  p.approved_at,
  p.created_at
FROM technical_projects p
WHERE NOT EXISTS (
  SELECT 1
  FROM technical_project_revisions r
  WHERE r.project_id=p.id AND r.revision_code=p.revision
);

CREATE OR REPLACE VIEW technical_project_engineering_summary AS
SELECT
  p.id,
  p.work_id,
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
  COUNT(DISTINCT r.id)::int AS revision_count,
  COUNT(DISTINCT f.id)::int AS file_count,
  COUNT(DISTINCT part.id)::int AS part_count,
  COUNT(DISTINCT h.id)::int AS hotspot_count,
  COUNT(DISTINCT cm.id) FILTER (WHERE cm.status='open')::int AS open_comment_count,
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
LEFT JOIN technical_project_revisions r ON r.project_id=p.id
LEFT JOIN technical_project_files f ON f.project_id=p.id
LEFT JOIN technical_project_parts part ON part.project_id=p.id
LEFT JOIN technical_project_hotspots h ON h.project_id=p.id
LEFT JOIN technical_project_comments cm ON cm.project_id=p.id
GROUP BY p.id,w.work_number,w.name,c.name,s.name;

COMMIT;
