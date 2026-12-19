-- LAB-1 / T-003: profiles table with RLS and grants (additive only).

do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('Researcher', 'Lab Manager', 'Lab Technician', 'Auditor');
  end if;
end
$$;

create table if not exists public.profiles (
  user_id text primary key,
  auth_user_id uuid not null unique references auth.users (id),
  email text not null,
  display_name text not null,
  role public.user_role not null,
  group_id text null
);

alter table public.profiles enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'profiles_select_own'
  ) then
    create policy profiles_select_own on public.profiles
      for select to authenticated
      using (auth_user_id = auth.uid());
  end if;
end
$$;

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
