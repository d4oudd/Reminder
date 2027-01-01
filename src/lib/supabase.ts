import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(url && key);

const browser = typeof window !== "undefined";
// A failed email link or OAuth return puts the reason in the URL. Read it before the client processes the URL.
const returned = browser ? new URLSearchParams(window.location.hash.slice(1) || window.location.search) : null;
export const urlError = returned?.get("error_description") ?? returned?.get("error") ?? "";
export const linkError = Boolean(urlError);

export const supabase = createClient(url || "http://localhost:54321", key || "missing");
export const authConfig = { url: url ?? "", key: key ?? "" };

// PASSWORD_RECOVERY fires only once, possibly before any page is listening, so it is
// recorded here. It is stored so that reloading the reset page still works.
const RECOVERY = "reminder-recovery";
if (browser) supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" && session) localStorage.setItem(RECOVERY, session.user.id);
  if (event === "SIGNED_OUT") localStorage.removeItem(RECOVERY);
});
export const inRecovery = (userId: string) => browser && localStorage.getItem(RECOVERY) === userId;
export const endRecovery = () => localStorage.removeItem(RECOVERY);
