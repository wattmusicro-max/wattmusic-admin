-- WattMusic – export STRUCTURĂ Supabase (tabele, coloane, funcții/RPC, reguli RLS, triggere).
-- Doar citește. Se rulează în Supabase → SQL Editor; rezultatul (o singură celulă de text) se salvează în
-- Drive → „WattMusic – Backup admin (privat)” → schema-supabase_AAAA-LL-ZZ.sql.
-- Se reface după orice schimbare de structură (tabel nou, funcție nouă) și oricum o dată pe lună.
with
t as (
  select string_agg(format(
    E'create table if not exists public.%I (\n%s\n);\nalter table public.%I enable row level security;',
    c.relname,
    (select string_agg(format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
              case when a.attnotnull then ' not null' else '' end,
              coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '')), E',\n' order by a.attnum)
       from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
    c.relname), E'\n\n' order by c.relname) s
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
),
k as (
  select string_agg(format('alter table public.%I add constraint %I %s;', c.relname, con.conname, pg_get_constraintdef(con.oid)), E'\n') s
  from pg_constraint con join pg_class c on c.oid = con.conrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
),
i as (
  select string_agg(indexdef || ';', E'\n') s from pg_indexes where schemaname = 'public'
),
f as (
  select string_agg(pg_get_functiondef(p.oid) || ';', E'\n\n') s
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'
),
g as (
  select string_agg(format('grant execute on function public.%I(%s) to %s;', p.proname, pg_get_function_identity_arguments(p.oid), r.rolname), E'\n') s
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  cross join (select rolname from pg_roles where rolname in ('anon','authenticated')) r
  where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege(r.rolname, p.oid, 'execute')
),
pol as (
  select string_agg(format(E'create policy %I on public.%I as %s for %s to %s%s%s;',
    policyname, tablename, permissive, cmd, array_to_string(roles, ', '),
    coalesce(E'\n  using (' || qual || ')', ''), coalesce(E'\n  with check (' || with_check || ')', '')), E'\n\n') s
  from pg_policies where schemaname = 'public'
),
tr as (
  select string_agg(pg_get_triggerdef(tg.oid) || ';', E'\n') s
  from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and not tg.tgisinternal
)
select concat_ws(E'\n\n',
  '-- WattMusic schema export ' || now()::text,
  '-- 1. TABELE', t.s, '-- 2. CHEI ȘI CONSTRÂNGERI', k.s, '-- 3. INDECȘI', i.s,
  '-- 4. FUNCȚII (RPC)', f.s, '-- 5. DREPTURI PE FUNCȚII', g.s,
  '-- 6. REGULI RLS', pol.s, '-- 7. TRIGGERE', tr.s) as schema_sql
from t, k, i, f, g, pol, tr;
