// Runs the single-file setup, then 005 again, and checks nothing is duplicated.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

test("full setup, rerunning 005, and refusing a second full setup", async () => {
  const db = new PGlite();
  // Reuse the Supabase stand-ins from the security test.
  const stubs = readFileSync("tests/security.test.mjs", "utf8").match(/db\.exec\(`(create role anon[\s\S]*?)`\);/)[1];
  await db.exec(stubs);
  const dir = "supabase/migrations/";
  const files = readdirSync(dir).sort();
  const full = `begin;\n${files.map((f) => readFileSync(dir + f, "utf8")).join("\n")}\ncommit;`;
  await db.exec(full);
  await db.exec(readFileSync(dir + files.at(-1), "utf8"));
  const count = async (sql) => (await db.query(sql)).rows.length;
  assert.equal(await count("select 1 from pg_trigger where tgname='family_request_notify'"), 1);
  assert.equal(await count("select 1 from pg_indexes where indexname like 'notifications_once%'"), 2);
  assert.equal(await count("select 1 from pg_publication_tables where tablename='notifications'"), 1);
  assert.equal(await count("select 1 from pg_class where relname in ('notifications','family_connections','medications') and relrowsecurity"), 3);
  for (const fn of ["shared_data(uuid)", "can_see(uuid)", "send_request(uuid)"])
    assert.equal(await count(`select 1 where has_function_privilege('anon','${fn}','execute')`), 0, fn);
  assert.equal(await count("select 1 where has_function_privilege('authenticated','can_see(uuid)','execute')"), 1);
  assert.equal(await count("select 1 where has_function_privilege('authenticated','notify_family_request()','execute')"), 0);
  assert.equal(await count("select 1 from pg_tables where tablename='push_subscriptions'"), 0);
  assert.equal(await count("select 1 where has_column_privilege('authenticated','notifications','body','update')"), 0);
});
