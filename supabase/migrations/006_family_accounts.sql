-- Safe to run more than once. Requires 001 to 005. Do not re-run 005 after this file.

-- Profiles: optional display name, and a profile for every account.
alter table profiles add column if not exists display_name text,
  add column if not exists created_at timestamptz not null default now();
alter table profiles drop constraint if exists display_name_length;
alter table profiles add constraint display_name_length check (display_name is null or char_length(display_name) between 1 and 50);

create or replace function create_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- "on conflict do nothing" so that a clash can never block a sign-up.
  insert into profiles (id, username) values (new.id, 'user_' || left(replace(gen_random_uuid()::text, '-', ''), 12)) on conflict do nothing;
  return new;
end $$;
revoke execute on function create_profile() from public, anon, authenticated;
create or replace trigger reminder_create_profile after insert on auth.users for each row execute function create_profile();
insert into profiles (id, username)
  select id, 'user_' || left(replace(gen_random_uuid()::text, '-', ''), 12) from auth.users on conflict do nothing;

-- A connection now exists for both people. Each row still says only what its OWNER shares,
-- so the added reverse row shares nothing until that person chooses to.
insert into family_connections (owner_id, viewer_id)
  select viewer_id, owner_id from family_connections on conflict do nothing;

-- One waiting request per pair of people, whichever of them sent it.
delete from family_requests r where r.status = 'pending' and exists (
  select 1 from family_connections c where c.owner_id = r.sender_id and c.viewer_id = r.recipient_id);
delete from family_requests a using family_requests b
  where a.status = 'pending' and b.status = 'pending' and a.sender_id = b.recipient_id and a.recipient_id = b.sender_id
    and (a.created_at, a.id) > (b.created_at, b.id);
create unique index if not exists one_pending_pair on family_requests
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id)) where status = 'pending';

create or replace function send_request(p_to uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_to = auth.uid() then raise exception 'You cannot add yourself.'; end if;
  if not exists (select 1 from profiles where id = p_to) then raise exception 'That account does not exist.'; end if;
  if exists (select 1 from family_connections where (owner_id = auth.uid() and viewer_id = p_to) or (owner_id = p_to and viewer_id = auth.uid()))
    then raise exception 'You are already connected.'; end if;
  if exists (select 1 from family_requests where sender_id = p_to and recipient_id = auth.uid() and status = 'pending')
    then raise exception 'This person already sent you a request. Accept or reject it first.'; end if;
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
    -- The requester shares nothing until they choose to.
    insert into family_connections (owner_id, viewer_id) values (r.sender_id, auth.uid()) on conflict do nothing;
  end if;
end $$;

-- The return type changes, so the function has to be dropped first.
drop function if exists search_user(text);
create function search_user(p_username text) returns table (id uuid, username text, avatar_path text, display_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.avatar_path, p.display_name from profiles p
  where auth.uid() is not null and p.id <> auth.uid() and lower(p.username) = lower(ltrim(trim(p_username), '@')) $$;

revoke execute on function search_user(text), send_request(uuid), respond_request(uuid, boolean, boolean, boolean, boolean, boolean, boolean)
  from public, anon;
grant execute on function search_user(text), send_request(uuid), respond_request(uuid, boolean, boolean, boolean, boolean, boolean, boolean)
  to authenticated;

-- Make the API notice the new column and function at once.
notify pgrst, 'reload schema';
