// Sign-in and registration against a fake Supabase HTTP API. The deployed trigger and RPC are not in this repository.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { signIn, signUp } from "../src/lib/auth.ts";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const user = { id: "00000000-0000-0000-0000-00000000000a", email: "a@example.com", aud: "authenticated" };
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const tokens = { access_token: jwt, refresh_token: "refresh" };

function fake(routes = {}, storage = new Map()) {
  const calls = [];
  const client = createClient("http://fake.test", "sb_publishable_test", {
    auth: { autoRefreshToken: false, persistSession: true, storage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => void storage.set(k, v), removeItem: (k) => void storage.delete(k) } },
    global: { fetch: async (input, init) => {
      const path = new URL(String(input)).pathname;
      calls.push({ path, url: String(input), body: init?.body ? JSON.parse(init.body) : null });
      const [status, body] = routes[path] ?? (path === "/auth/v1/user" ? [200, user] : path === "/auth/v1/token" ? [200, { ...tokens, expires_in: 3600, token_type: "bearer", user }] : [200, tokens]);
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    } },
  });
  return { client, calls, storage };
}
const FN = "/functions/v1/username-sign-in";
const INVALID = "Invalid email/username or password.";

test("email login uses signInWithPassword; existing short passwords still work", async () => {
  const { client, calls } = fake();
  assert.equal(await signIn(client, " a@example.com ", "old123"), "");
  assert.deepEqual(calls.map((c) => c.path), ["/auth/v1/token"]);
  assert.equal(calls[0].body.email, "a@example.com");
});

test("username login sends only username and password, and survives a refresh", async () => {
  const { client, calls, storage } = fake();
  assert.equal(await signIn(client, "Amine", "secret-pass"), "");
  assert.deepEqual(calls[0], { path: FN, url: "http://fake.test" + FN, body: { username: "Amine", password: "secret-pass" } });
  const reloaded = fake({}, storage).client;
  assert.equal((await reloaded.auth.getSession()).data.session?.user.id, user.id);
});

test("failures give safe messages, store no session and log nothing", async (t) => {
  const logs = ["log", "warn", "error", "info", "debug"].map((m) => t.mock.method(console, m));
  for (const status of [400, 401, 404]) {
    const { client, storage } = fake({ [FN]: [status, { error: "no such user a@example.com" }] });
    assert.equal(await signIn(client, "nobody", "bad"), INVALID);
    assert.equal(storage.size, 0);
  }
  assert.equal(await signIn(fake({ "/auth/v1/token": [400, { code: "invalid_credentials", msg: "Invalid login credentials" }] }).client, "a@example.com", "bad"), INVALID);
  assert.match(await signIn(fake({ [FN]: [429, {}] }).client, "amine", "x"), /Too many/);
  assert.match(await signIn(fake({ [FN]: [500, {}] }).client, "amine", "x"), /Could not sign in/);
  assert.match(await signIn(fake({ [FN]: [200, {}] }).client, "amine", "x"), /Could not sign in/);
  assert.equal(logs.reduce((n, l) => n + l.mock.callCount(), 0), 0);
});

test("existing accounts with a generated username can sign in with it", async () => {
  const { client, calls } = fake();
  assert.equal(await signIn(client, "user_0123456789ab", "old123"), "");
  assert.equal(calls[0].body.username, "user_0123456789ab");
});

const RPC = "/rest/v1/rpc/username_available";
const SIGNUP = "/auth/v1/signup";
const form = { username: " Amine ", email: "a@example.com", password: "long-password", confirm: "long-password" };

test("registration checks availability, then sends the username as metadata", async () => {
  const { client, calls } = fake({ [RPC]: [200, true], [SIGNUP]: [200, user] });
  assert.match((await signUp(client, form, "https://x.test/Reminder/")).message, /Check your email/);
  assert.deepEqual(calls.map((c) => c.path), [RPC, SIGNUP]);
  assert.deepEqual(calls[0].body, { p_username: "Amine" });
  assert.deepEqual(calls[1].body.data, { username: "Amine" });
  assert.match(decodeURIComponent(calls[1].url), /redirect_to=https:\/\/x\.test\/Reminder\//);
});

test("a taken username or a failed check creates no account", async () => {
  for (const [reply, message] of [[[200, false], /is taken/], [[500, { message: "private detail a@example.com" }], /Could not check/], [[404, { message: "no function" }], /Could not check/], [[200, null], /Could not check/]]) {
    const { client, calls } = fake({ [RPC]: reply });
    const result = await signUp(client, form, "");
    assert.equal(result.ok, false);
    assert.match(result.message, message);
    assert.doesNotMatch(result.message, /@|private/);
    assert.deepEqual(calls.map((c) => c.path), [RPC]);
  }
});

test("a name claimed between the check and the sign-up is reported safely", async () => {
  const { client } = fake({ [RPC]: [200, true], [SIGNUP]: [500, { code: 500, error_code: "unexpected_failure", msg: "Database error saving new user" }] });
  assert.match((await signUp(client, form, "")).message, /may already be taken/);
});

test("invalid input is rejected before any request", async () => {
  const { client, calls } = fake();
  assert.match((await signUp(client, { ...form, confirm: "other-password" }, "")).message, /do not match/);
  assert.match((await signUp(client, { ...form, username: "a@b" }, "")).message, /Username/);
  assert.equal(calls.length, 0);
});
