BEGIN;

-- FX v14 — Indicadores Operacionais
-- Metas simples para leitura gerencial. Não cria BI paralelo:
-- apenas parametriza os indicadores calculados sobre as Obras.

CREATE TABLE IF NOT EXISTS operational_indicator_settings_v14 (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK(id=1),
  stalled_days_target INTEGER NOT NULL DEFAULT 3 CHECK(stalled_days_target >= 1),
  purchase_delay_days_target INTEGER NOT NULL DEFAULT 1 CHECK(purchase_delay_days_target >= 0),
  schedule_horizon_days INTEGER NOT NULL DEFAULT 14 CHECK(schedule_horizon_days BETWEEN 1 AND 90),
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO operational_indicator_settings_v14(id)
VALUES(1)
ON CONFLICT(id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_work_stage_history_v14_stage_date
  ON work_stage_history(work_id,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_work_purchase_v14_expected_status
  ON work_purchase_requests_v12(expected_at,status);

CREATE INDEX IF NOT EXISTS idx_schedule_v14_start_status
  ON work_schedule_events_v13(start_at,status);

COMMIT;
