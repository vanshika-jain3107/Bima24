-- 0001_init.sql — Bima24 Initial Schema with RLS
create extension if not exists pgcrypto;

-- Agent profile and preferences (one row per auth user)
create table public.profiles (
  agent_id          uuid primary key references auth.users(id) on delete cascade,
  display_name      text not null default '',
  whatsapp_number   text,                         -- 10 digits, India; server prefixes 91
  language          text not null default 'hinglish' check (language in ('hi','hinglish','en')),
  alert_time        time not null default '09:00', -- IST local time for alarm and daily report
  created_at        timestamptz not null default now()
);

create table public.policies (
  id              uuid primary key default gen_random_uuid(),
  agent_id        uuid not null references auth.users(id) on delete cascade,
  client_id       uuid not null,                   -- idempotency key generated on device
  vehicle_number  text,                            -- normalized, e.g. RJ14CA1234; null for non-motor
  insurer_name    text not null,
  policy_type     text not null,                   -- e.g. 'Comprehensive','Third Party','Health','Fire'
  start_date      date not null,
  renewal_date    date not null,
  client_name     text not null,
  client_phone    text,                            -- 10 digits
  reference_name  text,                            -- sub-agent / reference
  status          text not null default 'active' check (status in ('active','renewed','lapsed','cancelled')),
  source          text not null default 'manual' check (source in ('manual','pdf','photo','notebook','voice')),
  audit_flags     jsonb not null default '[]'::jsonb,  -- warnings the agent accepted
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint policies_dates_chk check (renewal_date > start_date),
  constraint policies_phone_chk check (client_phone is null or client_phone ~ '^[6-9][0-9]{9}$'),
  constraint policies_idem unique (agent_id, client_id)
);

create index policies_agent_renewal_idx on public.policies (agent_id, renewal_date) where status = 'active';
create index policies_vehicle_idx       on public.policies (agent_id, vehicle_number);
create index policies_client_name_idx   on public.policies (agent_id, lower(client_name));

-- One active policy per vehicle per agent (duplicate guard also enforced here)
create unique index policies_one_active_vehicle
  on public.policies (agent_id, vehicle_number)
  where status = 'active' and vehicle_number is not null;

-- Daily WhatsApp report log: makes the job idempotent and debuggable
create table public.report_log (
  id             uuid primary key default gen_random_uuid(),
  agent_id       uuid not null references auth.users(id) on delete cascade,
  report_date    date not null,                    -- the renewal date the report is for (IST)
  policy_count   int  not null,
  status         text not null check (status in ('sent','failed','skipped_empty')),
  error_code     text,
  wa_message_id  text,
  created_at     timestamptz not null default now(),
  unique (agent_id, report_date)
);

-- updated_at trigger
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger policies_touch before update on public.policies
  for each row execute function public.touch_updated_at();

-- Row Level Security
alter table public.profiles   enable row level security;
alter table public.policies   enable row level security;
alter table public.report_log enable row level security;

create policy profiles_own on public.profiles
  for all using (agent_id = auth.uid()) with check (agent_id = auth.uid());
create policy policies_own on public.policies
  for all using (agent_id = auth.uid()) with check (agent_id = auth.uid());
create policy report_log_read_own on public.report_log
  for select using (agent_id = auth.uid());   -- writes only via service role

-- Auto-create profile on signup
create or replace function public.handle_new_user() returns trigger language plpgsql security definer as $$
begin insert into public.profiles (agent_id) values (new.id) on conflict do nothing; return new; end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Table Grants for Supabase API roles
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all routines in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;

alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on routines to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
