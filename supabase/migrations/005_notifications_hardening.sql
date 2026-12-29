-- Safe to run more than once. Requires 001 to 004.
-- One notification per event.
delete from notifications n using notifications o
  where n.type = 'dose_alert' and o.type = 'dose_alert' and n.user_id = o.user_id and n.actor_id = o.actor_id and n.body = o.body and n.id > o.id;
create unique index if not exists notifications_once_request on notifications (user_id, type, request_id) where request_id is not null;
create unique index if not exists notifications_once_alert on notifications (user_id, actor_id, body) where type = 'dose_alert';

-- The database creates request notifications, so no client can skip or forge them.
create or replace function notify_family_request() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into notifications (user_id, actor_id, type, request_id, body)
      values (new.recipient_id, new.sender_id, 'request', new.id, 'wants to connect with you to monitor your medication schedule.')
      on conflict do nothing;
  elsif old.status = 'pending' and new.status in ('accepted', 'declined') then
    update notifications set read_at = coalesce(read_at, now()) where request_id = new.id and user_id = new.recipient_id;
    insert into notifications (user_id, actor_id, type, request_id, body)
      values (new.sender_id, new.recipient_id, new.status, new.id, new.status || ' your request.')
      on conflict do nothing;
  end if;
  return new;
end $$;
create or replace trigger family_request_notify after insert or update of status on family_requests
  for each row execute function notify_family_request();

create or replace function send_request(p_to uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from family_connections where owner_id = p_to and viewer_id = auth.uid()) then raise exception 'You are already connected.'; end if;
  insert into family_requests (sender_id, recipient_id) values (auth.uid(), p_to);
exception when unique_violation then raise exception 'A request is already waiting.';
end $$;

create or replace function respond_request(p_id uuid, p_accept boolean, p_names boolean default false, p_schedule boolean default false,
  p_status boolean default false, p_history boolean default false, p_stock boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare r family_requests;
begin
  update family_requests set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
    where id = p_id and recipient_id = auth.uid() and status = 'pending' returning * into r;
  if not found then raise exception 'This request is not available.'; end if;
  if p_accept then
    insert into family_connections (owner_id, viewer_id, view_names, view_schedule, view_status, view_history, view_stock)
      values (auth.uid(), r.sender_id, p_names, p_schedule, p_status, p_history, p_stock)
    on conflict (owner_id, viewer_id) do update set view_names = p_names, view_schedule = p_schedule, view_status = p_status, view_history = p_history, view_stock = p_stock;
  end if;
end $$;

-- Realtime: fails loudly if it cannot be enabled. Row Level Security still applies to live events.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- Supabase can grant every privilege on new objects by default, so remove them before granting what is needed.
revoke all on family_requests, family_connections, notifications from public, anon, authenticated;
grant select on family_requests, family_connections, notifications to authenticated;
grant update (view_names, view_schedule, view_status, view_history, view_stock) on family_connections to authenticated;
grant update (read_at) on notifications to authenticated;
revoke execute on function search_user(text), send_request(uuid), respond_request(uuid, boolean, boolean, boolean, boolean, boolean, boolean),
  end_connection(uuid), shared_data(uuid), add_box(uuid),
  undo_dose(uuid, date, text), log_dose(uuid, date, text, text)
  from public, anon;
grant execute on function search_user(text), send_request(uuid), respond_request(uuid, boolean, boolean, boolean, boolean, boolean, boolean),
  end_connection(uuid), shared_data(uuid), add_box(uuid),
  undo_dose(uuid, date, text), log_dose(uuid, date, text, text)
  to authenticated;
-- can_see is used by row level security, so signed-in users need it. Visitors do not.
revoke execute on function can_see(uuid) from public, anon;
grant execute on function can_see(uuid) to authenticated;
-- Trigger functions are run by the database, never called by a client.
revoke execute on function notify_family_request() from public, anon, authenticated;
