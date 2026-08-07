BEGIN;

-- FX v15 — Financeiro Integrado por Obra
-- A Obra continua sendo o centro. Compras da v12 entram automaticamente
-- no custo comprometido, sem duplicar lançamento financeiro.

CREATE TABLE IF NOT EXISTS work_financial_profiles_v15 (
  work_id UUID PRIMARY KEY REFERENCES works(id) ON DELETE CASCADE,
  contract_value NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(contract_value >= 0),
  expected_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(expected_cost >= 0),
  notes TEXT,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS work_financial_entries_v15 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  entry_type VARCHAR(16) NOT NULL CHECK(entry_type IN ('revenue','expense')),
  category VARCHAR(40) NOT NULL DEFAULT 'other',
  description VARCHAR(220) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK(amount > 0),
  status VARCHAR(16) NOT NULL DEFAULT 'planned'
    CHECK(status IN ('planned','paid','cancelled')),
  due_at DATE,
  paid_at DATE,
  payment_method VARCHAR(40),
  reference VARCHAR(160),
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_financial_entries_v15_work
  ON work_financial_entries_v15(work_id,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_work_financial_entries_v15_due_status
  ON work_financial_entries_v15(status,due_at);

CREATE OR REPLACE VIEW work_financial_summary_v15 AS
WITH entries AS (
  SELECT
    work_id,
    COALESCE(SUM(amount) FILTER (WHERE entry_type='revenue' AND status<>'cancelled'),0) revenue_entries,
    COALESCE(SUM(amount) FILTER (WHERE entry_type='revenue' AND status='paid'),0) revenue_received,
    COALESCE(SUM(amount) FILTER (WHERE entry_type='expense' AND status<>'cancelled'),0) other_cost_committed,
    COALESCE(SUM(amount) FILTER (WHERE entry_type='expense' AND status='paid'),0) other_cost_paid,
    COALESCE(SUM(amount) FILTER (
      WHERE status='planned' AND due_at IS NOT NULL AND due_at<CURRENT_DATE
    ),0) overdue_amount,
    COUNT(*) FILTER (
      WHERE status='planned' AND due_at IS NOT NULL AND due_at<CURRENT_DATE
    )::int overdue_entries
  FROM work_financial_entries_v15
  GROUP BY work_id
),
purchases AS (
  SELECT
    work_id,
    COALESCE(SUM(total) FILTER (WHERE status<>'cancelled'),0) purchase_cost_committed,
    COALESCE(SUM(total) FILTER (WHERE status='received'),0) purchase_cost_received
  FROM work_purchase_summary_v12
  GROUP BY work_id
)
SELECT
  w.id work_id,
  w.work_number,
  w.name work_name,
  w.client_id,
  c.name client_name,
  w.flow_stage,
  COALESCE(fp.contract_value,0)::numeric(14,2) contract_value,
  COALESCE(fp.expected_cost,0)::numeric(14,2) expected_cost,
  COALESCE(e.revenue_entries,0)::numeric(14,2) revenue_entries,
  COALESCE(e.revenue_received,0)::numeric(14,2) revenue_received,
  GREATEST(COALESCE(fp.contract_value,0)-COALESCE(e.revenue_received,0),0)::numeric(14,2) receivable_balance,
  COALESCE(p.purchase_cost_committed,0)::numeric(14,2) purchase_cost_committed,
  COALESCE(p.purchase_cost_received,0)::numeric(14,2) purchase_cost_received,
  COALESCE(e.other_cost_committed,0)::numeric(14,2) other_cost_committed,
  COALESCE(e.other_cost_paid,0)::numeric(14,2) other_cost_paid,
  (COALESCE(p.purchase_cost_committed,0)+COALESCE(e.other_cost_committed,0))::numeric(14,2) total_cost_committed,
  (COALESCE(p.purchase_cost_received,0)+COALESCE(e.other_cost_paid,0))::numeric(14,2) total_cost_paid,
  (COALESCE(fp.contract_value,0)-COALESCE(p.purchase_cost_committed,0)-COALESCE(e.other_cost_committed,0))::numeric(14,2) projected_result,
  CASE WHEN COALESCE(fp.contract_value,0)>0
    THEN ROUND(((COALESCE(fp.contract_value,0)-COALESCE(p.purchase_cost_committed,0)-COALESCE(e.other_cost_committed,0))
      / fp.contract_value)*100,2)
    ELSE NULL END projected_margin_percent,
  (COALESCE(e.revenue_received,0)-COALESCE(p.purchase_cost_received,0)-COALESCE(e.other_cost_paid,0))::numeric(14,2) cash_result,
  COALESCE(e.overdue_amount,0)::numeric(14,2) overdue_amount,
  COALESCE(e.overdue_entries,0)::int overdue_entries,
  fp.notes finance_notes,
  fp.updated_at finance_updated_at
FROM works w
LEFT JOIN clients c ON c.id=w.client_id
LEFT JOIN work_financial_profiles_v15 fp ON fp.work_id=w.id
LEFT JOIN entries e ON e.work_id=w.id
LEFT JOIN purchases p ON p.work_id=w.id;

COMMIT;
