-- ຖານຂໍ້ມູນ ເຮົາອາສາ ໃນ Supabase (PostgreSQL)
-- ທຸກຢ່າງຢູ່ໃນ schema "houseasa" ເຊິ່ງບໍ່ເປີດອອກ API. ເຊີບເວີເຂົ້າໄດ້ທາງດຽວ: function hs_* ທີ່ກວດກຸນແຈກ່ອນທຸກເທື່ອ.
-- ໃນຖານຂໍ້ມູນເກັບສະເພາະ sha256 ຂອງກຸນແຈ (ຕາຕະລາງ houseasa.keys), ບໍ່ເກັບກຸນແຈຈິງ.
create schema if not exists houseasa;
revoke all on schema houseasa from public, anon, authenticated;

create sequence if not exists houseasa.ver_seq;
create table if not exists houseasa.docs (
  tbl text not null, id text collate "C" not null,
  ver bigint not null default nextval('houseasa.ver_seq'),   -- 0 = ຄັດລອກມາຈາກ Firestore ແລະ ຍັງບໍ່ຖືກແກ້
  rec jsonb not null default '{}'::jsonb, bin bytea, updated_at timestamptz not null default now(),
  primary key (tbl, id)
);
create table if not exists houseasa.keys (hash text primary key, note text, created_at timestamptz not null default now());
create table if not exists houseasa.state (key text primary key, val text, at timestamptz not null default now());
alter table houseasa.docs enable row level security;
alter table houseasa.keys enable row level security;
alter table houseasa.state enable row level security;

create or replace function houseasa.key_ok() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from houseasa.keys k where k.hash = encode(sha256(convert_to(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-houseasa-key', ''), 'UTF8')), 'hex'))
$$;
create or replace function houseasa.guard() returns void language plpgsql stable security definer set search_path = '' as $$
begin if not houseasa.key_ok() then raise exception 'houseasa_denied' using errcode = '42501'; end if; end $$;

create or replace function public.hs_state() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('registered', exists (select 1 from houseasa.keys), 'ok', houseasa.key_ok(),
    'migrated', case when houseasa.key_ok() then (select val from houseasa.state where key = 'migrated') end)
$$;
create or replace function public.hs_list(t text, after text, lim int) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform houseasa.guard();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'ver', d.ver::text, 'rec', d.rec, 'bin', encode(d.bin, 'base64')) order by d.id), '[]'::jsonb)
    from (select * from houseasa.docs x where x.tbl = t and x.id > after order by x.id limit least(lim, 5000)) d);
end $$;
create or replace function public.hs_get(t text, i text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform houseasa.guard();
  return (select jsonb_build_object('id', d.id, 'ver', d.ver::text, 'rec', d.rec, 'bin', encode(d.bin, 'base64')) from houseasa.docs d where d.tbl = t and d.id = i);
end $$;
create or replace function public.hs_create(t text, i text, r jsonb, b text) returns text language plpgsql security definer set search_path = '' as $$
declare v bigint; begin perform houseasa.guard();
  insert into houseasa.docs (tbl, id, rec, bin) values (t, i, r, decode(b, 'base64')) on conflict do nothing returning ver into v;
  return v::text;                                            -- null = ມີ ID ນີ້ແລ້ວ
end $$;
create or replace function public.hs_update(t text, i text, p jsonb, v text) returns text language plpgsql security definer set search_path = '' as $$
declare n bigint; begin perform houseasa.guard();
  update houseasa.docs d set rec = d.rec || p, ver = nextval('houseasa.ver_seq'), updated_at = now()
    where d.tbl = t and d.id = i and (coalesce(v, '') = '' or d.ver::text = v) returning d.ver into n;
  return n::text;                                            -- null = ບໍ່ມີ ຫຼື ຖືກແກ້ໂດຍຄົນອື່ນ
end $$;
create or replace function public.hs_remove(t text, i text) returns void language plpgsql security definer set search_path = '' as $$
begin perform houseasa.guard(); delete from houseasa.docs d where d.tbl = t and d.id = i; end $$;
-- ຍ້າຍຂໍ້ມູນ: ທັບສະເພາະແຖວທີ່ຍັງບໍ່ຖືກແກ້ໃນ Supabase (ver = 0)
create or replace function public.hs_import(rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare n int; begin perform houseasa.guard();
  insert into houseasa.docs as d (tbl, id, ver, rec, bin)
    select x ->> 't', x ->> 'id', 0, x -> 'rec', decode(x ->> 'bin', 'base64') from jsonb_array_elements(rows) x
    on conflict (tbl, id) do update set rec = excluded.rec, bin = excluded.bin, updated_at = now() where d.ver = 0;
  get diagnostics n = row_count; return n;
end $$;
create or replace function public.hs_migrated(note text) returns void language plpgsql security definer set search_path = '' as $$
begin perform houseasa.guard(); insert into houseasa.state (key, val) values ('migrated', note) on conflict (key) do nothing; end $$;

-- ທາງເຂົ້າຜ່ານ Edge Function "houseasa": ກຸນແຈສຸ່ມທີ່ມີແຕ່ເຊີບເວີ ແລະ function ນັ້ນອ່ານໄດ້
insert into houseasa.state (key, val) values ('gateway', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (key) do nothing;
create or replace function public.hs_gateway() returns text language plpgsql stable security definer set search_path = '' as $$
begin perform houseasa.guard(); return (select val from houseasa.state where key = 'gateway'); end $$;
create or replace function public.hs_gateway_edge() returns text language sql stable security definer set search_path = '' as $$ select val from houseasa.state where key = 'gateway' $$;
revoke all on function public.hs_gateway_edge() from public, anon, authenticated;
grant execute on function public.hs_gateway_edge() to service_role;

do $$ declare f text; begin
  foreach f in array array['hs_state()', 'hs_list(text,text,int)', 'hs_get(text,text)', 'hs_create(text,text,jsonb,text)', 'hs_update(text,text,jsonb,text)', 'hs_remove(text,text)', 'hs_import(jsonb)', 'hs_migrated(text)', 'hs_gateway()'] loop
    execute format('revoke all on function public.%s from public, authenticated', f);
    execute format('grant execute on function public.%s to anon', f);
  end loop;
end $$;
revoke all on all functions in schema houseasa from public, anon, authenticated;

-- ---------- ຕາຕະລາງສຳລັບເບິ່ງ ແລະ ເຮັດລາຍງານ (ເລືອກ schema houseasa ໃນ Table Editor). ບໍ່ມີລະຫັດຜ່ານ ----------
create or replace view houseasa.members with (security_invoker = true) as select (rec ->> 'ID')::int id, rec ->> 'FullName' full_name, rec ->> 'OrgName' organisation, rec ->> 'UserType' type, rec ->> 'Province' province, rec ->> 'District' district, rec ->> 'Phone' phone, rec ->> 'Gender' gender, rec ->> 'Age' age, rec ->> 'HelpModes' help_modes, rec ->> 'DocStatus' document, rec ->> 'Status' status, rec ->> 'CreatedAt' joined from houseasa.docs where tbl = 'Users' and rec ->> 'Status' is distinct from 'Deleted';
create or replace view houseasa.requests with (security_invoker = true) as select (rec ->> 'ID')::int id, rec ->> 'Status' status, rec ->> 'Topic' topic, rec ->> 'HelpMode' mode, rec ->> 'Province' province, rec ->> 'District' district, rec ->> 'Date' date, rec ->> 'Time' time, rec ->> 'RequesterName' requester, rec ->> 'VolunteerName' volunteer, rec ->> 'CreatedAt' created, rec ->> 'CompletedAt' completed from houseasa.docs where tbl = 'Requests';
create or replace view houseasa.volunteer_hours with (security_invoker = true) as select (rec ->> 'ID')::int id, rec ->> 'VolunteerID' volunteer_id, rec ->> 'Hours' hours, rec ->> 'Mode' mode, rec ->> 'Province' province, rec ->> 'Date' date, rec ->> 'Confirmed' confirmed from houseasa.docs where tbl = 'Service';
create or replace view houseasa.announcements with (security_invoker = true) as select (rec ->> 'ID')::int id, rec ->> 'Kind' kind, rec ->> 'Title' title, rec ->> 'Province' province, rec ->> 'Place' place, rec ->> 'StartDate' start_date, rec ->> 'Status' status, rec ->> 'OrgID' org_id, rec ->> 'CreatedAt' created from houseasa.docs where tbl = 'Notices';
revoke all on all tables in schema houseasa from public, anon, authenticated;
