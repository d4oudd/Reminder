import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(url && key);

const browser = typeof window !== "undefined";
// True when the page was opened from a failed (expired or used) email link.
// Read here, before the client processes the URL.
export const linkError = browser && /[#?&]error(_code|_description)?=/.test(window.location.hash + window.location.search);

export const supabase = createClient(url || "http://localhost:54321", key || "missing");

// PASSWORD_RECOVERY fires only once, possibly before any page is listening, so it is
// recorded here. It is stored so that reloading the reset page still works.
const RECOVERY = "reminder-recovery";
if (browser) supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" && session) localStorage.setItem(RECOVERY, session.user.id);
  if (event === "SIGNED_OUT") localStorage.removeItem(RECOVERY);
});
export const inRecovery = (userId: string) => browser && localStorage.getItem(RECOVERY) === userId;
export const endRecovery = () => localStorage.removeItem(RECOVERY);
