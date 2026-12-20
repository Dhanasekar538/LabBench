-- LAB-2 / T-001: equipment table with RLS, grants and seed rows (additive only).

create table if not exists public.equipment (
  equipment_id text primary key,
  name text not null,
  category text not null,
  location text not null,
  credits_per_slot int not null,
  requires_cert boolean not null default false,
  status text not null default 'Available'
    check (status in ('Available', 'Out of Service')),
  version int not null default 1
);

alter table public.equipment enable row level security;

revoke all on table public.equipment from anon, authenticated;
grant select on table public.equipment to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'equipment'
      and policyname = 'equipment_select_authenticated'
  ) then
    create policy equipment_select_authenticated on public.equipment
      for select to authenticated
      using (true);
  end if;
end
$$;

insert into public.equipment
  (equipment_id, name, category, location, credits_per_slot, requires_cert, status)
values
  ('E-101', 'Confocal Microscope', 'Imaging', 'Room B12', 6, true, 'Available'),
  ('E-102', 'Fluorescence Microscope', 'Imaging', 'Room B12', 3, false, 'Available'),
  ('E-201', 'HPLC System', 'Chromatography', 'Room C03', 4, true, 'Available'),
  ('E-202', 'Mass Spectrometer', 'Spectrometry', 'Room C05', 10, true, 'Available'),
  ('E-301', 'Ultracentrifuge', 'Sample Prep', 'Room A01', 1, false, 'Available'),
  ('E-302', 'PCR Thermocycler', 'Sample Prep', 'Room A02', 2, false, 'Out of Service'),
  ('E-401', '3D Printer', 'Fabrication', 'Workshop W01', 1, false, 'Available'),
  ('E-402', 'Laser Cutter', 'Fabrication', 'Workshop W01', 2, true, 'Available')
on conflict do nothing;
