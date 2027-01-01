
// Sign-in and registration. The client is passed in so tests can use their own. Never log anything here.
import type { SupabaseClient } from "@supabase/supabase-js";

const INVALID = "Invalid email/username or password.";
const TOO_MANY = "Too many attempts. Wait a few minutes, then try again.";
const FAILED = "Could not sign in. Check your connection and try again.";

/** Usernames cannot contain "@", so anything shaped like an address is an email. */
const isEmail = (identifier: string) => /^[^\s@]+@[^\s@]+$/.test(identifier);

/** Returns "" on success, otherwise a message that is safe to show. */
export async function signIn(client: SupabaseClient, identifier: string, password: string): Promise<string> {
  const id = identifier.trim();

  try {
    if (isEmail(id)) {
      const { error } = await client.auth.signInWithPassword({ email: id, password });
      if (!error) return "";
      if (error.status === 429) return TOO_MANY;
      if (error.code === "email_not_confirmed") return "Confirm your email first. Check your inbox.";
      return error.status === 400 ? INVALID : FAILED;
    }

    const { data, error } = await client.functions.invoke("username-sign-in", {
      body: { username: id, password },
    });

    if (error) {
      const status: number | undefined = error.context?.status;
      if (status === 429) return TOO_MANY;
      return [400, 401, 403, 404, 422].includes(status ?? 0) ? INVALID : FAILED;
    }

    if (!data?.access_token || !data?.refresh_token) return FAILED;

    const session = await client.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });

    return session.error ? FAILED : "";
  } catch {
    return FAILED;
  }
}

export type Registration = {
  username: string;
  email: string;
  password: string;
  confirm: string;
};

export async function signUp(
  client: SupabaseClient,
  form: Registration,
  emailRedirectTo: string
): Promise<{ ok: boolean; message: string }> {
  const fail = (message: string) => ({ ok: false, message });
  const username = form.username.trim();

  if (!/^[A-Za-z0-9_.]{3,30}$/.test(username)) {
    return fail("Username: 3 to 30 letters, numbers, dots or underscores.");
  }

  if (form.password !== form.confirm) {
    return fail("The passwords do not match.");
  }

  try {
    const check = await client.rpc("username_available", {
      p_username: username,
    });

    if (check.error || typeof check.data !== "boolean") {
      return fail("Could not check the username. Try again in a moment.");
    }

    if (!check.data) return fail("That username is taken. Choose another.");

    const { data, error } = await client.auth.signUp({
      email: form.email.trim(),
      password: form.password,
      options: {
        emailRedirectTo,
        data: { username },
      },
    });

    if (!error) {
      return {
        ok: true,
        message: data.session ? "" : "Check your email to confirm your account.",
      };
    }

    if (error.status === 429) return fail(TOO_MANY);

    if (error.status === 500) {
      return fail("Could not create the account. That username may already be taken. Try another.");
    }

    return fail(error.message);
  } catch {
    return fail("Could not create the account. Check your connection and try again.");
  }
}

export type Provider = "google" | "github";

const NAMES = {
  google: "Google",
  github: "GitHub",
};

/** Returns "" when the browser is being sent to the provider, otherwise a message. */
export async function oauthSignIn(
  client: SupabaseClient,
  provider: Provider,
  redirectTo: string,
  config: { url: string; key: string },
  fetcher: typeof fetch = fetch
): Promise<string> {
  const name = NAMES[provider];

  try {
    const settings = await fetcher(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.key },
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);

    if (settings?.external && !settings.external[provider]) {
      return `${name} sign-in is not set up yet. Enable the ${name} provider in Supabase (Authentication, Providers).`;
    }

    const { error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });

    return error ? `Could not start ${name} sign-in. Try again.` : "";
  } catch {
    return `Could not start ${name} sign-in. Check your connection and try again.`;
  }
}
