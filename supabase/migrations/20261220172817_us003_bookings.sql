-- LAB-3 / T-002: bookings table with overlap exclusion, RLS, grants and seed rows (additive only).

create extension if not exists btree_gist;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'booking_status') then
    create type public.booking_status as enum ('Confirmed', 'Cancelled', 'NeedsReschedule');
  end if;
end
$$;

create table if not exists public.bookings (
  booking_id text primary key,
  equipment_id text not null references public.equipment (equipment_id),
  user_id text not null references public.profiles (user_id),
  group_id text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status public.booking_status not null default 'Confirmed',
  credits int not null,
  idempotency_key text null,
  request_hash text null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  constraint bookings_end_after_start check (end_at > start_at),
  constraint bookings_no_overlap_confirmed exclude using gist (
    equipment_id with =,
    tstzrange(start_at, end_at) with &&
  ) where (status = 'Confirmed')
);

create unique index if not exists bookings_user_idempotency_key_uq
  on public.bookings (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists bookings_equipment_start_idx
  on public.bookings (equipment_id, start_at);

alter table public.bookings enable row level security;

revoke all on table public.bookings from anon, authenticated;
grant select on table public.bookings to authenticated;
grant select, insert, update, delete on table public.bookings to service_role;

-- bookings.user_id is the text profile id ("U-02"); the signed-in user is profiles.auth_user_id (uuid).
-- Map through profiles: never compare user_id to auth.uid().
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'bookings'
      and policyname = 'bookings_select_own'
  ) then
    create policy bookings_select_own on public.bookings
      for select to authenticated
      using (
        user_id in (
          select p.user_id from public.profiles p where p.auth_user_id = auth.uid()
        )
      );
  end if;
end
$$;

-- Seed rows depend on profiles U-01, U-02, U-03, U-07; skip rows whose user is not seeded yet.
insert into public.bookings
  (booking_id, equipment_id, user_id, group_id, start_at, end_at, status, credits)
select v.booking_id, v.equipment_id, v.user_id, v.group_id,
       v.start_at::timestamptz, v.end_at::timestamptz, v.status::public.booking_status, v.credits
from (
  values
    ('BK-1001', 'E-101', 'U-01', 'G-BIO',  '2026-03-03T10:00:00Z', '2026-03-03T12:00:00Z', 'Confirmed', 36),
    ('BK-1002', 'E-101', 'U-02', 'G-BIO',  '2026-03-03T14:00:00Z', '2026-03-03T15:00:00Z', 'Confirmed', 18),
    ('BK-1003', 'E-201', 'U-03', 'G-CHEM', '2026-03-04T08:00:00Z', '2026-03-04T10:00:00Z', 'Confirmed', 20),
    ('BK-1004', 'E-102', 'U-01', 'G-BIO',  '2026-03-02T18:00:00Z', '2026-03-02T19:00:00Z', 'Confirmed', 6),
    ('BK-1005', 'E-301', 'U-03', 'G-CHEM', '2026-02-27T09:00:00Z', '2026-02-27T10:00:00Z', 'Confirmed', 3),
    ('BK-1006', 'E-401', 'U-07', 'G-PHYS', '2026-03-09T10:00:00Z', '2026-03-09T14:00:00Z', 'Confirmed', 12),
    ('BK-1007', 'E-202', 'U-03', 'G-CHEM', '2026-03-05T09:00:00Z', '2026-03-05T10:00:00Z', 'Confirmed', 30),
    ('BK-1008', 'E-202', 'U-03', 'G-CHEM', '2026-03-06T13:00:00Z', '2026-03-06T14:00:00Z', 'Confirmed', 30),
    ('BK-1009', 'E-202', 'U-03', 'G-CHEM', '2026-03-02T07:30:00Z', '2026-03-02T08:30:00Z', 'Confirmed', 20)
) as v (booking_id, equipment_id, user_id, group_id, start_at, end_at, status, credits)
where exists (select 1 from public.profiles p where p.user_id = v.user_id)
on conflict do nothing;
