alter table medications alter column type set default 'Tablet', alter column dose_text set default '', alter column unit set default 'pills',
  add column pills_per_box numeric not null default 30 check (pills_per_box > 0), add column deleted_at timestamptz;
create table settings (user_id uuid primary key default auth.uid() references auth.users on delete cascade, grace int not null default 30 check (grace between 5 and 240));
create table family_links (
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  owner_email text not null default lower(auth.jwt()->>'email'), member_email text not null check (member_email = lower(member_email)),
  primary key (owner_id, member_email));
alter table settings enable row level security;
alter table family_links enable row level security;
create policy own on settings using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner on family_links using (owner_id = auth.uid()) with check (owner_id = auth.uid() and owner_email = lower(auth.jwt()->>'email'));
create policy member on family_links for select using (member_email = lower(auth.jwt()->>'email'));
create policy family_read on medications for select using (exists (select 1 from family_links f where f.owner_id = medications.user_id and f.member_email = lower(auth.jwt()->>'email')));
create policy family_read on dose_events for select using (exists (select 1 from family_links f where f.owner_id = dose_events.user_id and f.member_email = lower(auth.jwt()->>'email')));
alter table sent_reminders add column kind text not null default 'due', drop constraint sent_reminders_pkey, add primary key (medication_id, day, time, kind);

create function add_box(p_med uuid) returns void language sql security invoker as
$$ update medications set stock = stock + pills_per_box where id = p_med $$;
create function undo_dose(p_med uuid, p_day date, p_time text) returns void language plpgsql security invoker as $$
declare q numeric;
begin
  delete from dose_events where medication_id = p_med and day = p_day and time = p_time returning quantity into q;
  if found then update medications set stock = stock + q where id = p_med; end if;
end $$;
grant select, insert, update, delete on settings, family_links to authenticated;
grant select on settings, family_links to service_role;
