-- LAB-6 / T-001: RPC cancel_booking.
-- Additive and repeatable (create or replace). No DROP, DELETE or TRUNCATE, no table or column change.
-- One transaction: booking status change, Refund ledger row and activity_log row.
-- Errors are raised as exceptions whose message is the API error code.
-- The function never reads the wall clock: p_now comes from the injectable clock.

create or replace function public.cancel_booking(
  p_booking_id text,
  p_actor_user_id text,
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
  v_booking record;
  v_refund int := 0;
  v_new_version int;
begin
  -- Row lock first: a parallel second cancel waits here and then sees the Cancelled status.
  select b.booking_id, b.equipment_id, b.user_id, b.group_id, b.start_at, b.end_at,
         b.status::text as status, b.credits, b.version
    into v_booking
    from public.bookings b
   where b.booking_id = p_booking_id
     for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if p_actor_role is distinct from 'Lab Manager' and v_booking.user_id is distinct from p_actor_user_id then
    raise exception 'FORBIDDEN_NOT_OWNER';
  end if;

  -- Status before version: a repeat cancel with the old version must give ALREADY_CANCELLED.
  if v_booking.status in ('Cancelled', 'NeedsReschedule') then
    raise exception 'ALREADY_CANCELLED';
  end if;

  if p_if_match is null or p_if_match is distinct from v_booking.version then
    raise exception 'VERSION_MISMATCH';
  end if;

  if v_booking.start_at <= p_now then
    raise exception 'BOOKING_STARTED';
  end if;

  -- Full refund at 24 h or more before start, otherwise half rounded down.
  if v_booking.start_at - p_now >= interval '24 hours' then
    v_refund := v_booking.credits;
  else
    v_refund := floor(v_booking.credits / 2.0)::int;
  end if;

  v_new_version := v_booking.version + 1;

  update public.bookings
     set status = 'Cancelled', version = v_new_version
   where booking_id = v_booking.booking_id;

  if v_refund > 0 then
    insert into public.credit_ledger (entry_id, group_id, period, entry_type, amount, booking_id)
    values ('L-' || replace(gen_random_uuid()::text, '-', ''), v_booking.group_id,
            to_char(v_booking.start_at at time zone 'UTC', 'YYYY-MM'), 'Refund', v_refund,
            v_booking.booking_id);
  end if;

  insert into public.activity_log (actor_id, actor_role, action, entity_type, entity_id, request_id)
  values (p_actor_user_id, p_actor_role, 'booking.cancel', 'booking', v_booking.booking_id, p_request_id);

  return jsonb_build_object(
    'booking', jsonb_build_object(
      'bookingId', v_booking.booking_id,
      'equipmentId', v_booking.equipment_id,
      'userId', v_booking.user_id,
      'groupId', v_booking.group_id,
      'start', v_booking.start_at,
      'end', v_booking.end_at,
      'status', 'Cancelled',
      'credits', v_booking.credits,
      'version', v_new_version
    ),
    'refund', v_refund
  );
end;
$$;

revoke execute on function public.cancel_booking(text, text, text, int, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.cancel_booking(text, text, text, int, timestamptz, text)
  to service_role;
