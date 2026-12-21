export type Group = { id: string; name: string; currency: string };
export type Item = { id: string; group_id: string; name: string; unit: string };

export type Member = {
  id: string;
  group_id: string;
  user_id: string | null;
  display_name: string;
  email: string | null;
  role: "head" | "member";
  status: "pending" | "active" | "rejected" | "left";
};

export type PurchaseRow = {
  id: string;
  group_id: string;
  item_id: string;
  qty: number;
  amount: number;
  paid_by: string;
  purchased_at: string;
  created_by: string;
  created_at: string;
  deleted_at: string | null;
  settlement_id: string | null;
};

export type LogRow = {
  id: string;
  group_id: string;
  item_id: string;
  member_id: string;
  qty: number;
  eaten_at: string;
  entered_by: string;
  created_at: string;
  deleted_at: string | null;
  settlement_id: string | null;
};

export type AuditRow = {
  id: number;
  actor_member: string | null;
  table_name: string;
  row_id: string;
  action: string;
  old_row: Record<string, unknown> | null;
  new_row: Record<string, unknown> | null;
  at: string;
};
