export type User = { id: string; name: string; email: string; role: "admin"|"manager"|"operator" };

export type Client = {
  id: string; name: string; document?: string; phone?: string; email?: string; address?: string; notes?: string;
};

export type Supplier = Client;

export type Product = {
  id: string; sku?: string; name: string; unit: string;
  quantity: string; minimum_stock: string; average_cost: string;
  low_stock: boolean; stock_value: string;
};

export type Work = {
  id: string; client_id?: string; client_name?: string; name: string; description?: string;
  status: "budget"|"approved"|"in_progress"|"finished"|"cancelled";
  contracted_value: string; planned_cost: string; actual_cost: string;
  start_date?: string; end_date?: string;
};

export type Purchase = {
  id: string; supplier_id?: string; supplier_name?: string; invoice_number?: string;
  purchase_date: string; status: "draft"|"posted"|"cancelled"; total: string; notes?: string;
};
