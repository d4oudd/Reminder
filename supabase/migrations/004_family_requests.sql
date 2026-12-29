-- Usernames: safe characters, unique regardless of case.
update profiles set username = 'user_' || left(replace(id::text,'-',''),12)
  where username !~ '^[A-Za-z0-9_.]{3,30}$' or id in (select id from (select id, row_number() over (partition by lower(username) order by id) n from profiles) d where n > 1);
alter table profiles add constraint username_format check (username ~ '^[A-Za-z0-9_.]{3,30}$');
create unique index profiles_username on profiles (lower(username));

create table family_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references profiles on delete cascade, recipient_id uuid not null references profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(), responded_at timestamptz, check (sender_id <> recipient_id));
create unique index one_pending on family_requests (sender_id, recipient_id) where status = 'pending';
-- One direction only: viewer may see what owner allows.
create table family_connections (
  owner_id uuid not null references profiles on delete cascade, viewer_id uuid not null references profiles on delete cascade,
  view_names boolean not null default false, view_schedule boolean not null default false, view_status boolean not null default false,
  view_history boolean not null default false, view_stock boolean not null default false, created_at timestamptz not null default now(),
  primary key (owner_id, viewer_id), check (view_schedule or not (view_status or view_history)));
create table notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
  actor_id uuid references profiles on delete cascade, type text not null check (type in ('request','accepted','declined','dose_alert','account')),
  request_id uuid references family_requests on delete cascade, body text not null, created_at timestamptz not null default now(), read_at timestamptz);
alter table family_requests enable row level security;
alter table family_connections enable row level security;
alter table notifications enable row level security;
create policy mine on family_requests for select using (auth.uid() in (sender_id, recipient_id));
create policy mine on family_connections for select using (auth.uid() in (owner_id, viewer_id));
create policy owner_edits on family_connections for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy mine on notifications for select using (user_id = auth.uid());
create policy mark_read on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select on family_requests, family_connections, notifications to authenticated;
grant update (view_names, view_schedule, view_status, view_history, view_stock) on family_connections to authenticated;
grant update (read_at) on notifications to authenticated;
grant select on family_connections, profiles to service_role;
grant insert on notifications to service_role;

-- Email-based access ends here. The old table is kept, but no longer grants anything.
drop policy family_read on medications;
drop policy family_read on dose_events;
drop policy member on family_links;

create or replace function can_see(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select p = auth.uid()
    or exists (select 1 from family_connections where (owner_id = p and viewer_id = auth.uid()) or (viewer_id = p and owner_id = auth.uid()))
    or exists (select 1 from family_requests where (sender_id = p and recipient_id = auth.uid()) or (recipient_id = p and sender_id = auth.uid())) $$;
-- Profile pictures are part of the public preview for signed-in users.
drop policy avatar_read on storage.objects;
create policy avatar_read on storage.objects for select to authenticated using (bucket_id = 'avatars');

-- Exact match only, and never an email address.
create function search_user(p_username text) returns table (id uuid, username text, avatar_path text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar_path from profiles p
  where auth.uid() is not null and p.id <> auth.uid() and lower(p.username) = lower(ltrim(trim(p_username), '@')) $$;

create function send_request(p_to uuid) returns void language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  if exists (select 1 from family_connections where owner_id = p_to and viewer_id = auth.uid()) then raise exception 'You are already connected.'; end if;
  begin
    insert into family_requests (sender_id, recipient_id) values (auth.uid(), p_to) returning id into r;
  exception when unique_violation then raise exception 'A request is already waiting.';
  end;
  insert into notifications (user_id, actor_id, type, request_id, body) values (p_to, auth.uid(), 'request', r, 'wants to connect with you to monitor your medication schedule.');
end $$;

create function respond_request(p_id uuid, p_accept boolean, p_names boolean default false, p_schedule boolean default false,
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
  update notifications set read_at = now() where request_id = p_id and user_id = auth.uid();
  insert into notifications (user_id, actor_id, type, body) values (r.sender_id, auth.uid(),
    case when p_accept then 'accepted' else 'declined' end, case when p_accept then 'accepted your request.' else 'declined your request.' end);
end $$;

create function end_connection(p_other uuid) returns void language sql security definer set search_path = public as $$
  delete from family_connections where (owner_id = auth.uid() and viewer_id = p_other) or (viewer_id = auth.uid() and owner_id = p_other);
  -- Old alerts may name medicines, so they are removed with the access.
  delete from notifications where type = 'dose_alert' and ((user_id = p_other and actor_id = auth.uid()) or (user_id = auth.uid() and actor_id = p_other));
$$;

-- The only way a family member reads medical data. Fields without permission are never returned.
create function shared_data(p_owner uuid) returns json language plpgsql stable security definer set search_path = public as $$
declare c family_connections;
begin
  select * into c from family_connections where owner_id = p_owner and viewer_id = auth.uid();
  if not found then raise exception 'You do not have access.'; end if;
  return json_build_object(
    'meds', (select coalesce(json_agg(json_build_object('id', m.id, 'timezone', m.timezone, 'created_at', m.created_at, 'deleted_at', m.deleted_at,
      'name', case when c.view_names then m.name end, 'times', case when c.view_schedule then m.times else '{}' end,
      'stock', case when c.view_stock then m.stock end)), '[]') from medications m
      where m.user_id = p_owner and (c.view_names or c.view_schedule or c.view_stock)),
    'events', (select coalesce(json_agg(json_build_object('medication_id', e.medication_id, 'day', e.day, 'time', e.time, 'status', e.status)), '[]')
      from dose_events e where e.user_id = p_owner and ((c.view_history and e.day >= current_date - 31) or (c.view_status and e.day >= current_date - 2))));
end $$;

revoke execute on function search_user(text), send_request(uuid), respond_request(uuid, boolean, boolean, boolean, boolean, boolean, boolean),
  end_connection(uuid), shared_data(uuid)
  from public, anon;
grant execute on function search_user(text), send_request(uuid), respond_request(uuid, boolean, boolean, boolean, boolean, boolean, boolean),
  end_connection(uuid), shared_data(uuid)
  to authenticated;
-- can_see is used by row level security, so signed-in users need it. Visitors do not.
revoke execute on function can_see(uuid) from public, anon;
grant execute on function can_see(uuid) to authenticated;
do $$ begin alter publication supabase_realtime add table notifications; exception when others then null; end $$;
