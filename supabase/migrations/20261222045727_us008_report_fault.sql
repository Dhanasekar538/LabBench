-- LAB-8 / T-001: maintenance_tickets table, RPC report_fault, grants and seed tickets.
-- Additive and repeatable. No DROP, TRUNCATE or DELETE statement.
-- One transaction: ticket row, activity_log rows and, for Critical, the equipment status change.
-- Errors are raised as exceptions whose message is the API error code.
-- The function never reads the wall clock for ticket times: p_now comes from the injectable clock.

create table if not exists public.maintenance_tickets (
  ticket_id text primary key,
  equipment_id text not null references public.equipment (equipment_id),
  reported_by text not null references public.profiles (user_id),
  severity text not null check (severity in ('Minor', 'Major', 'Critical')),
  status text not null default 'Reported'
    check (status in ('Reported', 'Triaged', 'InRepair', 'Resolved')),
  description text not null check (char_length(description) between 10 and 500),
  version int not null default 1,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

-- No policy: read and written through server routes with the service role only.
alter table public.maintenance_tickets enable row level security;

revoke all on table public.maintenance_tickets from anon, authenticated;
grant select, insert, update, delete on table public.maintenance_tickets to service_role;

create or replace function public.report_fault(
  p_equipment_id text,
  p_reporter_id text,
  p_reporter_role text,
  p_severity text,
  p_description text,
  p_now timestamptz,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_ticket_id text := 'T-' || gen_random_uuid()::text;
begin
  -- Row lock first: a parallel Critical report waits here and then sees Out of Service.
  select e.status
    into v_status
    from public.equipment e
   where e.equipment_id = p_equipment_id
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  insert into public.maintenance_tickets
    (ticket_id, equipment_id, reported_by, severity, status, description, version,
     created_at, updated_at)
  values
    (v_ticket_id, p_equipment_id, p_reporter_id, p_severity, 'Reported', p_description, 1,
     p_now, p_now);

  insert into public.activity_log (actor_id, actor_role, action, entity_type, entity_id, request_id)
  values (p_reporter_id, p_reporter_role, 'fault.report', 'ticket', v_ticket_id, p_request_id);

  if p_severity = 'Critical' and v_status = 'Available' then
    update public.equipment
       set status = 'Out of Service', version = version + 1
     where equipment_id = p_equipment_id;
    v_status := 'Out of Service';

    insert into public.activity_log (actor_id, actor_role, action, entity_type, entity_id, request_id)
    values (p_reporter_id, p_reporter_role, 'equipment.status_change', 'equipment', p_equipment_id,
            p_request_id);
  end if;

  return jsonb_build_object(
    'ticket', jsonb_build_object(
      'ticketId', v_ticket_id,
      'equipmentId', p_equipment_id,
      'reportedBy', p_reporter_id,
      'severity', p_severity,
      'status', 'Reported',
      'description', p_description,
      'version', 1,
      'createdAt', p_now,
      'updatedAt', p_now
    ),
    'equipmentStatus', v_status
  );
end;
$$;

revoke execute on function public.report_fault(text, text, text, text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.report_fault(text, text, text, text, text, timestamptz, text)
  to service_role;

-- Seed tickets depend on profiles U-03 and U-07; skip rows whose reporter is not seeded yet.
-- T-1 is on E-302, which is already Out of Service, so no equipment row changes.
insert into public.maintenance_tickets
  (ticket_id, equipment_id, reported_by, severity, status, description, created_at, updated_at)
select v.ticket_id, v.equipment_id, v.reported_by, v.severity, v.status, v.description,
       v.created_at::timestamptz, v.created_at::timestamptz
from (
  values
    ('T-1', 'E-302', 'U-03', 'Critical', 'InRepair', 'Heating block does not reach temperature', '2026-03-01T09:00:00Z'),
    ('T-2', 'E-401', 'U-07', 'Minor', 'Reported', 'Print bed slightly uneven on the left edge', '2026-03-01T14:00:00Z'),
    ('T-3', 'E-301', 'U-03', 'Major', 'Resolved', 'Rotor imbalance alarm; rotor replaced', '2026-02-20T10:00:00Z')
) as v (ticket_id, equipment_id, reported_by, severity, status, description, created_at)
where exists (select 1 from public.profiles p where p.user_id = v.reported_by)
on conflict do nothing;
