-- LAB-9 / T-001: ticket_events table, RPC advance_ticket and grants.
-- Additive and repeatable. No DROP, TRUNCATE or DELETE statement.
-- One transaction: ticket status, ticket_events row, activity_log rows and, when the last open
-- Critical ticket is resolved, the equipment status change.
-- Errors are raised as exceptions whose message is the API error code.
-- The function never reads the wall clock: p_now comes from the injectable clock.

create table if not exists public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id text not null references public.maintenance_tickets (ticket_id) on delete cascade,
  from_status text not null
    check (from_status in ('Reported', 'Triaged', 'InRepair', 'Resolved')),
  to_status text not null
    check (to_status in ('Reported', 'Triaged', 'InRepair', 'Resolved')),
  actor_id text not null references public.profiles (user_id),
  at timestamptz not null
);

create index if not exists ticket_events_ticket_id_idx on public.ticket_events (ticket_id);

-- No policy: read and written through server routes with the service role only.
alter table public.ticket_events enable row level security;

-- service_role is revoked first so that default privileges do not leave it update or delete.
revoke all on table public.ticket_events from anon, authenticated, service_role;
grant select, insert on table public.ticket_events to service_role;

create or replace function public.advance_ticket(
  p_ticket_id text,
  p_to_status text,
  p_actor_id text,
  p_actor_role text,
  p_if_match int,
  p_now timestamptz,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_equipment_id text;
  v_equipment_name text;
  v_equipment_status text;
  v_ticket public.maintenance_tickets%rowtype;
  v_history jsonb;
begin
  -- Lock order is equipment, then ticket, as in report_fault. equipment_id of a ticket never
  -- changes, so it can be read before the locks are taken.
  select t.equipment_id
    into v_equipment_id
    from public.maintenance_tickets t
   where t.ticket_id = p_ticket_id;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  select e.name, e.status
    into v_equipment_name, v_equipment_status
    from public.equipment e
   where e.equipment_id = v_equipment_id
     for update;

  select t.*
    into v_ticket
    from public.maintenance_tickets t
   where t.ticket_id = p_ticket_id
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_ticket.status = 'Resolved' then
    raise exception 'TICKET_CLOSED';
  end if;

  if v_ticket.version is distinct from p_if_match then
    raise exception 'VERSION_MISMATCH';
  end if;

  if p_to_status is distinct from (
    case v_ticket.status
      when 'Reported' then 'Triaged'
      when 'Triaged' then 'InRepair'
      when 'InRepair' then 'Resolved'
    end
  ) then
    raise exception 'INVALID_TRANSITION';
  end if;

  update public.maintenance_tickets
     set status = p_to_status, version = version + 1, updated_at = p_now
   where ticket_id = p_ticket_id;

  insert into public.ticket_events (ticket_id, from_status, to_status, actor_id, at)
  values (p_ticket_id, v_ticket.status, p_to_status, p_actor_id, p_now);

  insert into public.activity_log
    (at, actor_id, actor_role, action, entity_type, entity_id, request_id)
  values (p_now, p_actor_id, p_actor_role, 'ticket.advance', 'ticket', p_ticket_id, p_request_id);

  -- The equipment row lock makes parallel resolves see each other's result here.
  if p_to_status = 'Resolved'
     and v_ticket.severity = 'Critical'
     and v_equipment_status = 'Out of Service'
     and not exists (
       select 1
         from public.maintenance_tickets t
        where t.equipment_id = v_equipment_id
          and t.ticket_id <> p_ticket_id
          and t.severity = 'Critical'
          and t.status <> 'Resolved'
     ) then
    update public.equipment
       set status = 'Available', version = version + 1
     where equipment_id = v_equipment_id;
    v_equipment_status := 'Available';

    insert into public.activity_log
      (at, actor_id, actor_role, action, entity_type, entity_id, request_id)
    values (p_now, p_actor_id, p_actor_role, 'equipment.status_change', 'equipment',
            v_equipment_id, p_request_id);
  end if;

  -- Steps can share one timestamp, so the forward-only status order breaks ties.
  select jsonb_agg(
           jsonb_build_object(
             'from', ev.from_status,
             'to', ev.to_status,
             'actorId', ev.actor_id,
             'actorName', p.display_name,
             'at', ev.at
           )
           order by ev.at,
             array_position(array['Reported', 'Triaged', 'InRepair', 'Resolved'], ev.to_status)
         )
    into v_history
    from public.ticket_events ev
    join public.profiles p on p.user_id = ev.actor_id
   where ev.ticket_id = p_ticket_id;

  -- reported_by is left out: a technician must not receive the reporter's user id.
  return jsonb_build_object(
    'ticket', jsonb_build_object(
      'ticketId', v_ticket.ticket_id,
      'equipmentId', v_equipment_id,
      'equipmentName', v_equipment_name,
      'severity', v_ticket.severity,
      'status', p_to_status,
      'description', v_ticket.description,
      'version', v_ticket.version + 1,
      'createdAt', v_ticket.created_at,
      'updatedAt', p_now,
      'history', v_history
    ),
    'equipmentStatus', v_equipment_status
  );
end;
$$;

revoke execute on function public.advance_ticket(text, text, text, text, int, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.advance_ticket(text, text, text, text, int, timestamptz, text)
  to service_role;
