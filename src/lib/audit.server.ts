import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";
import type { UserRole } from "@/lib/roles";

export async function writeAudit(input: {
  actorId: string;
  actorName: string;
  actorRole: UserRole | string;
  action: string;
  detail?: string;
}): Promise<void> {
  const sql = await getSql();
  await sql`
    insert into audit_log (id, actor_id, actor_name, actor_role, action, detail)
    values (
      ${randomBytes(12).toString("base64url")},
      ${input.actorId},
      ${input.actorName.slice(0, 160)},
      ${String(input.actorRole).slice(0, 80)},
      ${input.action.slice(0, 160)},
      ${(input.detail ?? "").slice(0, 500)}
    )
  `;
}

export type AuditRow = {
  id: string;
  at: string;
  actorName: string;
  actorRole: string;
  action: string;
  detail: string;
};

export async function listAudit(limit = 80): Promise<AuditRow[]> {
  const sql = await getSql();
  const rows = await sql<{
    id: string;
    at: string;
    actor_name: string;
    actor_role: string;
    action: string;
    detail: string;
  }>`
    select id, at::text as at, actor_name, actor_role, action, detail
    from audit_log
    order by at desc
    limit ${Math.min(200, Math.max(1, limit))}
  `;
  return rows.map((row) => ({
    id: row.id,
    at: String(row.at ?? ""),
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    detail: row.detail,
  }));
}

export type ActivityCategory = "" | "sikkerhed" | "brugere" | "hjemmeside" | "kampe" | "betaling";
export type ActivityRow = AuditRow & { category: Exclude<ActivityCategory, "">; kind: "audit" | "billing" };

/**
 * Samlet log: admin-handlinger (audit_log) + betalingshændelser (billing_events),
 * med kategori, søgning og "hent flere" (før et tidspunkt).
 */
export async function listActivity(input: { category: ActivityCategory; query: string; before: string; limit: number; withBilling: boolean }): Promise<ActivityRow[]> {
  const sql = await getSql();
  const q = input.query.trim().slice(0, 80);
  const before = input.before && !Number.isNaN(Date.parse(input.before)) ? input.before : null;
  const limit = Math.min(200, Math.max(10, input.limit));
  const rows = await sql.query<{ id: string; at: string; name: string; role: string; action: string; detail: string; cat: string; kind: string }>(
    `
    with a as (
      select id, at, actor_name as name, actor_role as role, action, detail, 'audit' as kind,
        case
          when action like 'Sikkerhed:%' then 'sikkerhed'
          when action like 'Hjemmeside:%' or action = 'Ændrede indstillinger' then 'hjemmeside'
          when action ~* '(rabatkode|revolut)' then 'betaling'
          when action ~* '(kamp|turnering|regelsæt|resultat|score|spiller)' then 'kampe'
          else 'brugere'
        end as cat
      from audit_log
    ),
    b as (
      select 'b' || e.id::text as id, e.created_at as at, coalesce(nullif(p.venue_name, ''), u.email, '') as name, '' as role,
        e.kind as action, e.detail, 'billing' as kind, 'betaling' as cat
      from billing_events e left join profiles p on p.user_id = e.user_id left join "user" u on u.id = e.user_id
      where $5::boolean
    )
    select id, at::text as at, name, role, action, detail, cat, kind from (select * from a union all select * from b) x
    where ($1::text = '' or cat = $1::text)
      and ($2::text = '' or action ilike '%' || $2::text || '%' or name ilike '%' || $2::text || '%' or detail ilike '%' || $2::text || '%')
      and ($3::timestamptz is null or at < $3::timestamptz)
    order by at desc
    limit $4::int
    `,
    [input.category, q, before, limit, input.withBilling],
  );
  return rows.map((r) => ({
    id: r.id,
    at: String(r.at ?? ""),
    actorName: r.name ?? "",
    actorRole: r.role ?? "",
    action: r.action,
    detail: r.detail ?? "",
    category: (["sikkerhed", "brugere", "hjemmeside", "kampe", "betaling"].includes(r.cat) ? r.cat : "brugere") as ActivityRow["category"],
    kind: r.kind === "billing" ? "billing" : "audit",
  }));
}
