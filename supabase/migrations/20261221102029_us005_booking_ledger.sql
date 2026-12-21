-- LAB-5 / T-001: certifications, lab_groups, credit_ledger, activity_log, RPC create_booking.
-- Additive and repeatable. No DROP TABLE, TRUNCATE or DELETE.
-- Writes happen only through create_booking, called with the service role.

create extension if not exists btree_gist;

create table if not exists public.certifications (
  user_id text not null references public.profiles (user_id),
  category text not null,
  granted_on date not null,
  expires_on date not null,
  primary key (user_id, category, granted_on)
);

create table if not exists public.lab_groups (
  group_id text primary key,
  name text not null,
  monthly_credits int not null
);

create table if not exists public.credit_ledger (
  entry_id text primary key,
  group_id text not null references public.lab_groups (group_id),
  period text not null,
  entry_type text not null check (entry_type in ('Allocation', 'Debit', 'Refund', 'Adjustment')),
  amount int not null,
  booking_id text null references public.bookings (booking_id),
  created_at timestamptz not null default now()
);

create index if not exists credit_ledger_group_period_idx
  on public.credit_ledger (group_id, period);

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id text null,
  actor_role text null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  request_id text null
);

alter table public.certifications enable row level security;
alter table public.lab_groups enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.activity_log enable row level security;

revoke all on table public.certifications from anon, authenticated;
revoke all on table public.lab_groups from anon, authenticated;
revoke all on table public.credit_ledger from anon, authenticated;
revoke all on table public.activity_log from anon, authenticated;

grant select on table public.certifications to authenticated;
grant select on table public.lab_groups to authenticated;
grant select on table public.credit_ledger to authenticated;

grant select, insert, update, delete on table public.certifications to service_role;
grant select, insert, update, delete on table public.lab_groups to service_role;
grant select, insert, update, delete on table public.credit_ledger to service_role;
grant select, insert, update, delete on table public.activity_log to service_role;

-- Policies map the signed-in user through profiles.auth_user_id = auth.uid(); never user_id to auth.uid().
drop policy if exists credit_ledger_select_own_group on public.credit_ledger;
create policy credit_ledger_select_own_group on public.credit_ledger
  for select to authenticated
  using (
    group_id in (
      select p.group_id from public.profiles p where p.auth_user_id = auth.uid()
    )
  );

drop policy if exists lab_groups_select_own_group on public.lab_groups;
create policy lab_groups_select_own_group on public.lab_groups
  for select to authenticated
  using (
    group_id in (
      select p.group_id from public.profiles p where p.auth_user_id = auth.uid()
    )
  );

drop policy if exists certifications_select_own on public.certifications;
create policy certifications_select_own on public.certifications
  for select to authenticated
  using (
    user_id in (
      select p.user_id from public.profiles p where p.auth_user_id = auth.uid()
    )
  );

-- activity_log: no authenticated policy and no authenticated grant; read through server routes only.

-- Seed fixtures (shared, read-only for tests).
insert into public.lab_groups (group_id, name, monthly_credits) values
  ('G-BIO', 'Bio Imaging Group', 400),
  ('G-CHEM', 'Analytical Chemistry Group', 250),
  ('G-PHYS', 'Optics and Photonics Group', 30)
on conflict do nothing;

insert into public.certifications (user_id, category, granted_on, expires_on)
select v.user_id, v.category, v.granted_on::date, v.expires_on::date
from (
  values
    ('U-01', 'Imaging', '2025-01-15', '2027-01-14'),
    ('U-01', 'Chromatography', '2025-03-01', '2027-02-28'),
    ('U-02', 'Imaging', '2024-01-31', '2026-01-31'),
    ('U-03', 'Chromatography', '2025-06-01', '2027-05-31'),
    ('U-03', 'Spectrometry', '2025-06-01', '2027-05-31'),
    ('U-07', 'Imaging', '2025-09-01', '2027-08-31')
) as v (user_id, category, granted_on, expires_on)
where exists (select 1 from public.profiles p where p.user_id = v.user_id)
on conflict do nothing;

insert into public.credit_ledger (entry_id, group_id, period, entry_type, amount, booking_id, created_at)
select v.entry_id, v.group_id, v.period, v.entry_type, v.amount, v.booking_id, v.created_at::timestamptz
from (
  values
    ('L-01', 'G-BIO',  '2026-03', 'Allocation',  400, null,      '2026-03-01T00:00:00Z'),
    ('L-02', 'G-CHEM', '2026-03', 'Allocation',  250, null,      '2026-03-01T00:00:00Z'),
    ('L-03', 'G-PHYS', '2026-03', 'Allocation',   30, null,      '2026-03-01T00:00:00Z'),
    ('L-04', 'G-CHEM', '2026-02', 'Allocation',  250, null,      '2026-02-01T00:00:00Z'),
    ('L-05', 'G-BIO',  '2026-03', 'Debit',       -36, 'BK-1001', '2026-03-01T09:00:00Z'),
    ('L-06', 'G-BIO',  '2026-03', 'Debit',       -18, 'BK-1002', '2026-03-01T09:10:00Z'),
    ('L-07', 'G-BIO',  '2026-03', 'Debit',        -6, 'BK-1004', '2026-03-01T09:20:00Z'),
    ('L-08', 'G-CHEM', '2026-03', 'Debit',       -20, 'BK-1003', '2026-03-01T10:00:00Z'),
    ('L-09', 'G-CHEM', '2026-03', 'Debit',       -30, 'BK-1007', '2026-03-01T10:05:00Z'),
    ('L-10', 'G-CHEM', '2026-03', 'Debit',       -30, 'BK-1008', '2026-03-01T10:06:00Z'),
    ('L-11', 'G-CHEM', '2026-03', 'Debit',       -20, 'BK-1009', '2026-03-01T10:07:00Z'),
    ('L-12', 'G-CHEM', '2026-02', 'Debit',        -3, 'BK-1005', '2026-02-20T10:00:00Z'),
    ('L-13', 'G-PHYS', '2026-03', 'Debit',       -12, 'BK-1006', '2026-03-01T11:00:00Z')
) as v (entry_id, group_id, period, entry_type, amount, booking_id, created_at)
where v.booking_id is null
   or exists (select 1 from public.bookings b where b.booking_id = v.booking_id)
on conflict do nothing;

-- create_booking: one transaction writes the booking, the Debit ledger row and the activity_log row.
-- Errors are raised as exceptions whose message is the API error code.
create or replace function public.create_booking(
  p_user_id text,
  p_equipment_id text,
  p_start timestamptz,
  p_end timestamptz,
  p_credits int,
  p_idempotency_key text,
  p_request_hash text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group text;
  v_status text;
  v_requires_cert boolean;
  v_category text;
  v_period text;
  v_balance int;
  v_existing record;
  v_booking_id text;
begin
  select p.group_id into v_group from public.profiles p where p.user_id = p_user_id;
  if v_group is null then
    raise exception 'FORBIDDEN_ROLE';
  end if;

  -- Per-group lock first: concurrent bookings of one group cannot both pass the balance check.
  perform pg_advisory_xact_lock(hashtext('credit_ledger:' || v_group));

  -- Replay lookup.
  if p_idempotency_key is not null then
    select b.booking_id, b.equipment_id, b.user_id, b.group_id, b.start_at, b.end_at,
           b.status::text as status, b.credits, b.request_hash
      into v_existing
      from public.bookings b
     where b.user_id = p_user_id and b.idempotency_key = p_idempotency_key;
    if found then
      if v_existing.request_hash is distinct from p_request_hash then
        raise exception 'IDEMPOTENCY_KEY_REUSED';
      end if;
      return jsonb_build_object(
        'replay', true,
        'booking', jsonb_build_object(
          'bookingId', v_existing.booking_id,
          'equipmentId', v_existing.equipment_id,
          'userId', v_existing.user_id,
          'groupId', v_existing.group_id,
          'start', v_existing.start_at,
          'end', v_existing.end_at,
          'status', v_existing.status,
          'credits', v_existing.credits
        )
      );
    end if;
  end if;

  select e.status, e.requires_cert, e.category
    into v_status, v_requires_cert, v_category
    from public.equipment e where e.equipment_id = p_equipment_id;
  if not found then
    raise exception 'EQUIPMENT_UNAVAILABLE';
  end if;
  if v_status <> 'Available' then
    raise exception 'EQUIPMENT_UNAVAILABLE';
  end if;

  if v_requires_cert then
    if not exists (
      select 1 from public.certifications c
       where c.user_id = p_user_id
         and c.category = v_category
         and c.granted_on <= (p_start at time zone 'UTC')::date
         and c.expires_on >= (p_start at time zone 'UTC')::date
    ) then
      raise exception 'CERT_REQUIRED';
    end if;
  end if;

  -- Same month rule as the quote: the booking's start month in UTC.
  v_period := to_char(p_start at time zone 'UTC', 'YYYY-MM');
  select coalesce(sum(l.amount), 0) into v_balance
    from public.credit_ledger l
   where l.group_id = v_group and l.period = v_period;
  if v_balance < p_credits then
    raise exception 'INSUFFICIENT_CREDITS';
  end if;

  v_booking_id := 'BK-' || replace(gen_random_uuid()::text, '-', '');

  begin
    insert into public.bookings
      (booking_id, equipment_id, user_id, group_id, start_at, end_at, status, credits,
       idempotency_key, request_hash)
    values
      (v_booking_id, p_equipment_id, p_user_id, v_group, p_start, p_end, 'Confirmed', p_credits,
       p_idempotency_key, p_request_hash);
  exception
    when exclusion_violation then
      raise exception 'SLOT_CONFLICT';
  end;

  insert into public.credit_ledger (entry_id, group_id, period, entry_type, amount, booking_id)
  values ('L-' || replace(gen_random_uuid()::text, '-', ''), v_group, v_period, 'Debit',
          -p_credits, v_booking_id);

  insert into public.activity_log (actor_id, actor_role, action, entity_type, entity_id, request_id)
  values (p_user_id, 'Researcher', 'booking.create', 'booking', v_booking_id, p_request_id);

  return jsonb_build_object(
    'replay', false,
    'booking', jsonb_build_object(
      'bookingId', v_booking_id,
      'equipmentId', p_equipment_id,
      'userId', p_user_id,
      'groupId', v_group,
      'start', p_start,
      'end', p_end,
      'status', 'Confirmed',
      'credits', p_credits
    )
  );
end;
$$;

revoke all on function public.create_booking(text, text, timestamptz, timestamptz, int, text, text, text)
  from public, anon, authenticated;
grant execute on function public.create_booking(text, text, timestamptz, timestamptz, int, text, text, text)
  to service_role;
