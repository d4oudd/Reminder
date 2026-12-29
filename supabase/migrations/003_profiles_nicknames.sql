create table profiles (id uuid primary key default auth.uid() references auth.users on delete cascade,
  username text not null check (char_length(username) between 1 and 40), avatar_path text);
create table nicknames (owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  person_id uuid not null references auth.users on delete cascade, nickname text not null check (char_length(nickname) between 1 and 30),
  primary key (owner_id, person_id));
alter table profiles enable row level security;
alter table nicknames enable row level security;
-- You can see yourself and people who gave your email access.
create function can_see(p uuid) returns boolean language sql stable security invoker as
$$ select p = auth.uid() or exists (select 1 from family_links where owner_id = p and member_email = lower(auth.jwt()->>'email')) $$;
create policy see on profiles for select using (can_see(id));
create policy add_own on profiles for insert with check (id = auth.uid());
create policy edit_own on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy private on nicknames using (owner_id = auth.uid()) with check (owner_id = auth.uid() and can_see(person_id));
grant select, insert, update on profiles to authenticated;
grant select, insert, update, delete on nicknames to authenticated;
-- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', false, 1048576, '{image/jpeg,image/png,image/webp}');
-- Path: <user id>/<file name>
create policy avatar_write on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatar_read on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and public.can_see(((storage.foldername(name))[1])::uuid));
