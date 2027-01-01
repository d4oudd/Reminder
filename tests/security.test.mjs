// Database rules in an in-process Postgres with stand-ins for Supabase. Not a substitute for a real project.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("family requests, permissions and privacy", async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role; create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.jwt() returns json language sql as $$select coalesce(nullif(current_setting('t.j',true),''),'{}')::json$$;
    create function auth.uid() returns uuid language sql as $$select (auth.jwt()->>'sub')::uuid$$;
    create table storage.buckets(id text, name text, public bool, file_size_limit int, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text); alter table storage.objects enable row level security;
    create function storage.foldername(n text) returns text[] language sql as $$select string_to_array(n,'/')$$;
    create publication supabase_realtime; grant usage on schema auth, storage to authenticated;`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  const id = (x) => `00000000-0000-0000-0000-00000000000${x}`, [A, B, C] = ["a", "b", "c"].map(id);
  await db.exec(`insert into auth.users values('${A}'),('${B}'),('${C}'); set role authenticated;`);
  const as = (u) => db.exec(`set t.j='${JSON.stringify({ sub: u })}'`);
  const q = async (s) => (await db.query(s)).rows;
  for (const [u, n] of [[A, "Amine"], [B, "Mohamed"], [C, "other"]]) { await as(u); await q(`update profiles set username='${n}' where id='${u}'`); }
  await assert.rejects(q(`update profiles set username='MOHAMED' where id='${C}'`), "usernames ignore case");
  await as(B); await q(`insert into medications(name,per_dose,stock,pills_per_box,times,timezone) values('Secret',1,9,30,'{08:00}','UTC')`);

  await as(A);
  assert.equal((await q(`select * from search_user('@mohamed')`))[0].id, B);
  assert.equal((await q(`select * from search_user('amine')`)).length, 0, "not yourself");
  await assert.rejects(q(`select send_request('${A}')`));
  await q(`select send_request('${B}')`);
  await assert.rejects(q(`select send_request('${B}')`), /already waiting/);
  await assert.rejects(q(`select shared_data('${B}')`), /access/);
  const request = (await q("select id from family_requests"))[0].id;
  await assert.rejects(q(`select respond_request('${request}',true,true)`), "sender cannot accept");
  await as(C);
  await assert.rejects(q(`select respond_request('${request}',true,true)`), "stranger cannot accept");
  assert.equal((await q("select * from notifications")).length, 0);

  await as(B);
  assert.equal((await q("select * from notifications where type='request'")).length, 1);
  await q(`select respond_request('${request}',true,false,true,false,false,false)`);
  await assert.rejects(q(`select respond_request('${request}',true,true)`), "processed once");

  assert.equal((await q(`update notifications set read_at=now() where type='request' returning id`)).length, 1, "mark own as read");
  await as(A);
  let med = (await q(`select shared_data('${B}') d`))[0].d.meds[0];
  assert.deepEqual([med.name, med.stock, med.times], [null, null, ["08:00"]], "schedule only");
  assert.equal((await q("select * from medications")).length, 0, "no direct table access");
  assert.equal((await q(`update family_connections set view_names=true where owner_id='${B}' returning *`)).length, 0, "viewer cannot widen access");
  assert.equal((await q("select * from notifications where type='accepted'")).length, 1);
  await as(B);
  const reverse = (await q(`select shared_data('${A}') d`))[0].d;
  assert.deepEqual([reverse.meds, reverse.events], [[], []], "accepting does not expose the requester's data");
  await q(`select end_connection('${A}')`);
  await as(A); await assert.rejects(q(`select shared_data('${B}')`), /access/);

  assert.equal((await q(`update notifications set read_at=now() where user_id='${B}' returning id`)).length, 0, "cannot mark another person's notification");
  await assert.rejects(q(`update notifications set body='x'`), "only read_at is writable");
  await assert.rejects(q(`insert into notifications(user_id,type,body) values('${B}','account','x')`), "no forged notifications");
  await q(`select send_request('${B}')`);
  const second = (await q("select id from family_requests where status='pending'"))[0].id;
  await as(B); await q(`select respond_request('${second}',false)`);
  await as(A); await assert.rejects(q(`select shared_data('${B}')`), "declined gives nothing");
  await db.exec("reset role");
  assert.equal((await q("select 1 from notifications where type in ('request','accepted','declined')")).length, 4, "one per event");
  await assert.rejects(q("insert into notifications(user_id,actor_id,type,request_id,body) select user_id,actor_id,type,request_id,body from notifications where request_id is not null limit 1"), "no duplicates");
  assert.equal((await q("select 1 from pg_publication_tables where tablename='notifications'")).length, 1, "realtime enabled");

  // 006: one relationship per pair, and only real accounts.
  await db.exec("set role authenticated");
  await as(A);
  await assert.rejects(q(`select send_request('${A}')`), /yourself/);
  await assert.rejects(q(`select send_request('${id("d")}')`), /does not exist/);
  await q(`select send_request('${C}')`);
  await as(C);
  await assert.rejects(q(`select send_request('${A}')`), /already sent you/);
  await assert.rejects(q(`insert into family_requests(sender_id,recipient_id) values('${C}','${B}')`), "no direct insert");
  await assert.rejects(q(`insert into family_connections(owner_id,viewer_id) values('${B}','${C}')`), "no connecting without consent");
  const third = (await q("select id from family_requests where status='pending'"))[0].id;
  await q(`select respond_request('${third}',true)`);
  await assert.rejects(q(`select send_request('${A}')`), /already connected/);
  await as(A);
  await assert.rejects(q(`select send_request('${C}')`), /already connected/);
  assert.equal((await q("select * from family_connections")).length, 2, "both directions");
});
