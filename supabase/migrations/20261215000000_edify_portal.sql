-- EDIFY client portal storage. Run once in the EDIFY Supabase project (SQL editor or `supabase db push`).
-- Everything is named edify_* so it can never collide with another product's tables or buckets.
-- Only the server (service role) reads or writes. RLS is on with no policies, so the public anon key gets nothing.

create table if not exists public.edify_portal_records (
  key        text primary key,                 -- clients/<id>, emails/<email>, jobs/<clientId>/<id>, uploads/<clientId>/<id>
  kind       text not null,                    -- clients | emails | jobs | uploads
  client_id  text,
  data       jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists edify_portal_records_kind_idx   on public.edify_portal_records (kind);
create index if not exists edify_portal_records_client_idx on public.edify_portal_records (client_id);
create index if not exists edify_portal_records_key_like   on public.edify_portal_records (key text_pattern_ops);

create or replace function public.edify_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists edify_portal_records_touch on public.edify_portal_records;
create trigger edify_portal_records_touch before update on public.edify_portal_records
  for each row execute function public.edify_touch_updated_at();

alter table public.edify_portal_records enable row level security;
revoke all on public.edify_portal_records from anon, authenticated;
grant all on public.edify_portal_records to service_role;

-- Read-only view for the Supabase table editor: one row per client.
create or replace view public.edify_clients with (security_invoker = true) as
select
  data->>'id'                         as id,
  data->>'company'                    as company,
  data->>'name'                       as owner,
  data->>'email'                      as email,
  (data->'deposit'->>'paid')::boolean as deposit_paid,
  data->'agreement'->>'status'        as agreement,
  jsonb_array_length(coalesce(data->'files', '[]'::jsonb)) as files,
  data->'scorecard'->>'status'        as scorecard,
  data->'day1'->>'at'                 as day1_at,
  coalesce((data->>'archived')::boolean, false) as archived,
  (data->>'createdAt')::timestamptz   as created_at,
  updated_at
from public.edify_portal_records
where kind = 'clients';
revoke all on public.edify_clients from anon, authenticated;
grant select on public.edify_clients to service_role;

-- Private bucket for .esx / scorecard uploads (stored as 3 MB chunks). 50 MB per object cap.
insert into storage.buckets (id, name, public, file_size_limit)
values ('edify-portal-files', 'edify-portal-files', false, 52428800)
on conflict (id) do update set public = false;
