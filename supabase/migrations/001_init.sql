create table medications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, type text not null, dose_text text not null,
  per_dose numeric not null check (per_dose >= 0), unit text not null,
  stock numeric not null check (stock >= 0), refill_at numeric not null default 0,
  times text[] not null default '{}', days int[] not null default '{0,1,2,3,4,5,6}',
  start_date date not null default current_date, end_date date,
  timezone text not null, created_at timestamptz not null default now()
);
create table dose_events (
  medication_id uuid not null references medications on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null, time text not null,
  status text not null check (status in ('taken','skipped')),
  quantity numeric not null, logged_at timestamptz not null default now(),
  primary key (medication_id, day, time)
);
create table sent_reminders (
  medication_id uuid references medications on delete cascade, day date, time text,
  primary key (medication_id, day, time)
);
alter table medications enable row level security;
alter table dose_events enable row level security;
alter table sent_reminders enable row level security;
create policy own on medications using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on dose_events using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from medications m where m.id = medication_id and m.user_id = auth.uid()));

-- Shared business rule: web and future mobile apps call the same function.
create function log_dose(p_med uuid, p_day date, p_time text, p_status text)
returns void language plpgsql security invoker as $$
declare m medications; q numeric;
begin
  select * into m from medications where id = p_med for update;
  if not found then raise exception 'Medication not found'; end if;
  q := case when p_status = 'taken' then m.per_dose else 0 end;
  if m.stock < q then raise exception 'Not enough recorded stock. Update the stock first.'; end if;
  insert into dose_events (medication_id, day, time, status, quantity)
    values (p_med, p_day, p_time, p_status, q);
  update medications set stock = stock - q where id = p_med;
end $$;

grant select, insert, update, delete on medications, dose_events to authenticated;
grant all on medications, dose_events, sent_reminders to service_role;
