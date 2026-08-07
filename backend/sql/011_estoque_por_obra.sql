BEGIN;

-- FX v11 — Estoque por Obra
-- Ledger simples e auditável. A Obra é sempre o centro da reserva/consumo.

CREATE TABLE IF NOT EXISTS inventory_items_v11 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  name VARCHAR(180) NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'un',
  min_stock NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK(min_stock >= 0),
  location VARCHAR(120),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_inventory_items_v11_product
  ON inventory_items_v11(product_id) WHERE product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_items_v11_name ON inventory_items_v11(name);

CREATE TABLE IF NOT EXISTS work_stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_id UUID NOT NULL REFERENCES works(id) ON DELETE CASCADE,
  inventory_item_id UUID NOT NULL REFERENCES inventory_items_v11(id) ON DELETE RESTRICT,
  required_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK(required_quantity >= 0),
  reserved_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK(reserved_quantity >= 0),
  consumed_quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK(consumed_quantity >= 0),
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(work_id,inventory_item_id)
);

CREATE INDEX IF NOT EXISTS idx_work_stock_reservations_work ON work_stock_reservations(work_id);
CREATE INDEX IF NOT EXISTS idx_work_stock_reservations_item ON work_stock_reservations(inventory_item_id);

CREATE TABLE IF NOT EXISTS inventory_movements_v11 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inventory_item_id UUID NOT NULL REFERENCES inventory_items_v11(id) ON DELETE RESTRICT,
  work_id UUID REFERENCES works(id) ON DELETE SET NULL,
  reservation_id UUID REFERENCES work_stock_reservations(id) ON DELETE SET NULL,
  movement_type VARCHAR(24) NOT NULL CHECK(movement_type IN ('entry','consume','return','output','adjustment_in','adjustment_out')),
  quantity NUMERIC(14,3) NOT NULL CHECK(quantity > 0),
  unit_cost NUMERIC(14,2),
  reference VARCHAR(160),
  notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_v11_item ON inventory_movements_v11(inventory_item_id,created_at);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_v11_work ON inventory_movements_v11(work_id,created_at);

CREATE OR REPLACE VIEW inventory_balance_v11 AS
SELECT
  i.id,
  i.product_id,
  i.name,
  i.unit,
  i.min_stock,
  i.location,
  i.active,
  COALESCE(SUM(CASE
    WHEN m.movement_type IN ('entry','return','adjustment_in') THEN m.quantity
    WHEN m.movement_type IN ('consume','output','adjustment_out') THEN -m.quantity
    ELSE 0 END),0)::numeric(14,3) AS on_hand,
  COALESCE((SELECT SUM(r.reserved_quantity) FROM work_stock_reservations r WHERE r.inventory_item_id=i.id),0)::numeric(14,3) AS reserved,
  (COALESCE(SUM(CASE
    WHEN m.movement_type IN ('entry','return','adjustment_in') THEN m.quantity
    WHEN m.movement_type IN ('consume','output','adjustment_out') THEN -m.quantity
    ELSE 0 END),0)
   - COALESCE((SELECT SUM(r.reserved_quantity) FROM work_stock_reservations r WHERE r.inventory_item_id=i.id),0))::numeric(14,3) AS available
FROM inventory_items_v11 i
LEFT JOIN inventory_movements_v11 m ON m.inventory_item_id=i.id
GROUP BY i.id;

CREATE OR REPLACE VIEW work_stock_summary_v11 AS
SELECT
  r.id,
  r.work_id,
  r.inventory_item_id,
  i.name,
  i.unit,
  i.location,
  r.required_quantity,
  r.reserved_quantity,
  r.consumed_quantity,
  GREATEST(r.required_quantity-r.reserved_quantity-r.consumed_quantity,0)::numeric(14,3) AS missing_quantity,
  b.on_hand,
  b.available,
  r.notes,
  r.updated_at
FROM work_stock_reservations r
JOIN inventory_items_v11 i ON i.id=r.inventory_item_id
JOIN inventory_balance_v11 b ON b.id=i.id;

COMMIT;
