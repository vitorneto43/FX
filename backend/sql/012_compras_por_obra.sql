BEGIN;

-- FX v12 — Compras por Obra
-- Fluxo: falta na obra -> solicitação -> pedido -> recebimento -> estoque.

CREATE TABLE IF NOT EXISTS work_purchase_requests_v12 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  request_number BIGSERIAL UNIQUE,
  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','requested','quoted','ordered','partial','received','cancelled')),
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  requested_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  ordered_at TIMESTAMPTZ,
  expected_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  supplier_reference VARCHAR(160),
  freight NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(freight >= 0),
  discount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(discount >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_purchase_requests_v12_work
  ON work_purchase_requests_v12(work_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_work_purchase_requests_v12_status
  ON work_purchase_requests_v12(status,expected_at);

CREATE TABLE IF NOT EXISTS work_purchase_items_v12 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_request_id UUID NOT NULL REFERENCES work_purchase_requests_v12(id) ON DELETE CASCADE,
  inventory_item_id UUID NOT NULL REFERENCES inventory_items_v11(id) ON DELETE RESTRICT,
  reservation_id UUID REFERENCES work_stock_reservations(id) ON DELETE SET NULL,
  description VARCHAR(220),
  quantity NUMERIC(14,3) NOT NULL CHECK(quantity > 0),
  received_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK(received_quantity >= 0),
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK(unit_price >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(purchase_request_id,inventory_item_id)
);

CREATE INDEX IF NOT EXISTS idx_work_purchase_items_v12_request
  ON work_purchase_items_v12(purchase_request_id);
CREATE INDEX IF NOT EXISTS idx_work_purchase_items_v12_inventory
  ON work_purchase_items_v12(inventory_item_id);

CREATE TABLE IF NOT EXISTS work_purchase_receipts_v12 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_request_id UUID NOT NULL REFERENCES work_purchase_requests_v12(id) ON DELETE CASCADE,
  purchase_item_id UUID NOT NULL REFERENCES work_purchase_items_v12(id) ON DELETE CASCADE,
  quantity NUMERIC(14,3) NOT NULL CHECK(quantity > 0),
  unit_cost NUMERIC(14,2),
  reference VARCHAR(160),
  notes TEXT,
  received_by UUID REFERENCES users(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_work_purchase_receipts_v12_request
  ON work_purchase_receipts_v12(purchase_request_id,received_at DESC);

CREATE OR REPLACE VIEW work_purchase_summary_v12 AS
SELECT
  p.id,
  p.work_id,
  p.request_number,
  p.status,
  p.supplier_id,
  s.name supplier_name,
  p.requested_at,
  p.ordered_at,
  p.expected_at,
  p.received_at,
  p.supplier_reference,
  p.freight,
  p.discount,
  p.notes,
  COUNT(i.id)::int item_count,
  COALESCE(SUM(i.quantity*i.unit_price),0)::numeric(14,2) subtotal,
  (COALESCE(SUM(i.quantity*i.unit_price),0)+p.freight-p.discount)::numeric(14,2) total,
  COALESCE(SUM(i.quantity),0)::numeric(14,3) ordered_quantity,
  COALESCE(SUM(i.received_quantity),0)::numeric(14,3) received_quantity,
  p.created_at,
  p.updated_at
FROM work_purchase_requests_v12 p
LEFT JOIN suppliers s ON s.id=p.supplier_id
LEFT JOIN work_purchase_items_v12 i ON i.purchase_request_id=p.id
GROUP BY p.id,s.name;

CREATE OR REPLACE VIEW work_purchase_item_summary_v12 AS
SELECT
  i.*,
  inv.name inventory_name,
  inv.unit,
  GREATEST(i.quantity-i.received_quantity,0)::numeric(14,3) pending_quantity
FROM work_purchase_items_v12 i
JOIN inventory_items_v11 inv ON inv.id=i.inventory_item_id;

COMMIT;
