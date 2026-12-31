export const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The app's own address, where Supabase email links should return. Browser only. */
export const homeUrl = () => `${window.location.origin}${basePath}/`;
