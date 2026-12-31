export type Group = { id: string; name: string; currency: string };
export type Item = { id: string; group_id: string; name: string; unit: string };

export type Member = {
  id: string;
  group_id: string;
  user_id: string | null;
  display_name: string;
  tag?: string | null;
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
  /** leftover stock re-entered by a settlement, not a real purchase */
  carried?: boolean;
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

export type Duty = { id: string; group_id: string; name: string; mode: "fixed" | "weekly" | "daily"; member_ids: string[]; start_on: string };
export type Ticket = {
  id: string;
  group_id: string;
  duty_name: string;
  member_id: string;
  raised_by: string;
  day: string;
  note: string | null;
  created_at: string;
  closed_at: string | null;
};
export type ReactionRow = { target_id: string; member_id: string; emoji: string };
export type Prefs = { activity: boolean; low_stock: boolean; reminder: boolean; meme?: "off" | "te" | "en" | "hi" };
