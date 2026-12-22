-- LAB-10 / T-001: replaces report_fault and create_booking (US-010).
-- Additive and repeatable (create or replace). No DROP, TRUNCATE or DELETE, no table, column,
-- index or policy change.
-- A Critical fault flags future Confirmed bookings NeedsReschedule, refunds them in full and logs
-- each one, in the same transaction as the ticket.
-- Lock order: the equipment row is the first row lock in both functions. report_fault takes it
-- for update, then the booking rows. create_booking takes the group advisory lock, then the
-- equipment row for share.
-- The functions never read the wall clock for booking rules: p_now comes from the injectable clock.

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
  v_booking record;
  v_affected text[] := '{}';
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

  -- Every Critical report, also when the equipment is already Out of Service. A booking that
  -- starts at p_now counts as started and is not changed.
  if p_severity = 'Critical' then
    for v_booking in
      select b.booking_id, b.group_id, b.start_at, b.credits
        from public.bookings b
       where b.equipment_id = p_equipment_id
         and b.status = 'Confirmed'
         and b.start_at > p_now
       order by b.start_at, b.booking_id
         for update
    loop
      update public.bookings
         set status = 'NeedsReschedule', version = version + 1
       where booking_id = v_booking.booking_id;

      if v_booking.credits > 0 then
        insert into public.credit_ledger (entry_id, group_id, period, entry_type, amount, booking_id)
        values ('L-' || replace(gen_random_uuid()::text, '-', ''), v_booking.group_id,
                to_char(v_booking.start_at at time zone 'UTC', 'YYYY-MM'), 'Refund',
                v_booking.credits, v_booking.booking_id);
      end if;

      insert into public.activity_log
        (actor_id, actor_role, action, entity_type, entity_id, request_id)
      values (p_reporter_id, p_reporter_role, 'booking.needs_reschedule', 'booking',
              v_booking.booking_id, p_request_id);

      v_affected := array_append(v_affected, v_booking.booking_id);
    end loop;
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
    'equipmentStatus', v_status,
    'affectedBookings', to_jsonb(v_affected)
  );
end;
$$;

revoke execute on function public.report_fault(text, text, text, text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.report_fault(text, text, text, text, text, timestamptz, text)
  to service_role;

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

  -- Share lock on the equipment row: a booking that waits behind a fault report reads the new
  -- status. Share locks do not block each other, so groups still book side by side.
  select e.status, e.requires_cert, e.category
    into v_status, v_requires_cert, v_category
    from public.equipment e where e.equipment_id = p_equipment_id
     for share;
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
