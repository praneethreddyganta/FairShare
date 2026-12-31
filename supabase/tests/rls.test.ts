// Runs schema.sql in an in-process Postgres (PGlite) with stubbed Supabase auth,
// then checks the access rules as different users.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const db = new PGlite();
const U = {
  A: "00000000-0000-0000-0000-00000000000a",
  B: "00000000-0000-0000-0000-00000000000b",
  C: "00000000-0000-0000-0000-00000000000c",
  D: "00000000-0000-0000-0000-00000000000d",
  SAI: "00000000-0000-0000-0000-0000000005a1",
  E: "00000000-0000-0000-0000-00000000000e",
  X: "00000000-0000-0000-0000-0000000000f1",
};

/** run sql as an authenticated user (RLS applies) */
async function as<T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []) {
  await db.exec(`select set_config('test.uid','${uid}',false); set role authenticated;`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec(`reset role;`);
  }
}
const fails = async (uid: string, sql: string, params: unknown[] = []) => {
  let err: unknown = null;
  try {
    await as(uid, sql, params);
  } catch (e) {
    err = e;
  }
  return err;
};

/** true if the statement errors OR touches no rows */
const blocked = async (uid: string, sql: string, params: unknown[] = []) => {
  try {
    return (await as(uid, sql, params)).length === 0;
  } catch {
    return true;
  }
};

let gid: string;
let code: string;
const mid: Record<string, string> = {};

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
  `);
  await db.exec(readFileSync(path.join(__dirname, "../schema.sql"), "utf8"));
  // no manual grants here: schema.sql must grant what the app needs by itself
  for (const [k, id] of Object.entries(U)) {
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id,
      `${k.toLowerCase()}@gmail.com`,
      JSON.stringify({ full_name: k }),
    ]);
  }
  gid = (await as<{ create_group: string }>(U.A, `select create_group('Flat 4B', '₹')`))[0].create_group;
  code = (await as<{ code: string }>(U.A, `select code from group_invites where group_id = $1`, [gid]))[0].code;
  // B, C, D join and get approved by head A
  for (const u of ["B", "C", "D"] as const) {
    await as(U[u], `select join_group($1)`, [code]);
    const [m] = await as<{ id: string }>(U.A, `select id from members where user_id = $1 and group_id = $2`, [U[u], gid]);
    await as(U.A, `select approve_member($1)`, [m.id]);
  }
  for (const u of ["A", "B", "C", "D"] as const) {
    const [m] = await as<{ id: string }>(U.A, `select id from members where user_id = $1 and group_id = $2`, [U[u], gid]);
    mid[u] = m.id;
  }
});

describe("members of the group", () => {
  it("can add purchases and logs for anyone, and see them", async () => {
    const [item] = await as<{ id: string }>(U.B, `select id from items where group_id = $1`, [gid]);
    await as(U.B, `insert into purchases (group_id,item_id,qty,amount,paid_by,created_by) values ($1,$2,30,24000,$3,$4)`, [gid, item.id, mid.C, mid.B]);
    await as(U.D, `insert into logs (group_id,item_id,member_id,qty,entered_by) values ($1,$2,$3,5,$4)`, [gid, item.id, mid.A, mid.D]);
    expect((await as(U.A, `select 1 from purchases where group_id=$1`, [gid])).length).toBe(1);
    expect((await as(U.A, `select 1 from logs where group_id=$1`, [gid])).length).toBe(1);
  });

  it("undo = soft delete, redo = restore, both are audited", async () => {
    const [l] = await as<{ id: string }>(U.C, `select id from logs where group_id=$1`, [gid]);
    await as(U.C, `update logs set deleted_at = now() where id=$1`, [l.id]);
    await as(U.C, `update logs set deleted_at = null where id=$1`, [l.id]);
    const acts = await as<{ action: string }>(U.A, `select action from audit_log where row_id=$1 order by id`, [l.id]);
    expect(acts.map((a) => a.action)).toEqual(["insert", "delete", "restore"]);
  });

  it("cannot move a row to another group or hard-delete it", async () => {
    const [l] = await as<{ id: string }>(U.A, `select id from logs where group_id=$1`, [gid]);
    expect(await fails(U.A, `update logs set group_id = gen_random_uuid() where id=$1`, [l.id])).toBeTruthy();
    expect(await blocked(U.A, `delete from logs where id=$1 returning id`, [l.id])).toBe(true);
  });

  it("cannot read the invite code or approve people (head only)", async () => {
    expect(await as(U.B, `select code from group_invites`)).toEqual([]);
    expect(await fails(U.B, `select regenerate_invite($1)`, [gid])).toBeTruthy();
  });

  it("can log with an entered_by that is not themselves? -> no", async () => {
    const [item] = await as<{ id: string }>(U.B, `select id from items where group_id = $1`, [gid]);
    expect(
      await fails(U.B, `insert into logs (group_id,item_id,member_id,qty,entered_by) values ($1,$2,$3,1,$4)`, [gid, item.id, mid.A, mid.A]),
    ).toBeTruthy();
  });
});

describe("Sai (outsider using the invite link)", () => {
  it("is only pending after joining and sees no group data", async () => {
    await as(U.SAI, `select join_group($1)`, [code]);
    const mine = await as<{ status: string }>(U.SAI, `select status from members where user_id=$1`, [U.SAI]);
    expect(mine).toEqual([{ status: "pending" }]);
    expect((await as(U.SAI, `select * from members where group_id=$1`, [gid])).length).toBe(1); // only himself
    expect(await as(U.SAI, `select * from purchases`)).toEqual([]);
    expect(await as(U.SAI, `select * from logs`)).toEqual([]);
    expect(await as(U.SAI, `select * from audit_log`)).toEqual([]);
    expect(await as(U.SAI, `select * from group_invites`)).toEqual([]);
  });

  it("cannot write, self-approve or self-promote", async () => {
    const [item] = await as<{ id: string }>(U.A, `select id from items where group_id = $1`, [gid]);
    expect(await fails(U.SAI, `insert into logs (group_id,item_id,member_id,qty,entered_by) values ($1,$2,$3,1,$3)`, [gid, item.id, mid.A])).toBeTruthy();
    expect(await blocked(U.SAI, `update members set status='active' where user_id=$1 returning id`, [U.SAI])).toBe(true);
    expect(await fails(U.SAI, `insert into members (group_id,user_id,display_name,status) values ($1,$2,'Sai','active')`, [gid, U.SAI])).toBeTruthy();
    const [m] = await as<{ id: string }>(U.A, `select id from members where user_id=$1`, [U.SAI]);
    expect(await fails(U.SAI, `select approve_member($1)`, [m.id])).toBeTruthy();
    expect(await fails(U.B, `select approve_member($1)`, [m.id])).toBeTruthy(); // regular member can't either
  });

  it("gets access only after the head approves", async () => {
    const [m] = await as<{ id: string }>(U.A, `select id from members where user_id=$1`, [U.SAI]);
    await as(U.A, `select approve_member($1)`, [m.id]);
    expect((await as(U.SAI, `select * from purchases where group_id=$1`, [gid])).length).toBe(1);
  });

  it("is cut off again when removed; history stays", async () => {
    const [m] = await as<{ id: string }>(U.A, `select id from members where user_id=$1`, [U.SAI]);
    await as(U.A, `select remove_member($1)`, [m.id]);
    expect(await as(U.SAI, `select * from purchases`)).toEqual([]);
    expect(await fails(U.SAI, `select join_group($1)`, ["nope"])).toBeTruthy();
  });
});

describe("invite regeneration", () => {
  it("kills the old code and drops pending requests, keeps members", async () => {
    await as(U.E, `select join_group($1)`, [code]); // E pending
    const newCode = (await as<{ regenerate_invite: string }>(U.A, `select regenerate_invite($1)`, [gid]))[0].regenerate_invite;
    expect(newCode).not.toBe(code);
    expect(await as(U.E, `select * from members where user_id=$1`, [U.E])).toEqual([]);
    expect(await fails(U.X, `select join_group($1)`, [code])).toBeTruthy();
    expect((await as(U.B, `select * from purchases where group_id=$1`, [gid])).length).toBe(1);
  });
});

describe("isolation between groups", () => {
  it("another group cannot see or reference this group's data", async () => {
    const g2 = (await as<{ create_group: string }>(U.X, `select create_group('Other flat')`))[0].create_group;
    expect(await as(U.X, `select * from purchases where group_id=$1`, [gid])).toEqual([]);
    const [it2] = await as<{ id: string }>(U.X, `select id from items where group_id=$1`, [g2]);
    const [mx] = await as<{ id: string }>(U.X, `select id from members where group_id=$1`, [g2]);
    // writing into g2 but pointing at g1's member violates the composite FK
    expect(await fails(U.X, `insert into purchases (group_id,item_id,qty,amount,paid_by,created_by) values ($1,$2,1,1,$3,$4)`, [g2, it2.id, mid.A, mx.id])).toBeTruthy();
    // writing straight into g1 is blocked by RLS
    const [it1] = await as<{ id: string }>(U.A, `select id from items where group_id=$1`, [gid]);
    expect(await fails(U.X, `insert into purchases (group_id,item_id,qty,amount,paid_by,created_by) values ($1,$2,1,1,$3,$3)`, [gid, it1.id, mid.A])).toBeTruthy();
  });
});

describe("head rules and add-by-email", () => {
  it("head cannot leave while others remain; transfer then leave works", async () => {
    expect(await fails(U.A, `select leave_group($1)`, [gid])).toBeTruthy();
    await as(U.A, `select transfer_head($1,$2)`, [gid, mid.B]);
    expect(await fails(U.A, `select regenerate_invite($1)`, [gid])).toBeTruthy(); // A no longer head
    // A has to settle up before leaving
    await db.exec(`insert into settlements (group_id, settled_by) values ('${gid}', '${mid.A}');
      update logs set settlement_id = (select id from settlements limit 1) where group_id = '${gid}';
      update purchases set settlement_id = (select id from settlements limit 1) where group_id = '${gid}';`);
    await as(U.A, `select leave_group($1)`, [gid]);
    await as(U.B, `select regenerate_invite($1)`, [gid]); // B is head now
  });

  it("add by Gmail: approved at once, linked when that person signs up", async () => {
    await as(U.B, `select add_member_by_email($1,'Newbie','newbie@gmail.com')`, [gid]);
    const id = "00000000-0000-0000-0000-0000000000f9";
    await db.query(`insert into auth.users (id,email,raw_user_meta_data) values ($1,'newbie@gmail.com','{"full_name":"Newbie"}')`, [id]);
    expect((await as(id, `select * from purchases where group_id=$1`, [gid])).length).toBe(1);
  });

  it("a name-only member (no account) can be added by any active member", async () => {
    await as(U.C, `insert into members (group_id,display_name) values ($1,'Guest Guy')`, [gid]);
    expect((await as(U.D, `select * from members where display_name='Guest Guy'`)).length).toBe(1);
  });
});
describe("settling up", () => {
  it("a second settle from the same stale screen is rejected, stock is not doubled", async () => {
    const g = (await as<{ create_group: string }>(U.X, `select create_group('Settle flat')`))[0].create_group;
    const [me] = await as<{ id: string }>(U.X, `select id from members where group_id=$1`, [g]);
    const [item] = await as<{ id: string }>(U.X, `select id from items where group_id=$1`, [g]);
    const [p] = await as<{ id: string }>(U.X, `insert into purchases (group_id,item_id,qty,amount,paid_by,created_by) values ($1,$2,30,24000,$3,$3) returning id`, [g, item.id, me.id]);
    const [l] = await as<{ id: string }>(U.X, `insert into logs (group_id,item_id,member_id,qty,entered_by) values ($1,$2,$3,10,$3) returning id`, [g, item.id, me.id]);
    const carry = JSON.stringify([{ item_id: item.id, qty: 20, amount: 16000, paid_by: me.id, purchased_at: new Date().toISOString() }]);
    const call = `select apply_settlement($1,$2::uuid[],'[]',$3)`;
    await as(U.X, call, [g, [p.id, l.id], carry]);
    expect(await fails(U.X, call, [g, [p.id, l.id], carry])).toBeTruthy();
    const [s] = await as<{ n: number }>(U.X, `select sum(qty)::int n from purchases where group_id=$1 and settlement_id is null`, [g]);
    expect(s.n).toBe(20);
    // the leftover is marked, so it never counts as a new purchase in the price history
    const rows = await as<{ qty: number; carried: boolean }>(U.X, `select qty, carried from purchases where group_id=$1 order by qty`, [g]);
    expect(rows).toEqual([{ qty: 20, carried: true }, { qty: 30, carried: false }]);
  });
});

describe("linking a Gmail to a name-only member", () => {
  it("keeps the same member row, so their history follows them", async () => {
    const [guest] = await as<{ id: string }>(U.B, `select id from members where display_name='Guest Guy'`);
    expect(await fails(U.C, `select link_member_email($1,'guest@gmail.com')`, [guest.id])).toBeTruthy(); // head only
    await as(U.B, `select link_member_email($1,' Guest@gmail.com ')`, [guest.id]);
    const id = "00000000-0000-0000-0000-0000000000fa";
    await db.query(`insert into auth.users (id,email) values ($1,'guest@gmail.com')`, [id]);
    expect(await as(id, `select id from members where user_id=$1`, [id])).toEqual([{ id: guest.id }]);
  });

  it("links at once if the account already exists, and refuses a taken Gmail", async () => {
    await as(U.B, `insert into members (group_id,display_name) values ($1,'Old Timer'), ($1,'Copycat')`, [gid]);
    const [old] = await as<{ id: string }>(U.B, `select id from members where display_name='Old Timer'`);
    const [copy] = await as<{ id: string }>(U.B, `select id from members where display_name='Copycat'`);
    await as(U.B, `select link_member_email($1,'e@gmail.com')`, [old.id]);
    expect(await as(U.E, `select id from members where user_id=$1`, [U.E])).toEqual([{ id: old.id }]);
    expect(await fails(U.B, `select link_member_email($1,'e@gmail.com')`, [copy.id])).toBeTruthy();
  });
});

describe("notifications and reactions", () => {
  const save = `select save_push_subscription($1,'p','a')`;

  it("a device belongs to whoever signed in on it last, and only they see it", async () => {
    await as(U.B, save, ["https://push/1"]);
    await as(U.C, save, ["https://push/1"]);
    expect(await as(U.B, `select * from push_subscriptions`)).toEqual([]);
    expect((await as(U.C, `select * from push_subscriptions`)).length).toBe(1);
    expect(await blocked(U.B, `delete from push_subscriptions returning endpoint`)).toBe(true);
    expect(await fails(U.B, `insert into push_subscriptions values ('https://push/2',$1,'p','a')`, [U.C])).toBeTruthy();
  });

  it("people change only their own switches, and nobody reads the sent list", async () => {
    await as(U.B, `insert into notification_prefs (user_id, reminder) values ($1, false)`, [U.B]);
    expect(await fails(U.B, `insert into notification_prefs (user_id) values ($1)`, [U.C])).toBeTruthy();
    expect(await as(U.C, `select * from notification_prefs`)).toEqual([]);
    expect(await fails(U.B, `select * from notifications_sent`)).toBeTruthy();
  });

  it("members react as themselves only; outsiders see nothing", async () => {
    const [l] = await as<{ id: string }>(U.B, `select id from logs where group_id=$1`, [gid]);
    const add = `insert into reactions (group_id,target_id,member_id,emoji) values ($1,$2,$3,'👍')`;
    await as(U.B, add, [gid, l.id, mid.B]);
    expect(await fails(U.B, add, [gid, l.id, mid.C])).toBeTruthy();
    expect(await as(U.X, `select * from reactions`)).toEqual([]);
    expect(await blocked(U.C, `delete from reactions returning emoji`)).toBe(true);
    expect((await as(U.B, `delete from reactions returning emoji`)).length).toBe(1);
  });

  it("the server role can read what it needs and record what it sent", async () => {
    await db.exec(`set role service_role`);
    try {
      for (const t of ["groups", "members", "items", "purchases", "logs", "notification_prefs", "push_subscriptions"]) {
        await db.query(`select * from ${t} limit 1`);
      }
      await db.query(`insert into notifications_sent (key) values ('k')`);
    } finally {
      await db.exec(`reset role`);
    }
  });

  it("lets you rename only yourself", async () => {
    await as(U.B, `select rename_me($1, '  Bee  ')`, [gid]);
    expect((await as(U.C, `select display_name from members where id=$1`, [mid.B]))[0].display_name).toBe("Bee");
    expect(await fails(U.SAI, `select rename_me($1, 'x')`, [gid])).toBeTruthy();
    expect(await fails(U.B, `select rename_me($1, '   ')`, [gid])).toBeTruthy();
    expect(await blocked(U.B, `update members set display_name='x' where id=$1 returning id`, [mid.A])).toBe(true);
  });

  it("lets you tag only yourself; not even the head tags others", async () => {
    await as(U.C, `select set_tag($1, ' Egg monster ')`, [mid.C]);
    expect((await as(U.B, `select tag from members where id=$1`, [mid.C]))[0].tag).toBe("Egg monster");
    expect(await fails(U.C, `select set_tag($1, 'x')`, [mid.B])).toBeTruthy();
    expect(await fails(U.B, `select set_tag($1, 'x')`, [mid.C])).toBeTruthy(); // not even the head
    expect(await fails(U.SAI, `select set_tag($1, 'x')`, [mid.C])).toBeTruthy();
    expect(await fails(U.C, `select set_tag($1, repeat('x', 31))`, [mid.C])).toBeTruthy();
    await as(U.B, `insert into members (group_id,display_name) values ($1,'No Phone')`, [gid]);
    const [guest] = await as<{ id: string }>(U.B, `select id from members where display_name='No Phone'`);
    expect(await fails(U.C, `select set_tag($1, 'x')`, [guest.id])).toBeTruthy();
    expect(await fails(U.B, `select set_tag($1, 'x')`, [guest.id])).toBeTruthy();
    await as(U.C, `select set_tag($1, '')`, [mid.C]);
    expect((await as(U.B, `select tag from members where id=$1`, [mid.C]))[0].tag).toBeNull();
  });

  it("adding a Gmail again does not rename that person", async () => {
    await as(U.B, `select add_member_by_email($1,'First','twice@gmail.com')`, [gid]);
    await as(U.B, `select add_member_by_email($1,'Renamed','twice@gmail.com')`, [gid]);
    expect((await as(U.B, `select display_name from members where email='twice@gmail.com'`))[0].display_name).toBe("First");
  });

  it("keeps people in the flat until their eggs are settled", async () => {
    await db.exec(`update logs set settlement_id = null, deleted_at = null; update purchases set settlement_id = null;`);
    const item = (await as<{ id: string }>(U.B, `select id from items where group_id=$1`, [gid]))[0].id;
    await as(U.C, `insert into logs (group_id,item_id,member_id,qty,entered_by) values ($1,$2,$3,1,$3)`, [gid, item, mid.C]);
    expect(String(await fails(U.C, `select leave_group($1)`, [gid]))).toContain("settle up first");
    expect(String(await fails(U.B, `select remove_member($1)`, [mid.C]))).toContain("settle up first");
    expect(await fails(U.C, `select require_settled($1)`, [mid.C])).toBeTruthy(); // internal only
    await db.exec(`insert into settlements (group_id, settled_by) values ('${gid}', '${mid.B}');
      update logs set settlement_id = (select id from settlements limit 1);
      update purchases set settlement_id = (select id from settlements limit 1);`);
    // leftover stock carried over by the settle-up does not hold anyone back
    await db.exec(`insert into purchases (group_id,item_id,qty,amount,paid_by,created_by,carried)
      values ('${gid}', '${item}', 3, 2400, '${mid.C}', '${mid.B}', true);`);
    await as(U.C, `select leave_group($1)`, [gid]);
  });

  it("lets only the head set duties; anyone raises a ticket, raiser or head closes it", async () => {
    const add = `insert into duties (group_id,name,member_ids) values ($1,'Cooking',array[$2]::uuid[])`;
    expect(await fails(U.C, add, [gid, mid.D])).toBeTruthy();
    await as(U.B, add, [gid, mid.D]); // B is head
    expect((await as(U.D, `select name from duties where group_id=$1`, [gid])).length).toBe(1);
    expect(await as(U.SAI, `select * from duties`)).toEqual([]);
    expect(await blocked(U.D, `delete from duties returning id`)).toBe(true);
    const raise = `insert into tickets (group_id,duty_name,member_id,raised_by,day) values ($1,'Cooking',$2,$3,'2026-12-31') returning id`;
    expect(await fails(U.D, raise, [gid, mid.D, mid.B])).toBeTruthy(); // not in someone else's name
    const [t] = await as<{ id: string }>(U.D, raise, [gid, mid.B, mid.D]);
    const close = `update tickets set closed_at = now() where id=$1 returning id`;
    expect(await fails(U.D, `update tickets set note='x' where id=$1`, [t.id])).toBeTruthy();
    const [c] = await as<{ id: string }>(U.D, raise, [gid, mid.D, mid.D]);
    expect((await as(U.B, close, [c.id])).length).toBe(1); // head
    expect((await as(U.D, close, [t.id])).length).toBe(1); // raiser
    const [u] = await as<{ id: string }>(U.B, raise, [gid, mid.D, mid.B]);
    expect(await blocked(U.D, close, [u.id])).toBe(true); // the person it is about cannot
  });
});
